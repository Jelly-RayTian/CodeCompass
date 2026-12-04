export type RepositorySource =
  | { kind: 'local'; path: string }
  | { kind: 'github'; address: string }
  | { kind: 'example' };

export function repositoryError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String(error.message);
  }
  return String(error);
}
