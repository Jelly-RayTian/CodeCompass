import type { GraphEdge, GraphNode } from '@/types';

const columnWidth = 248;
const rowHeight = 100;

export function placeDependencyNodes(
  nodes: GraphNode[],
  edges: GraphEdge[],
  focus: number | null = null,
): Map<number, { x: number; y: number }> {
  const ordered = [...nodes].sort((a, b) =>
    a.relativePath.localeCompare(b.relativePath),
  );
  const incoming = new Map<number, number>();
  const outgoing = new Map<number, number[]>();
  for (const node of ordered) {
    incoming.set(node.fileId, 0);
    outgoing.set(node.fileId, []);
  }
  for (const edge of edges) {
    outgoing.get(edge.sourceFileId)?.push(edge.targetFileId);
    if (incoming.has(edge.targetFileId)) {
      incoming.set(
        edge.targetFileId,
        (incoming.get(edge.targetFileId) ?? 0) + 1,
      );
    }
  }

  const layers = new Map<number, number>();
  if (focus !== null) {
    const targets = new Set(outgoing.get(focus));
    for (const node of ordered) {
      const id = node.fileId;
      layers.set(id, id === focus ? 1 : targets.has(id) ? 2 : 0);
    }
  } else {
    const traverse = (seeds: number[]): void => {
      const queue = [...seeds];
      for (const id of seeds) layers.set(id, 0);
      for (let index = 0; index < queue.length; index++) {
        const id = queue[index];
        if (id === undefined) continue;
        const next = (layers.get(id) ?? 0) + 1;
        for (const target of outgoing.get(id) ?? []) {
          if (!incoming.has(target) || layers.has(target)) continue;
          layers.set(target, Math.min(next, 8));
          queue.push(target);
        }
      }
    };
    traverse(
      ordered
        .filter((node) => incoming.get(node.fileId) === 0)
        .map((node) => node.fileId),
    );
    // An isolated cycle has no entry file. Seed it in stable path order.
    for (const node of ordered) {
      if (!layers.has(node.fileId)) traverse([node.fileId]);
    }
  }

  const columns = new Map<number, number[]>();
  for (const node of ordered) {
    const layer = layers.get(node.fileId) ?? 0;
    const column = columns.get(layer) ?? [];
    column.push(node.fileId);
    columns.set(layer, column);
  }

  const positions = new Map<number, { x: number; y: number }>();
  for (const [layer, column] of columns) {
    column.forEach((id, index) => {
      positions.set(id, {
        x: layer * columnWidth,
        y: (index - (column.length - 1) / 2) * rowHeight,
      });
    });
  }
  return positions;
}
