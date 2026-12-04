use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Component, Path, PathBuf};
use std::process::{Command, Stdio};

use flate2::read::GzDecoder;
use sha2::{Digest, Sha256};

use crate::error::AppError;

const DOWNLOAD_LIMIT: u64 = 50 * 1024 * 1024;
const EXPANDED_LIMIT: u64 = 180 * 1024 * 1024;
const FILE_LIMIT: u64 = 2 * 1024 * 1024;
const ENTRY_LIMIT: usize = 30_000;

#[derive(Debug, Eq, PartialEq)]
struct GitHubRepository<'a> {
    owner: &'a str,
    name: &'a str,
}

impl<'a> GitHubRepository<'a> {
    fn parse(input: &'a str) -> Result<Self, AppError> {
        let input = input.trim().trim_end_matches('/');
        let slug = input
            .strip_prefix("https://github.com/")
            .or_else(|| input.strip_prefix("github.com/"))
            .unwrap_or(input);
        let (owner, repo) = slug.split_once('/').unwrap_or_default();
        let name = repo.strip_suffix(".git").unwrap_or(repo);
        let valid = |value: &str, max| {
            !value.is_empty()
                && value.len() <= max
                && value != "."
                && value != ".."
                && value.bytes().all(|character| {
                    character.is_ascii_alphanumeric() || b"-_.".contains(&character)
                })
        };
        if !valid(owner, 39) || !valid(name, 100) {
            return Err(AppError::InvalidInput(
                "Enter a public GitHub repository as owner/name or https://github.com/owner/name."
                    .into(),
            ));
        }
        Ok(Self { owner, name })
    }

    fn archive_url(&self) -> String {
        format!(
            "https://codeload.github.com/{}/{}/tar.gz/HEAD",
            self.owner, self.name
        )
    }
}

pub fn import_github(app_data: &Path, source: &str) -> Result<PathBuf, AppError> {
    let repo = GitHubRepository::parse(source)?;
    let parent = app_data
        .join("github-repositories")
        .join(repo.owner.to_ascii_lowercase());
    fs::create_dir_all(&parent)?;

    let stage = tempfile::tempdir_in(&parent)?;
    let archive_path = stage.path().join("repository.tar.gz");
    let files_path = stage.path().join("sources");
    fs::create_dir(&files_path)?;
    download(&repo.archive_url(), &archive_path)?;
    let hash = archive_hash(&archive_path)?;
    let destination = parent.join(format!(
        "{}@{}",
        repo.name.to_ascii_lowercase(),
        &hash[..16]
    ));
    if destination.is_dir() {
        return Ok(destination);
    }
    extract_sources(File::open(archive_path)?, &files_path)?;

    match fs::rename(&files_path, &destination) {
        Ok(()) => Ok(destination),
        // Another import of the same repository may have completed first.
        Err(_) if destination.is_dir() => Ok(destination),
        Err(error) => Err(error.into()),
    }
}

fn archive_hash(path: &Path) -> Result<String, AppError> {
    let mut file = File::open(path)?;
    let mut hash = Sha256::new();
    let mut buffer = [0; 16 * 1024];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            return Ok(format!("{:x}", hash.finalize()));
        }
        hash.update(&buffer[..read]);
    }
}

fn download(url: &str, destination: &Path) -> Result<(), AppError> {
    let mut output = File::create(destination)?;
    #[cfg(target_os = "macos")]
    let curl = "/usr/bin/curl";
    #[cfg(target_os = "windows")]
    let curl = "curl.exe";
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let curl = "curl";

    let mut child = Command::new(curl)
        .args([
            "--disable",
            "--fail",
            "--silent",
            "--proto",
            "=https",
            "--connect-timeout",
            "12",
            "--max-time",
            "90",
            "--",
            url,
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| {
            AppError::RepositoryImport("The system HTTPS downloader is unavailable.".into())
        })?;
    let mut stream = child.stdout.take().ok_or_else(|| {
        AppError::RepositoryImport("The source download could not be opened.".into())
    })?;
    let copied = io::copy(&mut stream.by_ref().take(DOWNLOAD_LIMIT + 1), &mut output);
    if !matches!(copied, Ok(bytes) if bytes <= DOWNLOAD_LIMIT) {
        let _ = child.kill();
        let _ = child.wait();
        return match copied {
            Err(error) => Err(error.into()),
            Ok(_) => Err(AppError::RepositoryImport(
                "The compressed repository is larger than 50 MiB.".into(),
            )),
        };
    }
    if !child.wait()?.success() {
        return Err(AppError::RepositoryImport(
            "GitHub did not return a public source archive. Check the repository address and your connection."
                .into(),
        ));
    }
    Ok(())
}

fn extract_sources(input: impl Read, root: &Path) -> Result<(), AppError> {
    let mut archive = tar::Archive::new(GzDecoder::new(input).take(EXPANDED_LIMIT + 1));
    let mut expanded = 0u64;
    let mut extracted = 0;
    for (index, entry) in archive.entries()?.enumerate() {
        let mut entry = entry?;
        expanded = expanded.saturating_add(entry.size());
        if index >= ENTRY_LIMIT || expanded > EXPANDED_LIMIT {
            return Err(AppError::RepositoryImport(
                "The repository has too many entries or expands beyond 180 MiB.".into(),
            ));
        }
        if !entry.header().entry_type().is_file() || entry.size() > FILE_LIMIT {
            continue;
        }

        let relative = source_path(&entry.path()?);
        let Some(relative) = relative else {
            continue;
        };
        let destination = root.join(relative);
        if let Some(parent) = destination.parent() {
            fs::create_dir_all(parent)?;
        }
        let mut output = File::options()
            .write(true)
            .create_new(true)
            .open(destination)?;
        if io::copy(&mut entry, &mut output)? != entry.size() {
            return Err(AppError::RepositoryImport(
                "GitHub returned an incomplete source archive.".into(),
            ));
        }
        extracted += 1;
    }
    if extracted == 0 {
        return Err(AppError::RepositoryImport(
            "The repository has no supported JavaScript, TypeScript, or CSS source files.".into(),
        ));
    }
    Ok(())
}

fn source_path(path: &Path) -> Option<PathBuf> {
    let mut parts = path.components();
    if !matches!(parts.next(), Some(Component::Normal(_))) {
        return None;
    }
    let mut relative = PathBuf::new();
    for part in parts {
        let Component::Normal(part) = part else {
            return None;
        };
        let name = part.to_str()?;
        if name.contains([':', '\\'])
            || matches!(
                name,
                ".git" | "node_modules" | "dist" | "coverage" | "vendor"
            )
        {
            return None;
        }
        relative.push(part);
    }
    let extension = relative.extension()?.to_str()?.to_ascii_lowercase();
    matches!(
        extension.as_str(),
        "ts" | "tsx" | "js" | "jsx" | "css" | "json"
    )
    .then_some(relative)
}

pub fn prepare_example(app_data: &Path) -> Result<PathBuf, AppError> {
    let path = app_data.join("examples").join("Trailmark (sample)");
    let source = path.join("src");
    fs::create_dir_all(&source)?;
    for (name, contents) in [
        ("index.ts", "import { loadRoutes } from './routes';\nimport { elevationGain } from './elevation';\n\nexport function summarizeTrail(name: string) {\n  const points = loadRoutes(name);\n  return { name, points: points.length, elevationGain: elevationGain(points) };\n}\n"),
        ("routes.ts", "import type { Waypoint } from './types';\n\nexport function loadRoutes(name: string): Waypoint[] {\n  return name === 'Pine Ridge' ? [{ elevation: 40 }, { elevation: 110 }] : [];\n}\n"),
        ("elevation.ts", "import type { Waypoint } from './types';\n\nexport function elevationGain(points: Waypoint[]): number {\n  return points.slice(1).reduce((total, point, i) =>\n    total + Math.max(0, point.elevation - points[i].elevation), 0);\n}\n"),
        ("types.ts", "export interface Waypoint {\n  elevation: number;\n}\n"),
    ] {
        let destination = source.join(name);
        if !destination.exists() {
            fs::write(destination, contents)?;
        }
    }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_public_github_repository_addresses() {
        assert_eq!(
            GitHubRepository::parse("https://github.com/Owner/tool.git/").unwrap(),
            GitHubRepository {
                owner: "Owner",
                name: "tool"
            }
        );
        for invalid in [
            "https://elsewhere.test/Owner/tool",
            "https://github.com/Owner/tool/issues",
            "Owner/..",
            "Owner/name?query=bad",
            "../name",
        ] {
            assert!(GitHubRepository::parse(invalid).is_err(), "{invalid}");
        }
    }

    #[test]
    fn strips_archive_prefix_and_rejects_unsafe_and_irrelevant_paths() {
        assert_eq!(
            source_path(Path::new("repo-root/src/main.ts")),
            Some(PathBuf::from("src/main.ts"))
        );
        for invalid in [
            "/root/src/main.ts",
            "repo/../main.ts",
            "repo/.git/config.ts",
            "repo/node_modules/main.js",
            "repo/src/file:stream.ts",
            "repo/readme.md",
        ] {
            assert!(source_path(Path::new(invalid)).is_none(), "{invalid}");
        }
    }
}
