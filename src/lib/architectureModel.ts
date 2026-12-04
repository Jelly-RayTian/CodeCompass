import type { FileEntry, GraphEdge, GraphNode } from '@/types';

export type ArchitectureRole =
  | 'interface'
  | 'services'
  | 'data'
  | 'tests'
  | 'shared';

export const architectureRoles = {
  interface: {
    label: 'Interface',
    zh: '界面',
    color: '#a8d8ff',
    rationale: 'Views, routes, components, and styles',
    rationaleZh: '视图、路由、组件与样式',
  },
  services: {
    label: 'Services',
    zh: '服务',
    color: '#bea9ff',
    rationale: 'Commands, API clients, runtime, and analysis',
    rationaleZh: '命令、API 客户端、运行时与分析',
  },
  data: {
    label: 'Data',
    zh: '数据',
    color: '#78e0bc',
    rationale: 'Database, storage, schemas, and models',
    rationaleZh: '数据库、存储、模式与模型',
  },
  tests: {
    label: 'Tests',
    zh: '测试',
    color: '#f1bf83',
    rationale: 'Tests, fixtures, and test setup',
    rationaleZh: '测试、测试样例与测试配置',
  },
  shared: {
    label: 'Shared',
    zh: '共享',
    color: '#9babc1',
    rationale: 'Shared helpers and files with no matching role',
    rationaleZh: '共享工具及未匹配到专属职责的文件',
  },
} as const;

export interface ArchitectureFile extends GraphNode {
  matched: string;
}

export interface ArchitectureModule {
  id: ArchitectureRole;
  files: ArchitectureFile[];
  internal: number;
  incoming: number;
  outgoing: number;
}

export interface ArchitectureLink {
  source: ArchitectureRole;
  target: ArchitectureRole;
  count: number;
  examples: Array<{ importer: string; dependency: string }>;
}

interface Classification {
  role: ArchitectureRole;
  matched: string;
}

const rules: ReadonlyArray<{ role: ArchitectureRole; pattern: RegExp }> = [
  {
    role: 'tests',
    pattern:
      /(?:^|\/)(?:__tests__|tests?|testing|fixtures?|specs?|benches)(?:\/|$)|\.(?:test|spec)\.[^/]+$/i,
  },
  {
    role: 'data',
    pattern:
      /(?:^|\/)(?:db|schema|schemas|migrations|models|repositories|storage|database|store|state|entities|types)(?:\/|\.|$)/i,
  },
  {
    role: 'interface',
    pattern:
      /(?:^|\/)(?:components|views|pages|app|ui|styles|layouts|widgets|i18n)(?:\/|\.|$)|\.(?:tsx|jsx|css|scss|vue|svelte)$/i,
  },
  {
    role: 'services',
    pattern:
      /(?:^|\/)(?:commands|services|api|analysis|scanner|routes|controllers|handlers|server|runtime|workers|tasks|git|platform|adapters|clients|tauriClient|apiClient)(?:\/|\.|$)/i,
  },
];

export function classifyArchitecturePath(path: string): Classification {
  const normalized = path.replace(/\\/g, '/');
  for (const { role, pattern } of rules) {
    const matched = normalized.match(pattern)?.[0];
    if (matched !== undefined)
      return { role, matched: matched.replace(/^\/|[/.]$/g, '') };
  }
  return { role: 'shared', matched: '' };
}

export function buildArchitectureMap(
  nodes: GraphNode[],
  edges: GraphEdge[],
  indexed: FileEntry[] = [],
) {
  const all = new Map(nodes.map((node) => [node.fileId, node]));
  for (const file of indexed) {
    if (!file.isPresent || all.has(file.id)) continue;
    all.set(file.id, {
      fileId: file.id,
      name: file.name,
      relativePath: file.relativePath,
      extension: file.extension,
      incomingCount: 0,
      outgoingCount: 0,
    });
  }
  const modules = new Map<ArchitectureRole, ArchitectureModule>();
  const fileRole = new Map<number, ArchitectureRole>();
  const links = new Map<string, ArchitectureLink>();
  for (const node of all.values()) {
    const { role, matched } = classifyArchitecturePath(node.relativePath);
    const module = modules.get(role) ?? {
      id: role,
      files: [],
      internal: 0,
      incoming: 0,
      outgoing: 0,
    };
    module.files.push({ ...node, matched });
    modules.set(role, module);
    fileRole.set(node.fileId, role);
  }

  for (const edge of edges) {
    if (edge.isExternal) continue;
    const importer = all.get(edge.sourceFileId);
    const dependency = all.get(edge.targetFileId);
    const source = fileRole.get(edge.sourceFileId);
    const target = fileRole.get(edge.targetFileId);
    if (
      source === undefined ||
      target === undefined ||
      importer === undefined ||
      dependency === undefined
    )
      continue;
    const sourceModule = modules.get(source);
    const targetModule = modules.get(target);
    if (sourceModule === undefined || targetModule === undefined) continue;
    if (source === target) {
      sourceModule.internal += 1;
      continue;
    }
    sourceModule.outgoing += 1;
    targetModule.incoming += 1;
    const key = `${source}:${target}`;
    const link = links.get(key) ?? { source, target, count: 0, examples: [] };
    link.count += 1;
    if (link.examples.length < 4)
      link.examples.push({
        importer: importer.relativePath,
        dependency: dependency.relativePath,
      });
    links.set(key, link);
  }

  const ordered = (Object.keys(architectureRoles) as ArchitectureRole[])
    .map((role) => modules.get(role))
    .filter((module): module is ArchitectureModule => module !== undefined);
  for (const module of ordered)
    module.files.sort((left, right) =>
      left.relativePath.localeCompare(right.relativePath),
    );
  const paths = [...links.values()].sort(
    (left, right) => right.count - left.count,
  );
  return {
    modules: ordered,
    links: paths,
    totalLinks: paths.reduce((total, path) => total + path.count, 0),
    totalFiles: all.size,
  };
}
