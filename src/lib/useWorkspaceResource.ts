import { useEffect, useState } from 'react';

import type { AsyncState } from './useAsyncData';

export function useWorkspaceResource<T>(
  id: number | null,
  load: (workspaceId: number) => Promise<T>,
): AsyncState<T> | null {
  const [result, setResult] = useState<{
    id: number;
    state: AsyncState<T>;
  } | null>(null);

  useEffect(() => {
    if (id === null) return undefined;
    let active = true;
    setResult(null);
    void load(id).then(
      (data) => {
        if (active) setResult({ id, state: { status: 'ready', data } });
      },
      (error: unknown) => {
        if (active) {
          setResult({
            id,
            state: {
              status: 'error',
              message: error instanceof Error ? error.message : String(error),
            },
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [id, load]);

  if (id === null) return null;
  return result?.id === id ? result.state : { status: 'loading' };
}
