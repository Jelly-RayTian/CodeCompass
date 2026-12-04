import { parse, type ParserPlugin } from '@babel/parser';

import type {
  DependencyGraph,
  GraphNode,
  ImportEntry,
  WorkspaceInsights,
} from '@/types';

export interface WebSourceFile {
  id: number;
  path: string;
  content: string;
}

const extensions = [
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.mts',
  '.cts',
];

function findTarget(
  path: string,
  specifier: string,
  byPath: Map<string, WebSourceFile>,
): WebSourceFile | undefined {
  const relative = specifier.startsWith('.');
  if (!relative && !specifier.startsWith('@/')) return undefined;
  const parts = relative ? path.split('/').slice(0, -1) : ['src'];
  for (const segment of (relative ? specifier : specifier.slice(2)).split(
    '/',
  )) {
    if (segment === '..') {
      if (parts.length === 0) return undefined;
      parts.pop();
    } else if (segment !== '.' && segment !== '') {
      parts.push(segment);
    }
  }

  const candidate = parts.join('/');
  const exact = byPath.get(candidate);
  if (exact !== undefined) return exact;
  const stem = candidate.replace(/\.(?:mjs|cjs|js|jsx)$/, '');
  for (const extension of extensions) {
    const found =
      byPath.get(stem + extension) ??
      byPath.get(candidate + '/index' + extension);
    if (found !== undefined) return found;
  }
  return undefined;
}

function readImports(
  file: WebSourceFile,
): Array<{ specifier: string; kind: string; line: number | null }> {
  const plugins: ParserPlugin[] = ['typescript', 'decorators-legacy'];
  if (!/\.(?:ts|mts|cts)$/.test(file.path)) plugins.push('jsx');

  try {
    const tree = parse(file.content, {
      sourceType: 'unambiguous',
      plugins,
      errorRecovery: true,
      createImportExpressions: true,
    });
    const imports: ReturnType<typeof readImports> = [];
    const stack: unknown[] = [tree.program];
    while (stack.length > 0) {
      const item = stack.pop();
      if (typeof item !== 'object' || item === null || !('type' in item))
        continue;
      const node = item as Record<string, unknown>;
      let source: unknown;
      let kind: string | null = null;
      switch (node.type) {
        case 'ImportDeclaration':
          source = node.source;
          kind = 'import';
          break;
        case 'ExportNamedDeclaration':
        case 'ExportAllDeclaration':
          source = node.source;
          kind = 're-export';
          break;
        case 'ImportExpression':
          source = node.source;
          kind = 'dynamic import';
          break;
        case 'CallExpression':
          if (
            typeof node.callee === 'object' &&
            node.callee !== null &&
            'name' in node.callee &&
            node.callee.name === 'require' &&
            Array.isArray(node.arguments)
          ) {
            source = node.arguments[0];
            kind = 'require';
          }
          break;
      }
      if (
        kind !== null &&
        typeof source === 'object' &&
        source !== null &&
        'value' in source &&
        typeof source.value === 'string'
      ) {
        const loc = (source as { loc?: { start?: { line?: number } } }).loc;
        imports.push({
          specifier: source.value,
          kind,
          line: loc?.start?.line ?? null,
        });
      }
      for (const child of Object.values(node)) {
        if (Array.isArray(child)) {
          for (const value of child) stack.push(value);
        } else if (
          typeof child === 'object' &&
          child !== null &&
          'type' in child
        ) {
          stack.push(child);
        }
      }
    }
    return imports;
  } catch {
    // One unparsable source does not prevent reading the rest of this snapshot.
    return [];
  }
}

export function analyzeWebSnapshot(files: WebSourceFile[]): {
  graph: DependencyGraph;
  imports: ImportEntry[];
  insights: WorkspaceInsights;
} {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const outgoing = new Map<number, number[]>();
  const incoming = new Map<number, number>();
  const imports: ImportEntry[] = [];
  const edges: DependencyGraph['edges'] = [];
  for (const file of files) {
    for (const reference of readImports(file)) {
      const target = findTarget(file.path, reference.specifier, byPath);
      const isExternal =
        !reference.specifier.startsWith('.') &&
        !reference.specifier.startsWith('@/');
      imports.push({
        id: imports.length + 1,
        sourceFileId: file.id,
        targetSpecifier: reference.specifier,
        resolvedTargetFileId: target?.id ?? null,
        importType: reference.kind,
        isExternal,
        startLine: reference.line,
        startColumn: null,
      });
      if (target !== undefined) {
        edges.push({
          sourceFileId: file.id,
          targetFileId: target.id,
          importType: reference.kind,
          isExternal: false,
        });
        const related = outgoing.get(file.id) ?? [];
        related.push(target.id);
        outgoing.set(file.id, related);
        incoming.set(target.id, (incoming.get(target.id) ?? 0) + 1);
      }
    }
  }

  const nodes: GraphNode[] = files.map((file) => ({
    fileId: file.id,
    name: file.path.split('/').at(-1) ?? file.path,
    relativePath: file.path,
    extension: file.path.split('.').at(-1) ?? null,
    incomingCount: incoming.get(file.id) ?? 0,
    outgoingCount: outgoing.get(file.id)?.length ?? 0,
  }));
  const byId = new Map(nodes.map((node) => [node.fileId, node]));
  const visiting = new Set<number>();
  const visited = new Set<number>();
  const cycles: DependencyGraph['cycles'] = [];
  const chain: number[] = [];
  const visit = (id: number): void => {
    if (visiting.has(id)) {
      const fileIds = [...chain.slice(chain.indexOf(id)), id];
      if (cycles.length < 8) {
        cycles.push({
          fileIds,
          filePaths: fileIds.map((key) => byId.get(key)?.relativePath ?? ''),
        });
      }
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    chain.push(id);
    for (const target of outgoing.get(id) ?? []) visit(target);
    chain.pop();
    visiting.delete(id);
    visited.add(id);
  };
  for (const node of nodes) visit(node.fileId);

  const entries = nodes
    .filter(
      (node) =>
        /^(?:index|main|app)\.[cm]?[jt]sx?$/i.test(node.name) &&
        node.outgoingCount > 0,
    )
    .slice(0, 5);
  const queue = entries.map((node) => ({ id: node.fileId, depth: 0 }));
  const seen = new Set(queue.map((node) => node.id));
  const readingPath: WorkspaceInsights['readingPath'] = [];
  for (const { id, depth } of queue) {
    const node = byId.get(id);
    if (node === undefined || readingPath.length >= 16) break;
    readingPath.push({
      fileId: id,
      relativePath: node.relativePath,
      name: node.name,
      order: readingPath.length,
      depth,
      reason:
        depth === 0
          ? 'Conventional entry file with repository imports'
          : 'Reached through a resolved repository import',
    });
    for (const target of outgoing.get(id) ?? []) {
      if (!seen.has(target)) {
        seen.add(target);
        queue.push({ id: target, depth: depth + 1 });
      }
    }
  }
  return {
    graph: {
      nodes,
      edges,
      cycles,
      totalFiles: files.length,
      totalImports: edges.length,
      totalGraphNodes: nodes.length,
      truncated: false,
    },
    imports,
    insights: {
      entryPoints: entries.map((node) => ({
        fileId: node.fileId,
        relativePath: node.relativePath,
        name: node.name,
        confidence: 0.7,
        reasons: [
          'Conventional entry filename',
          'Imports at least one file in the repository',
        ],
      })),
      readingPath,
      findings: [],
    },
  };
}
