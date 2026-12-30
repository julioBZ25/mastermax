/**
 * Destino al que se iba cuando faltaba la sesión (p. ej. un enlace de
 * invitación). `RequireAuth` lo guarda en el estado de la navegación hacia
 * /acceso, y Acceso se lo pide a Google como página de vuelta.
 */

/** Parámetros que añade Convex Auth a la URL de vuelta de Google. */
const OAUTH_PARAMS = ['convexAuthCode', 'convexAuthError'];

export function returnState(location: { pathname: string; search: string }) {
  const params = new URLSearchParams(location.search);
  // Solo se reescribe la consulta si traía parámetros de la vuelta de Google.
  let search = location.search;
  if (OAUTH_PARAMS.some((p) => params.has(p))) {
    OAUTH_PARAMS.forEach((p) => params.delete(p));
    const rest = params.toString();
    search = rest === '' ? '' : `?${rest}`;
  }
  return { from: location.pathname + search };
}

/** Ruta interna guardada en el estado, o `null`. */
export function returnPath(state: unknown): string | null {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && from.startsWith('/') && from !== '/' ? from : null;
}
