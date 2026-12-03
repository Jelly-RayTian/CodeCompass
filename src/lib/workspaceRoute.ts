import { useSearchParams } from 'react-router-dom';

import type { IndexedFolder } from '@/types';
import type { AsyncState } from './useAsyncData';

export function workspaceIdFrom(params: URLSearchParams): number | null {
  const value = params.get('workspaceId');
  if (value === null || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function withWorkspace(path: string, id: number | null): string {
  return id === null ? path : `${path}?workspaceId=${id}`;
}

export function useWorkspaceRoute(
  folders: AsyncState<IndexedFolder[]>,
): [number | null, (id: number | null) => void] {
  const [params, setParams] = useSearchParams();
  const requested = workspaceIdFrom(params);
  const active =
    folders.status === 'ready' &&
    folders.data.some((folder) => folder.id === requested)
      ? requested
      : null;

  return [
    active,
    (id) => {
      const next = new URLSearchParams(params);
      if (id === null) next.delete('workspaceId');
      else next.set('workspaceId', String(id));
      setParams(next, { replace: true });
    },
  ];
}
