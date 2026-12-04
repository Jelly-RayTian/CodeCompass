use serde::Deserialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Manager};

use crate::analysis::run_analysis;
use crate::db::indexed_folders::{
    find_duplicate, get_folder_path, insert_indexed_folder, list_indexed_folders,
    update_folder_scan_status,
};
use crate::db::scan_runs::{create_scan_run, finish_scan_run};
use crate::db::Database;
use crate::error::AppError;
use crate::models::IndexedFolder;
use crate::platform::normalize_existing_path;
use crate::repository::{import_github, prepare_example};
use crate::scanner::run_scan;
use crate::tasks::{AnalysisManager, ScanManager};

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum RepositorySource {
    Local { path: PathBuf },
    Github { address: String },
    Example,
}

#[tauri::command]
pub async fn prepare_repository(
    app: AppHandle,
    source: RepositorySource,
) -> Result<IndexedFolder, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let app_data = app.path().app_data_dir().map_err(join_error)?;
        let path = match source {
            RepositorySource::Local { path } => path,
            RepositorySource::Github { address } => import_github(&app_data, &address)?,
            RepositorySource::Example => prepare_example(&app_data)?,
        };
        register_repository(&app.state::<Database>(), &path)
    })
    .await
    .map_err(join_error)?
}

fn register_repository(db: &Database, path: &Path) -> Result<IndexedFolder, AppError> {
    let path = normalize_existing_path(path)?;
    if !path.is_dir() {
        return Err(AppError::NotADirectory(path.to_string_lossy().into_owned()));
    }
    if let Some(folder) = registered_folder(db, &path)? {
        return Ok(folder);
    }

    match insert_indexed_folder(db, &path) {
        Ok(folder) => Ok(folder),
        Err(error) => registered_folder(db, &path)?.ok_or(error),
    }
}

fn registered_folder(db: &Database, path: &Path) -> Result<Option<IndexedFolder>, AppError> {
    let Some(id) = find_duplicate(db, path)? else {
        return Ok(None);
    };
    Ok(list_indexed_folders(db)?
        .into_iter()
        .find(|folder| folder.id == id))
}

#[tauri::command]
pub async fn scan_and_analyze_workspace(app: AppHandle, workspace_id: i64) -> Result<(), AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<Database>();
        let path = get_folder_path(&db, workspace_id)?
            .map(PathBuf::from)
            .ok_or_else(|| AppError::FolderNotFound(workspace_id.to_string()))?;
        let scans = app.state::<ScanManager>();
        let analysis = app.state::<AnalysisManager>();
        let token = analysis.try_register(workspace_id)?;
        let result = (|| {
            let run = create_scan_run(&db, workspace_id)?;
            let summary = run_scan(&db, workspace_id, run.id, scans.register(run.id), &app);
            scans.remove(run.id);
            let summary = summary.inspect_err(|error| {
                let _ = finish_scan_run(&db, run.id, "failed", Some(&error.to_string()));
                let _ = update_folder_scan_status(&db, workspace_id, "failed", None);
            })?;
            match summary.status.as_str() {
                "completed" | "completed_with_warnings" => {}
                "cancelled" => return Err(AppError::ScanCancelled),
                _ => return Err(AppError::RepositoryImport(
                    "The scanner could not finish reading the repository. Check access and retry."
                        .into(),
                )),
            }
            if summary.files_indexed == 0 {
                return Err(AppError::RepositoryImport(
                    "The folder has no supported JavaScript, TypeScript, or CSS files.".into(),
                ));
            }

            run_analysis(&db, workspace_id, &path, token.clone(), &app)?;
            if token.load(Ordering::Relaxed) {
                return Err(AppError::RepositoryImport(
                    "Repository analysis was cancelled.".into(),
                ));
            }
            Ok(())
        })();
        analysis.remove(workspace_id);
        result
    })
    .await
    .map_err(join_error)?
}

fn join_error(error: impl std::fmt::Display) -> AppError {
    AppError::AppDir(error.to_string())
}
