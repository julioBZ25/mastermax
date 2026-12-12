import { v } from 'convex/values';
import { components } from './_generated/api';
import { internalMutation } from './_generated/server';

/**
 * Preparación de datos SOLO para medir la latencia (`npm run latency`, T09).
 *
 * - Solo `internalMutation`: nunca entra en `api`, ningún cliente puede llamarla;
 *   únicamente se ejecuta con la clave de administrador del despliegue
 *   (`npx convex run devSeed:createUsers`).
 * - Además exige `MASTERMAX_DEV_SEED=1` en el despliegue, que el script fija solo
 *   en el despliegue local y retira al terminar. En producción nunca se define.
 *
 * Crea usuarios con una sesión real del componente de acceso, para que
 * `getAuthUserId` los reconozca con `setAdminAuth(claveAdmin, { subject: sessionId })`.
 * El resto del escenario (campaña, sesión, personaje, encuentro) lo monta el
 * script con las mutations públicas, actuando como esos usuarios.
 */
export const createUsers = internalMutation({
  args: { names: v.array(v.string()) },
  handler: async (ctx, { names }) => {
    if (process.env.MASTERMAX_DEV_SEED !== '1') {
      throw new Error('devSeed está desactivado en este despliegue (falta MASTERMAX_DEV_SEED=1).');
    }
    const day = 24 * 60 * 60;
    const users: { name: string; userId: string; sessionId: string }[] = [];
    for (const name of names) {
      const userId = await ctx.db.insert('users', { name });
      await ctx.runMutation(components.auth.public._internal_dangerous_signIn, {
        claims: { method: 'devSeed', profile: {} },
        componentPath: 'auth',
        userId,
        accessTokenTtlSeconds: 60,
        refreshInactivityTimeoutSeconds: day,
        sessionMaxLifetimeSeconds: day,
      });
      const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
      const sessionId = sessions[0]?.sessionId;
      if (sessionId === undefined) throw new Error('No se pudo crear la sesión de prueba.');
      users.push({ name, userId, sessionId });
    }
    return users;
  },
});
