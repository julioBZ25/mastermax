import { v } from 'convex/values';
import { internalMutation } from './_generated/server';

/**
 * Sustituto de `@convex-dev/resend` SOLO para desarrollo local: en vez de
 * enviar el correo, escribe el enlace en los logs de Convex. Se usa cuando
 * `AUTH_RESEND_KEY` no está definida (ver `convex/auth.ts`).
 *
 * Imposible en producción: exige `MASTERMAX_DEV_EMAIL_LOG=1`, una variable que
 * solo se define en el despliegue local. Sin ella, lanza un error claro.
 */
export const DEV_LOG_PREFIX = '[MasterMax][dev]';

export const MSG_NO_EMAIL_SENDER =
  'No se puede enviar el correo: falta configurar AUTH_RESEND_KEY en este despliegue. ' +
  'En desarrollo local, define MASTERMAX_DEV_EMAIL_LOG=1 para ver el enlace en los logs.';

/** Extrae la primera URL del cuerpo del correo (el enlace de acceso). */
export function extractLink(text: string | undefined): string {
  return text?.match(/https?:\/\/\S+/)?.[0] ?? '(sin enlace)';
}

// Mismos argumentos que `sendEmail` de @convex-dev/resend: Convex Auth llama a
// la función por su "handle" con ese formato.
export const logSignInLink = internalMutation({
  args: {
    options: v.object({
      apiKey: v.string(),
      testMode: v.boolean(),
      initialBackoffMs: v.number(),
      retryAttempts: v.number(),
    }),
    from: v.string(),
    to: v.array(v.string()),
    subject: v.optional(v.string()),
    html: v.optional(v.string()),
    text: v.optional(v.string()),
  },
  returns: v.string(),
  handler: async (_ctx, args) => {
    if (process.env.MASTERMAX_DEV_EMAIL_LOG !== '1') {
      throw new Error(MSG_NO_EMAIL_SENDER);
    }
    console.log(
      `${DEV_LOG_PREFIX} Enlace de acceso para ${args.to.join(', ')}: ${extractLink(args.text)}`,
    );
    return 'dev-log';
  },
});
