import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { fail } from './access';

export const DISPLAY_NAME_MAX = 40;
export const MSG_DISPLAY_NAME = `El nombre visible debe tener entre 1 y ${DISPLAY_NAME_MAX} caracteres.`;

/** Recorta el nombre y comprueba 1–40 caracteres (§4.1). Lanza un `ConvexError` en español. */
export function parseDisplayName(raw: string): string {
  const name = raw.trim();
  if (name.length < 1 || name.length > DISPLAY_NAME_MAX) return fail(MSG_DISPLAY_NAME);
  return name;
}

/** Nombre por defecto: la parte local del correo (antes de la @), o el nombre del proveedor. */
export function defaultDisplayName(email: string | null | undefined, name?: string | null): string {
  const local = email?.split('@')[0]?.trim() ?? '';
  const candidate = local !== '' ? local : (name?.trim() ?? '');
  const cut = candidate.slice(0, DISPLAY_NAME_MAX).trim();
  return cut !== '' ? cut : 'Jugador';
}

/**
 * Crea el perfil del usuario si aún no existe y completa su correo. Es
 * idempotente: se llama en cada inicio de sesión (`onSignIn`).
 */
export async function ensureProfile(
  ctx: MutationCtx,
  userId: Id<'users'>,
  email: string | null | undefined,
  name?: string | null,
): Promise<void> {
  const user = await ctx.db.get('users', userId);
  if (user === null) return;
  const resolvedEmail = email ?? user.email;
  if (resolvedEmail !== undefined && user.email === undefined) {
    await ctx.db.patch('users', userId, { email: resolvedEmail });
  }
  const existing = await ctx.db
    .query('profiles')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .unique();
  if (existing === null) {
    await ctx.db.insert('profiles', {
      userId,
      displayName: defaultDisplayName(resolvedEmail, name ?? user.name),
    });
  }
}
