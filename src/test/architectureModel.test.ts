import { describe, expect, it } from 'vitest';
import {
  buildArchitectureMap,
  classifyArchitecturePath,
} from '@/lib/architectureModel';
import type { GraphNode } from '@/types';

const file = (fileId: number, relativePath: string): GraphNode => ({
  fileId,
  relativePath,
  name: relativePath.split('/').at(-1) ?? relativePath,
  extension: 'ts',
  incomingCount: 0,
  outgoingCount: 0,
});

describe('architecture modules', () => {
  it('classifies platform paths and prioritizes tests and data over UI structure', () => {
    expect(classifyArchitecturePath('src\\pages\\graph.test.tsx').role).toBe(
      'tests',
    );
    expect(classifyArchitecturePath('src/app/models/graph.ts').role).toBe(
      'data',
    );
    expect(
      classifyArchitecturePath('src-tauri/src/commands/import.rs').role,
    ).toBe('services');
    expect(classifyArchitecturePath('src/components/Graph.tsx').role).toBe(
      'interface',
    );
    expect(classifyArchitecturePath('src/lib/tauriClient.ts').role).toBe(
      'services',
    );
    expect(classifyArchitecturePath('scripts/helpers.ts').role).toBe('shared');
  });

  it('keeps relationship direction and separates internal imports from cross-module links', () => {
    const nodes = [
      file(1, 'src/pages/Graph.ts'),
      file(2, 'src/services/scan.ts'),
      file(3, 'src/services/resolve.ts'),
      file(4, 'src/db/store.ts'),
    ];
    const edges = [
      { sourceFileId: 1, targetFileId: 2 },
      { sourceFileId: 1, targetFileId: 3 },
      { sourceFileId: 2, targetFileId: 3 },
      { sourceFileId: 3, targetFileId: 4 },
      { sourceFileId: 4, targetFileId: 100 },
    ].map((edge) => ({
      ...edge,
      importType: 'import',
      isExternal: edge.targetFileId === 100,
    }));
    const graph = buildArchitectureMap(nodes, edges);
    expect(graph.totalLinks).toBe(3);
    expect(
      graph.links.map(({ source, target, count }) => [source, target, count]),
    ).toEqual([
      ['interface', 'services', 2],
      ['services', 'data', 1],
    ]);
    expect(
      graph.modules.find((module) => module.id === 'services'),
    ).toMatchObject({ incoming: 2, internal: 1, outgoing: 1 });
  });
});
