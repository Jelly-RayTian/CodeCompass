import { useEffect } from 'react';
import { useNodesInitialized, useReactFlow, useStore } from '@xyflow/react';

import type { FileNode } from './DependencyFileNode';

export function DependencyCamera({
  selectedId,
}: {
  selectedId: string | null;
}): null {
  const { fitView, getEdges } = useReactFlow<FileNode>();
  const ready = useNodesInitialized();
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);

  useEffect(() => {
    if (!ready || selectedId === null || width <= 0 || height <= 0)
      return undefined;
    const frame = requestAnimationFrame(() => {
      const reduced =
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ??
        false;
      const nearby = new Set([selectedId]);
      for (const edge of getEdges()) {
        if (edge.source === selectedId) nearby.add(edge.target);
        if (edge.target === selectedId) nearby.add(edge.source);
      }
      // Keep hubs readable even when their links span the repository.
      const focus = nearby.size <= 12 ? [...nearby] : [selectedId];
      void fitView({
        nodes: focus.map((id) => ({ id })),
        maxZoom: width <= 560 ? 1.1 : 1.35,
        padding: 0.28,
        duration: reduced ? 0 : 560,
        ease: (time) => 1 - (1 - time) ** 3,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [fitView, getEdges, ready, selectedId, width, height]);

  return null;
}
