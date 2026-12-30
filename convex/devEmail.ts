import { v } from 'convex/values';
import { internalMutation } from './_generated/server';

/**
 * "Envío" del enlace mágico, SOLO para desarrollo local: en vez de mandar un
 * correo, escribe el enlace en los logs de Convex (ver `convex/auth.ts`). No
 * hay ningún otro envío de correo: en producción se entra con Google.
 *
 * Imposible en producción: exige `MASTERMAX_DEV_EMAIL_LOG=1`, una variable que
 * solo se define en el despliegue local. Sin ella, lanza un error claro y se
 * deshace toda la transacción (no se crea ningún enlace).
 */
export const DEV_LOG_PREFIX = '[MasterMax][dev]';

export const MSG_NO_EMAIL_SENDER = 'El acceso por correo no está disponible. Entra con Google.';

/** Extrae la primera URL del cuerpo del correo (el enlace de acceso). */
export function extractLink(text: string | undefined): string {
  return text?.match(/https?:\/\/\S+/)?.[0] ?? '(sin enlace)';
}

// Los argumentos son los de `sendEmail` de Resend: Convex Auth llama a la
// función por su "handle" con ese formato.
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
