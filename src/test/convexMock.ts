import { getFunctionName, type FunctionReference } from 'convex/server';
import { vi } from 'vitest';

/** Respuestas de `useQuery` por nombre de función ("modulo:funcion"), editables por test. */
export const queryResults = new Map<string, unknown>();
/** Mutations simuladas por nombre de función. */
export const mutationMocks = new Map<string, ReturnType<typeof vi.fn>>();

export function resetConvexMock() {
  queryResults.clear();
  mutationMocks.clear();
}

export function useQueryMock(ref: FunctionReference<'query'>) {
  return queryResults.get(getFunctionName(ref));
}

export function useMutationMock(ref: FunctionReference<'mutation'>) {
  const name = getFunctionName(ref);
  let fn = mutationMocks.get(name);
  if (!fn) {
    fn = vi.fn(async () => null);
    mutationMocks.set(name, fn);
  }
  return fn;
}
