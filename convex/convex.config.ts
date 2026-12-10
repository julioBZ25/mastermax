import auth from '@convex-dev/auth/convex.config.js';
import authEmail from '@convex-dev/auth/components/email/convex.config.js';
import authGoogle from '@convex-dev/auth/components/google/convex.config.js';
import resend from '@convex-dev/resend/convex.config.js';
import { defineApp } from 'convex/server';
import { v } from 'convex/values';

/**
 * Variables de entorno del despliegue que se pasan a componentes. Google es
 * opcional (§10.2): sin ellas el botón de Google no aparece.
 */
const app = defineApp({
  env: {
    AUTH_GOOGLE_ID: v.string(),
    AUTH_GOOGLE_SECRET: v.string(),
  },
});
app.use(auth);
app.use(authEmail);
app.use(resend);
app.use(authGoogle, {
  httpPrefix: '/oauth/google',
  env: {
    CLIENT_ID: app.env.AUTH_GOOGLE_ID,
    CLIENT_SECRET: app.env.AUTH_GOOGLE_SECRET,
  },
});

export default app;
