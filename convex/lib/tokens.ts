import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { fail } from './access';
import { MAX_TOKEN_BYTES } from './limits';

/**
 * Comprueba el archivo subido con sus metadatos de almacenamiento (§15: 5 MB
 * como máximo, y debe ser una imagen). Si no cumple, lanza: la mutation que
 * lo adjunta no cambia nada.
 */
export async function assertValidUploadedToken(
  ctx: MutationCtx,
  storageId: Id<'_storage'>,
  what = 'token',
) {
  const meta = await ctx.db.system.get('_storage', storageId);
  if (meta === null) return fail(`El archivo del ${what} no existe.`);
  if (meta.size > MAX_TOKEN_BYTES) return fail(`El ${what} pesa más de 5 MB.`);
  if (!meta.contentType?.startsWith('image/')) return fail(`El ${what} debe ser una imagen.`);
}

/** Token tal como lo recibe el cliente: el archivo subido se entrega como URL. */
export type TokenView =
  { kind: 'pool'; key: string; color: string } | { kind: 'upload'; url: string };

/**
 * Convierte el token guardado en lo que ve el cliente. Solo se llama desde
 * queries que ya comprobaron el permiso (la URL del archivo es el secreto, §12).
 */
export async function resolveToken(
  ctx: QueryCtx | MutationCtx,
  token: Doc<'characters'>['token'],
): Promise<TokenView | null> {
  if (token === undefined) return null;
  if (token.kind === 'pool') return { kind: 'pool', key: token.key, color: token.color };
  const url = await ctx.storage.getUrl(token.storageId);
  return url === null ? null : { kind: 'upload', url };
}
