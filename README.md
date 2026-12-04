# CodeCompass

<p align="center">
  <img src="docs/codecompass-logo.svg" alt="CodeCompass" width="120" />
</p>

**A local-first desktop application for understanding unfamiliar code repositories.**

[![CI](https://github.com/Jelly-RayTian/CodeCompass/actions/workflows/ci.yml/badge.svg)](https://github.com/Jelly-RayTian/CodeCompass/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Jelly-RayTian/CodeCompass?label=release)](https://github.com/Jelly-RayTian/CodeCompass/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform: Windows](https://img.shields.io/badge/platform-Windows-0078D4)](#installation)

**Status: v1.0.2 Stable** — release-hardened Windows distribution.

CodeCompass analyzes TypeScript and JavaScript projects to help you navigate, understand, and assess codebases — entirely offline. Repository analysis runs locally. Importing a public GitHub repository downloads its source; CodeCompass does not upload your workspace.

## Open a repository

Choose a local folder, open the bundled sample, or enter a public GitHub
repository as `owner/repository` or a GitHub HTTPS URL. CodeCompass downloads
and retains an immutable local snapshot of the supported source and metadata
for a GitHub import. The source is scanned and analyzed on the Mac, then the
dependency graph opens. Repeat imports reuse an identical snapshot.

## Why I Built CodeCompass

When I join a new codebase, I ask the same questions every time: _Where is the entry point? What order should I read the files? Which modules are tightly coupled? What would break if I change this function?_

Existing tools either upload your code to the cloud or require setting up complex language servers. I wanted a **single binary** that I could point at any folder and get instant structural understanding — no configuration, no network, no risk.

## Hero Screenshot

![Home](docs/screenshots/home.png)

## Demo

![CodeCompass demo](docs/screenshots/demo.gif)

## Features

| Category                | Highlights                                                                |
| ----------------------- | ------------------------------------------------------------------------- |
| **Repository Scanning** | Recursive traversal, ignore rules, incremental change detection           |
| **AST Analysis**        | Static/dynamic imports, re-exports, CommonJS `require`                    |
| **Symbol Indexing**     | Functions, classes, interfaces, types, enums, React components            |
| **Dependency Graph**    | Interactive React Flow, cycle detection, node details, large-graph safety |
| **Symbol Search**       | Name/kind filtering, pagination, click-to-view                            |
| **Code Viewer**         | Monaco Editor, syntax highlighting, search, 1 MB safety cap               |
| **Insights**            | Entry-point detection, reading paths, structural findings                 |
| **Impact Analysis**     | Call graph, transitive dependents, change risk scoring                    |
| **Git Integration**     | Branch/status/commits, co-change hotspots (optional, local only)          |
| **Repository Health**   | Evidence-based risk signals with explicit heuristic caveats               |
| **Evolution Dashboard** | Commit timeline, churn ranking, and co-change hotspots                    |
| **Plugin Architecture** | Registry-based analyzers with TypeScript/JavaScript and CSS               |
| **i18n**                | Chinese / English                                                         |

## Demo Workflow

1. **Add Folder** — select your project directory
2. **Scan** — indexes `.ts/.tsx/.js/.jsx` files (metadata only, no content stored)
3. **Analyze** — extracts imports, symbols, and call references via OXC AST parsing
4. **Explore** — dependency graph, symbol search, source viewer
5. **Understand** — Insights for entry points, reading paths, and change-impact risks

## Architecture

```
┌─ React Frontend ──────────────────────────────┐
│  Workspaces · Graph · Insights · Viewer        │
│  Monaco Editor (bundled, offline) · React Flow │
│  i18n · useAsyncData · typed tauriClient        │
├────────────────────────────────────────────────┤
│         Tauri IPC (typed invoke)               │
├─ Rust Backend ────────────────────────────────┤
│  Scanner (walkdir) · Parser (OXC 0.45)         │
│  Symbol/Reference extraction · Graph builder   │
│  Import resolver · Git subprocess (safe args)  │
│  ScanManager / AnalysisManager (cancellation)  │
├────────────────────────────────────────────────┤
│  SQLite (WAL, rusqlite bundled, V1→V9)         │
│  refinery migrations (embedded at compile time)│
└────────────────────────────────────────────────┘
```

See [docs/architecture.md](docs/architecture.md) for the full data-flow
and layer responsibilities, and [docs/technical-decisions.md](docs/technical-decisions.md)
for the rationale behind each technology choice.

## Installation

Download from [Releases](https://github.com/Jelly-RayTian/CodeCompass/releases):

- **NSIS**: `CodeCompass_1.0.2_x64-setup.exe` (required)
- **MSI**: `CodeCompass_1.0.2_x64_en-US.msi` (required)
- **Checksums**: `SHA256SUMS.txt`

> Installers are **unsigned** — Windows SmartScreen may warn. Click "More info" → "Run anyway".

**Uninstall**: Settings → Apps → CodeCompass → Uninstall. Your source files are never modified.

### macOS build

The macOS packaging workflow builds a universal disk image for Apple Silicon
and Intel. The package targets macOS 12 or later. It uses an ad-hoc signature
and has no Apple notarization. A downloaded build may require approval in
macOS Privacy & Security.

On a Mac with Xcode Command Line Tools, Node.js 22 and Rust stable:

```bash
npm ci
rustup target add aarch64-apple-darwin x86_64-apple-darwin
npm run tauri:build -- --target universal-apple-darwin
```

The bundles go to `src-tauri/target/universal-apple-darwin/release/bundle/`.
The GitHub Actions workflow **Build macOS** verifies both CPU architectures,
checks the app signature and uploads the DMG with its build log.

## Development

```bash
git clone https://github.com/Jelly-RayTian/CodeCompass.git
cd CodeCompass
npm install
npm run tauri:dev
```

## Testing

```bash
npm test                       # frontend tests (Vitest)
npm run lint                   # ESLint
npm run typecheck              # TypeScript strict check
cd src-tauri && cargo test
cd src-tauri && cargo clippy --all-targets -- -D warnings
```

See [docs/test-matrix.md](docs/test-matrix.md) for the full test
breakdown and [docs/benchmarks.md](docs/benchmarks.md) for performance
measurements.

## Benchmarks

Reproducible benchmarks measure scan, analysis, and graph construction
on generated fixtures of 100 / 1,000 / 5,000 source files.

```bash
npm run bench:summary          # single-shot markdown table
cd src-tauri && cargo bench    # Criterion statistical reports
```

See [docs/benchmarks.md](docs/benchmarks.md) for methodology and latest
results.

## Privacy Guarantees

- **100% local** — your source code never leaves your machine
- **No telemetry** — zero analytics, zero usage tracking
- **Local workflow works offline** — explicitly importing from GitHub makes an HTTPS download; scan and analysis run locally.
- **No secrets logging** — source contents, API keys, and tokens are never logged
- **Read-only analysis** — CodeCompass never executes, modifies, or deletes your code

See [docs/privacy-audit.md](docs/privacy-audit.md) for the evidence-based
audit and [docs/privacy.md](docs/privacy.md) for the user-facing
statement.

## Screenshot Gallery

| Home                               | Workspaces                                     |
| ---------------------------------- | ---------------------------------------------- |
| ![Home](docs/screenshots/home.png) | ![Workspaces](docs/screenshots/workspaces.png) |

| Dependency Graph                     | Code Viewer                            |
| ------------------------------------ | -------------------------------------- |
| ![Graph](docs/screenshots/graph.png) | ![Viewer](docs/screenshots/viewer.png) |

| Insights                                   |
| ------------------------------------------ |
| ![Insights](docs/screenshots/insights.png) |

> Screenshots and the demo GIF are captured from a running release build;
> see [docs/screenshots/README.md](docs/screenshots/README.md) for the
> reproducible capture checklist.

## Technical Challenges & Solutions

- **Safe deletion reconciliation on cancelled scans** — a monotonic
  `scan_generation` counter (migration V8) replaces second-resolution
  timestamp comparison, so files are only marked removed after a
  _complete_ traversal. Cancelled or error-degraded scans preserve the
  previous snapshot.
- **AST parsing of untrusted source** — OXC parses in-memory; malformed
  files produce diagnostics but never block analysis of the rest of the
  workspace.
- **Large-repo graph safety** — the dependency graph truncates at 500
  nodes with a `truncated` flag rather than refusing to render, so
  thousand-file repos show a clear warning instead of a silent freeze.
- **Offline, on-demand Monaco** — the Monaco Editor runtime is bundled via
  Vite workers instead of loaded from a CDN, preserving the no-network
  guarantee. The Viewer route loads it on demand, keeping Monaco out of
  the initial application bundle.
- **Cross-thread SQLite access** — `Database` wraps
  `Mutex<Connection>` (Connection is `Send` not `Sync`), managed as
  Tauri state so all command handlers share one connection safely.

## Known Limitations

- **Windows only** — macOS and Linux not tested
- **Unsigned installers** — SmartScreen may warn during installation
- **TypeScript/JavaScript/CSS analyzers** — no Python, Rust, or other language
  analyzers yet
- **No auto-update** — users must manually download new versions
- **Large repos (>10k files)** — analysis is batch-only; graph view truncates to 500 nodes with a warning
- **Git optional** — the Git panel requires `git` on `PATH`; without it the panel simply shows "not a repo"

## Roadmap

| Milestone                           | Status      |
| ----------------------------------- | ----------- |
| Foundation (Tauri + React + SQLite) | ✅ Complete |
| Repository Scanning                 | ✅ Complete |
| AST Import Analysis                 | ✅ Complete |
| File Dependency Graph               | ✅ Complete |
| Symbol Indexing & Search            | ✅ Complete |
| Code Viewer & Navigation            | ✅ Complete |
| Entry Points & Insights             | ✅ Complete |
| Call Graph & Impact Analysis        | ✅ Complete |
| Git Integration                     | ✅ Complete |
| Release Engineering & Distribution  | ✅ Complete |
| Polish & Stable Release             | ✅ Complete |

See [docs/roadmap.md](docs/roadmap.md) for the detailed plan.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) for development guidelines.

## License

MIT

## GitHub Pages edition

The browser edition opens public GitHub repositories and the bundled Trailmark
example. It fetches the default-branch commit tree and raw JavaScript or
TypeScript files directly from GitHub. A browser-side parser builds the import
graph, reading path and source view. Code stays in the browser session. The web
edition opens up to 150 files within a 5 MB source budget, and offers a desktop
download for larger or local workspaces.

Run `npm run build:pages` to build into `dist-pages` with relative asset paths
and hash routing. The deployment branch serves that directory from its root.
The desktop build continues to use Tauri and OXC.
