/**
 * Prueba de humo del camino REAL de sesión contra el despliegue local (T03).
 *
 * Requisitos: `npx convex dev` en marcha (con MASTERMAX_DEV_EMAIL_LOG=1 en el
 * despliegue local) y `.env.local` con VITE_CONVEX_URL.
 *
 *   node scripts/smoke-auth.mjs
 *
 * Pasos: pide un enlace mágico por el cliente HTTP real, lo lee de los logs de
 * Convex (`npx convex logs`), lo "abre" (canjea el código con el secreto del
 * navegador), comprueba que `requireUser` resuelve al usuario por la sesión
 * verdadera, cierra sesión y borra la cuenta. Sale con código 1 si algo falla.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { ConvexHttpClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const url = env.VITE_CONVEX_URL;
if (!url) throw new Error('Falta VITE_CONVEX_URL en .env.local (ejecuta `npx convex dev`).');

const ref = (kind, name) => makeFunctionReference(name);
const email = `smoke-${Date.now()}@example.com`;
const log = (msg) => console.log(`[smoke] ${msg}`);
let failures = 0;
function check(name, ok, detail = '') {
  log(`${ok ? 'OK  ' : 'FALLA'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures += 1;
}

/** `convex logs` envuelve el texto entre comillas simples: se quitan. */
const cleanUrl = (text) => text.trim().replace(/^'+|'+$/g, '');

/** Lee el enlace del correo en los logs de Convex (espera hasta 20 s). */
async function linkFromLogs() {
  const deadline = Date.now() + 20_000;
  const marker = `[MasterMax][dev] Enlace de acceso para ${email}: `;
  while (Date.now() < deadline) {
    const out = await new Promise((resolve) => {
      const child = spawn('npx', ['convex', 'logs', '--history', '50'], { env: process.env });
      let text = '';
      child.stdout.on('data', (d) => (text += d));
      setTimeout(() => {
        child.kill();
        resolve(text);
      }, 4000);
    });
    const line = out.split('\n').find((l) => l.includes(marker));
    if (line) return cleanUrl(line.slice(line.indexOf(marker) + marker.length));
  }
  throw new Error('No apareció el enlace en los logs de Convex.');
}

const anon = new ConvexHttpClient(url);
const sent = await anon.mutation(ref('mutation', 'auth:sendEmailMagicLink'), { email });
check('sendEmailMagicLink', sent.success === true, String(sent.success));

const link = new URL(await linkFromLogs());
check(
  'el enlace apunta a /acceso/enlace',
  link.pathname === '/acceso/enlace',
  link.origin + link.pathname,
);
const emailCode = link.searchParams.get('code');

const signedIn = await anon.mutation(ref('mutation', 'auth:signInWithEmailMagicLink'), {
  emailCode,
  browserSecret: sent.browserSecret,
});
check('signInWithEmailMagicLink', signedIn.status === 'complete', signedIn.status);
const { accessToken, refreshToken, userId } = signedIn.tokens;

const user = new ConvexHttpClient(url);
user.setAuth(accessToken);
const me = await user.query(ref('query', 'profiles:me'), {});
check(
  'profiles:me resuelve al usuario por la sesión real',
  me?.userId === userId,
  `userId=${me?.userId}`,
);
check(
  'perfil por defecto = parte local del correo',
  me?.displayName === email.split('@')[0],
  me?.displayName,
);
check('correo guardado', me?.email === email);

const campaignId = await user.mutation(ref('mutation', 'campaigns:create'), {
  name: 'Mesa de humo',
});
const mine = await user.query(ref('query', 'campaigns:listMine'), {});
check('requireUser en una mutation', mine.length === 1 && mine[0]._id === campaignId);

await user.mutation(ref('mutation', 'profiles:setDisplayName'), { displayName: '  Humo  ' });
check(
  'setDisplayName recorta',
  (await user.query(ref('query', 'profiles:me'), {})).displayName === 'Humo',
);

const anonMe = await anon.query(ref('query', 'profiles:me'), {});
check('sin token no hay usuario', anonMe === null);

await anon.mutation(ref('mutation', 'auth:signOut'), { refreshToken });
const afterSignOut = await user.query(ref('query', 'profiles:me'), {});
check('tras cerrar sesión el mismo token ya no resuelve usuario', afterSignOut === null);

// Nueva sesión para probar el borrado de cuenta.
const sent2 = await anon.mutation(ref('mutation', 'auth:sendEmailMagicLink'), { email });
const mark = email;
const deadline = Date.now() + 20_000;
let link2;
while (!link2 && Date.now() < deadline) {
  link2 = await new Promise((resolve) => {
    const child = spawn('npx', ['convex', 'logs', '--history', '50'], { env: process.env });
    let text = '';
    child.stdout.on('data', (d) => (text += d));
    setTimeout(() => {
      child.kill();
      const lines = text.split('\n').filter((l) => l.includes(`Enlace de acceso para ${mark}: `));
      const last = lines.at(-1);
      resolve(last ? cleanUrl(last.slice(last.lastIndexOf(': ') + 2)) : undefined);
    }, 4000);
  });
}
const signedIn2 = await anon.mutation(ref('mutation', 'auth:signInWithEmailMagicLink'), {
  emailCode: new URL(link2).searchParams.get('code'),
  browserSecret: sent2.browserSecret,
});
check('segundo acceso con el mismo correo = mismo usuario', signedIn2.tokens?.userId === userId);
const user2 = new ConvexHttpClient(url);
user2.setAuth(signedIn2.tokens.accessToken);
const del = await user2.mutation(ref('mutation', 'account:deleteMyAccount'), {
  confirmation: 'BORRAR',
});
check('deleteMyAccount', del.done === true);
check(
  'tras borrar, la sesión ya no resuelve usuario',
  (await user2.query(ref('query', 'profiles:me'), {})) === null,
);

log(failures === 0 ? 'Todo correcto.' : `${failures} comprobación(es) fallaron.`);
process.exit(failures === 0 ? 0 : 1);
