import type {
  FileEntry,
  IndexedFolder,
  SourceFile,
  WorkspaceInsights,
} from '@/types';
import type { RepositorySource } from './repositorySource';
import type { analyzeWebSnapshot, WebSourceFile } from './webAnalysis';

export const maxWebFiles = 150;
const maxFileBytes = 200_000;
const maxSnapshotBytes = 5_000_000;

interface TreeItem {
  path: string;
  type: string;
  mode: string;
  size?: number;
}

interface GitHubCommit {
  sha: string;
  commit: { tree: { sha: string } };
}

interface Snapshot {
  folder: IndexedFolder;
  load: () => Promise<WebSourceFile[]>;
  files: WebSourceFile[];
  analysis: ReturnType<typeof analyzeWebSnapshot> | null;
  limited: boolean;
}

const snapshots = new Map<number, Snapshot>();
let nextWorkspace = 0;
let nextFile = 0;

function addressOf(value: string): string {
  const address = value
    .trim()
    .replace(/^https:\/\/github\.com\//i, '')
    .replace(/\/$/, '')
    .replace(/\.git$/i, '');
  if (
    !/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/i.test(address) ||
    /\/\.{1,2}$/.test(address)
  ) {
    throw new Error(
      'Enter a public GitHub repository as owner/name or a github.com HTTPS URL.',
    );
  }
  return address;
}

async function request(url: string): Promise<Response> {
  const response = await fetch(url, { signal: AbortSignal.timeout(18_000) });
  if (response.status === 403 || response.status === 429) {
    throw new Error(
      'GitHub has temporarily limited requests. Wait a moment or try the sample repository.',
    );
  }
  if (response.status === 404)
    throw new Error('GitHub could not find that public repository.');
  if (!response.ok)
    throw new Error(
      `GitHub returned HTTP ${response.status}. Try again shortly.`,
    );
  return response;
}

const sample: Record<string, string> = {
  'src/index.ts':
    "import { loadRoutes } from './routes';\nimport { elevationGain } from './elevation';\n\nexport function summarizeTrail(name: string) {\n  const points = loadRoutes(name);\n  return { name, points: points.length, elevationGain: elevationGain(points) };\n}\n",
  'src/routes.ts':
    "import type { Waypoint } from './types';\n\nexport function loadRoutes(name: string): Waypoint[] {\n  return name === 'Pine Ridge' ? [{ elevation: 40 }, { elevation: 110 }] : [];\n}\n",
  'src/elevation.ts':
    "import type { Waypoint } from './types';\n\nexport function elevationGain(points: Waypoint[]): number {\n  return points.slice(1).reduce((total, point, i) =>\n    total + Math.max(0, point.elevation - points[i].elevation), 0);\n}\n",
  'src/types.ts': 'export interface Waypoint {\n  elevation: number;\n}\n',
};

async function prepare(source: RepositorySource): Promise<IndexedFolder> {
  let path: string;
  let name: string;
  let limited = false;
  let load: Snapshot['load'];

  if (source.kind === 'example') {
    path = 'Bundled example';
    name = 'Trailmark (sample)';
    load = async () =>
      Object.entries(sample).map(([path, content]) => ({
        id: ++nextFile,
        path,
        content,
      }));
  } else if (source.kind === 'github') {
    const repository = addressOf(source.address);
    const endpoint = `https://api.github.com/repos/${repository}`;
    const commit = (await (
      await request(`${endpoint}/commits/HEAD`)
    ).json()) as GitHubCommit;
    const response = (await (
      await request(
        `${endpoint}/git/trees/${commit.commit.tree.sha}?recursive=1`,
      )
    ).json()) as { tree: TreeItem[]; truncated: boolean };
    path = `https://github.com/${repository}/tree/${commit.sha}`;
    name = repository;

    const candidates = response.tree
      .filter(
        (item) =>
          item.type === 'blob' &&
          ['100644', '100755'].includes(item.mode) &&
          /\.[cm]?[jt]sx?$/i.test(item.path) &&
          !/\.d\.[cm]?ts$/i.test(item.path) &&
          !/(?:^|\/)(?:node_modules|dist|vendor|coverage)(?:\/|$)/.test(
            item.path,
          ),
      )
      .sort(
        (a, b) =>
          Number(!a.path.startsWith('src/')) -
            Number(!b.path.startsWith('src/')) || a.path.localeCompare(b.path),
      );

    const selected: TreeItem[] = [];
    let bytes = 0;
    for (const item of candidates) {
      const size = item.size ?? Infinity;
      if (
        size > maxFileBytes ||
        bytes + size > maxSnapshotBytes ||
        selected.length >= maxWebFiles
      )
        continue;
      selected.push(item);
      bytes += size;
    }
    limited = response.truncated || selected.length < candidates.length;
    if (selected.length === 0)
      throw new Error(
        'This snapshot has no supported JavaScript or TypeScript files within the web size limits.',
      );

    load = async () => {
      const loaded: WebSourceFile[] = [];
      for (let offset = 0; offset < selected.length; offset += 8) {
        const batch = selected.slice(offset, offset + 8);
        loaded.push(
          ...(await Promise.all(
            batch.map(async (item) => {
              const encoded = item.path
                .split('/')
                .map(encodeURIComponent)
                .join('/');
              const raw = await request(
                `https://raw.githubusercontent.com/${repository}/${commit.sha}/${encoded}`,
              );
              return {
                id: ++nextFile,
                path: item.path,
                content: await raw.text(),
              };
            }),
          )),
        );
      }
      return loaded;
    };
  } else {
    throw new Error('Open local folders with the CodeCompass desktop app.');
  }

  const same = Array.from(snapshots.values()).find(
    (snapshot) => snapshot.folder.path.toLowerCase() === path.toLowerCase(),
  );
  if (same !== undefined) return same.folder;
  const folder: IndexedFolder = {
    id: ++nextWorkspace,
    name,
    path,
    addedAt: Date.now() / 1000,
    lastSuccessfulScanAt: null,
    availability: 'available',
    monitoringEnabled: false,
    scanStatus: 'idle',
  };
  snapshots.set(folder.id, {
    folder,
    load,
    files: [],
    analysis: null,
    limited,
  });
  return folder;
}

function current(id: unknown): Snapshot {
  const snapshot = snapshots.get(Number(id));
  if (snapshot === undefined)
    throw new Error(
      'Open the repository again to analyze it in this browser session.',
    );
  return snapshot;
}

function fileEntries(snapshot: Snapshot): FileEntry[] {
  return snapshot.files.map((file) => ({
    id: file.id,
    workspaceId: snapshot.folder.id,
    relativePath: file.path,
    name: file.path.split('/').at(-1) ?? file.path,
    parentPath: file.path.split('/').slice(0, -1).join('/'),
    extension: file.path.split('.').at(-1) ?? null,
    sizeBytes: new TextEncoder().encode(file.content).length,
    createdAt: null,
    modifiedAt: null,
    indexedAt: snapshot.folder.lastSuccessfulScanAt,
    lastSeenAt: snapshot.folder.lastSuccessfulScanAt,
    fingerprint: null,
    previousFingerprint: null,
    isPresent: true,
    changeStatus: 'unchanged',
  }));
}

export async function invokeWeb(
  command: string,
  args?: Record<string, unknown>,
): Promise<unknown> {
  switch (command) {
    case 'get_application_info':
      return { name: 'CodeCompass', version: 'Web', buildTimestamp: '' };
    case 'list_indexed_folders_command':
      return [...snapshots.values()]
        .filter((item) => item.analysis !== null)
        .map((item) => item.folder);
    case 'prepare_repository':
      return prepare(args?.source as RepositorySource);
    case 'scan_and_analyze_workspace': {
      const snapshot = current(args?.workspaceId);
      if (snapshot.analysis === null) {
        snapshot.files = await snapshot.load();
        const { analyzeWebSnapshot } = await import('./webAnalysis');
        snapshot.analysis = analyzeWebSnapshot(snapshot.files);
      }
      snapshot.folder.scanStatus = 'completed';
      snapshot.folder.lastSuccessfulScanAt = Date.now() / 1000;
      return undefined;
    }
    case 'get_dependency_graph':
      return current(args?.workspaceId).analysis?.graph;
    case 'get_workspace_insights': {
      const snapshot = current(args?.workspaceId);
      const insights = snapshot.analysis?.insights;
      if (!snapshot.limited || insights === undefined) return insights;
      const finding: WorkspaceInsights['findings'][number] = {
        category: 'Coverage',
        severity: 'info',
        title: 'Partial snapshot',
        description: 'Some files were excluded by the browser size limits.',
        evidence: [
          `${snapshot.files.length} JavaScript and TypeScript files were loaded.`,
        ],
        limitation:
          'Relationships only reflect the files loaded in this session.',
        investigation:
          'Use the desktop application to examine a larger local checkout.',
      };
      return { ...insights, findings: [finding] };
    }
    case 'list_workspace_files_command':
      return fileEntries(current(args?.id));
    case 'get_file_imports':
    case 'get_references_to_file':
      return [...snapshots.values()]
        .flatMap((snapshot) => snapshot.analysis?.imports ?? [])
        .filter(
          (item) =>
            (command === 'get_file_imports'
              ? item.sourceFileId
              : item.resolvedTargetFileId) === Number(args?.fileId),
        );
    case 'read_source_file': {
      const file = current(args?.workspaceId).files.find(
        (item) => item.path === args?.relativePath,
      );
      if (file === undefined)
        throw new Error('This file is not in the current snapshot.');
      const result: SourceFile = {
        content: file.content,
        language: /\.[cm]?tsx?$/i.test(file.path) ? 'typescript' : 'javascript',
        totalLines: file.content.split('\n').length,
        truncated: false,
      };
      return result;
    }
    default:
      throw new Error(
        'This operation is available in the desktop application.',
      );
  }
}
