import { getFunctionName, type FunctionReference } from 'convex/server';
import { vi } from 'vitest';

/** Respuestas de `useQuery` por nombre de función ("modulo:funcion"), editables por test. */
export const queryResults = new Map<string, unknown>();
/** Argumentos de la última llamada a `useQuery` por función (para comprobar filtros y búsquedas). */
export const queryArgs = new Map<string, unknown>();
/** Mutations simuladas por nombre de función. */
export const mutationMocks = new Map<string, ReturnType<typeof vi.fn>>();

export function resetConvexMock() {
  queryResults.clear();
  queryArgs.clear();
  mutationMocks.clear();
}

export function useQueryMock(ref: FunctionReference<'query'>, args?: unknown) {
  const name = getFunctionName(ref);
  queryArgs.set(name, args);
  return queryResults.get(name);
}

export function useMutationMock(ref: FunctionReference<'mutation'>) {
  const name = getFunctionName(ref);
  let fn = mutationMocks.get(name);
  if (!fn) {
    fn = vi.fn(async () => null);
    // Las pantallas con interfaz optimista llaman a `withOptimisticUpdate`: en los tests no hay caché.
    Object.assign(fn, { withOptimisticUpdate: () => fn });
    mutationMocks.set(name, fn);
  }
  return fn;
}
