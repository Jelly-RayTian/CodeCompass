import { describe, expect, it } from 'vitest';

import {
  placeDependencyNodes,
  placeDependencyRegions,
} from '@/lib/dependencyLayout';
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
  it('spreads a dense monorepo into non-overlapping directory regions', () => {
    const nodes = Array.from({ length: 142 }, (_, index) => {
      const node = file(index + 1);
      const directory = ['pages', 'components', 'services', 'tests'][index % 4];
      const pkg = index < 112 ? 'web' : 'core';
      return {
        ...node,
        relativePath: `packages/${pkg}/src/${directory}/${node.name}`,
      };
    });
    const layout = placeDependencyRegions(nodes);
    if (layout === null) throw new Error('Expected directory regions');
    const { positions, regions } = layout;
    expect(positions.size).toBe(142);
    expect(regions.map(({ path }) => path)).toContain('packages/core');
    expect(regions.map(({ path }) => path)).toContain('packages/web/src/pages');
    expect(layout).toEqual(placeDependencyRegions([...nodes].reverse()));
    for (const [index, region] of regions.entries()) {
      for (const id of region.fileIds) {
        const point = positions.get(id)!;
        expect(point.x).toBeGreaterThan(region.x);
        expect(point.y).toBeGreaterThan(region.y);
        expect(point.x + 184).toBeLessThan(region.x + region.width);
        expect(point.y + 53).toBeLessThan(region.y + region.height);
      }
      for (const other of regions.slice(index + 1)) {
        expect(
          region.x + region.width <= other.x ||
            other.x + other.width <= region.x ||
            region.y + region.height <= other.y ||
            other.y + other.height <= region.y,
        ).toBe(true);
      }
    }
    const width = Math.max(...regions.map(({ x, width }) => x + width));
    const height = Math.max(...regions.map(({ y, height }) => y + height));
    expect(width / height).toBeGreaterThan(0.9);
    expect(width / height).toBeLessThan(3);
  });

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
