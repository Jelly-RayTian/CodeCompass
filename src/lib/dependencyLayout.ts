import type { GraphEdge, GraphNode } from '@/types';

const columnWidth = 248;
const rowHeight = 100;

type Point = { x: number; y: number };

export type DependencyRegion = Point & {
  path: string;
  width: number;
  height: number;
  fileIds: number[];
};

export function placeDependencyRegions(nodes: GraphNode[]): {
  positions: Map<number, Point>;
  regions: DependencyRegion[];
} | null {
  if (nodes.length < 32) return null;
  const packages = new Map<string, Map<string, GraphNode[]>>();
  for (const node of nodes) {
    const directory = node.relativePath.split('/').slice(0, -1);
    const packageRoot = /^(apps|crates|libs|packages|services)$/.test(
      directory[0] ?? '',
    );
    const depth = packageRoot ? 2 : 1;
    const root = directory.slice(0, depth).join('/') || '.';
    const sectionDepth = directory[depth] === 'src' ? depth + 2 : depth + 1;
    const section = directory.slice(0, sectionDepth).join('/') || '.';
    const sections = packages.get(root) ?? new Map<string, GraphNode[]>();
    const files = sections.get(section) ?? [];
    files.push(node);
    sections.set(section, files);
    packages.set(root, sections);
  }

  const groups = new Map<string, GraphNode[]>();
  for (const [root, sections] of packages) {
    const files = [...sections.values()].flat();
    const remaining: GraphNode[] = [];
    if (files.length > 32) {
      for (const [path, members] of sections) {
        if (path !== root && members.length >= 4) groups.set(path, members);
        else remaining.push(...members);
      }
    } else {
      remaining.push(...files);
    }
    if (remaining.length > 0) groups.set(root, remaining);
  }

  const padding = 32;
  const header = 90;
  const gap = 82;
  const strideX = 224;
  const strideY = 80;
  const shelves = [...groups].map(([path, files]) => {
    const columns = Math.ceil(Math.sqrt(files.length * 0.64));
    return {
      path,
      files,
      columns,
      width: columns * strideX - (strideX - 184) + padding * 2,
      height: Math.ceil(files.length / columns) * strideY + header + 8,
    };
  });
  shelves.sort((a, b) => b.height - a.height || a.path.localeCompare(b.path));
  const area = shelves.reduce(
    (sum, { width, height }) => sum + (width + gap) * (height + gap),
    0,
  );
  const targetWidth = Math.max(
    ...shelves.map(({ width }) => width),
    Math.sqrt(area * 2.7),
  );

  const positions = new Map<number, Point>();
  const regions: DependencyRegion[] = [];
  let x = 0;
  let y = 0;
  let shelfHeight = 0;
  for (const { path, files, columns, width, height } of shelves) {
    if (x > 0 && x + width > targetWidth) {
      x = 0;
      y += shelfHeight + gap;
      shelfHeight = 0;
    }
    files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
    files.forEach(({ fileId }, index) => {
      positions.set(fileId, {
        x: x + padding + (index % columns) * strideX,
        y: y + header + Math.floor(index / columns) * strideY,
      });
    });
    regions.push({
      path,
      x,
      y,
      width,
      height,
      fileIds: files.map((file) => file.fileId),
    });
    x += width + gap;
    shelfHeight = Math.max(shelfHeight, height);
  }
  return { positions, regions };
}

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
