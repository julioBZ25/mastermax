import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { fail } from './access';
import { MAX_TOKEN_BYTES } from './limits';

/**
 * Comprueba el archivo subido con sus metadatos de almacenamiento (§15: 5 MB
 * como máximo, y debe ser una imagen). Si no cumple, lanza: la mutation que
 * lo adjunta no cambia nada.
 */
export async function assertValidUploadedToken(ctx: MutationCtx, storageId: Id<'_storage'>) {
  const meta = await ctx.db.system.get('_storage', storageId);
  if (meta === null) return fail('El archivo del token no existe.');
  if (meta.size > MAX_TOKEN_BYTES) return fail('El token pesa más de 5 MB.');
  if (!meta.contentType?.startsWith('image/')) return fail('El token debe ser una imagen.');
}
