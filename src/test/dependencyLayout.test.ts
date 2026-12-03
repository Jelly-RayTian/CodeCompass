import { describe, expect, it } from 'vitest';

import { placeDependencyNodes } from '@/lib/dependencyLayout';
import type { GraphEdge, GraphNode } from '@/types';

function file(fileId: number): GraphNode {
  return {
    fileId,
    name: `file-${fileId}.ts`,
    relativePath: `src/file-${fileId}.ts`,
    extension: 'ts',
    incomingCount: 0,
    outgoingCount: 0,
  };
}

function dependency(sourceFileId: number, targetFileId: number): GraphEdge {
  return {
    sourceFileId,
    targetFileId,
    importType: 'import',
    isExternal: false,
  };
}

describe('dependency layout', () => {
  it('layers imports from left to right and still places a disconnected cycle', () => {
    const nodes = [file(5), file(3), file(1), file(4), file(2)];
    const edges = [
      dependency(1, 2),
      dependency(2, 3),
      dependency(4, 5),
      dependency(5, 4),
    ];
    const positions = placeDependencyNodes(nodes, edges);
    expect(positions.size).toBe(nodes.length);
    expect(positions.get(1)?.x).toBeLessThan(positions.get(2)?.x ?? 0);
    expect(positions.get(2)?.x).toBeLessThan(positions.get(3)?.x ?? 0);
    expect(positions).toEqual(
      placeDependencyNodes([...nodes].reverse(), edges),
    );
  });

  it('places the focused file between referencers and its direct imports', () => {
    const positions = placeDependencyNodes(
      [file(1), file(2), file(3)],
      [dependency(1, 2), dependency(2, 3)],
      2,
    );
    expect(positions.get(1)?.x).toBeLessThan(positions.get(2)?.x ?? 0);
    expect(positions.get(2)?.x).toBeLessThan(positions.get(3)?.x ?? 0);
  });
});
