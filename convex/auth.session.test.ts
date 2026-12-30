/**
 * Camino REAL de sesión (plan T03): enlace mágico -> sesión del componente
 * `auth` -> `requireUser` resuelve al usuario -> cierre de sesión. Aquí NO se
 * usa el mock de `getAuthUserId` de `test.mock.ts`.
 */
import { sessionIdentity } from '@convex-dev/auth/test';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { api } from './_generated/api';
import { captureDevLinks } from './test.devEmail';
import { setupTest } from './test.setup';

vi.unmock('@convex-dev/auth/server');

beforeAll(() => {
  // `convex/auth.ts` lee estas variables al cargarse (al primer uso).
  process.env.CONVEX_CLOUD_URL = 'https://test.convex.cloud';
  process.env.SITE_URL = 'https://mastermax.test';
  process.env.MASTERMAX_DEV_EMAIL_LOG = '1';
});

const IP = { ip: '203.0.113.7' };

async function signIn(t: ReturnType<typeof setupTest>['t'], email: string) {
  const client = t.withRequestMetadata(IP);
  const { result: sent, links } = await captureDevLinks(() =>
    client.mutation(api.auth.sendEmailMagicLink, { email }),
  );
  if (!sent.success) throw new Error(`no se pudo enviar: ${sent.userError.error}`);
  expect(links).toHaveLength(1);
  expect(links[0]!.to).toBe(email);
  const link = links[0]!.link;
  const url = new URL(link);
  expect(url.origin + url.pathname).toBe('https://mastermax.test/acceso/enlace');
  const emailCode = url.searchParams.get('code')!;
  const result = await client.mutation(api.auth.signInWithEmailMagicLink, {
    emailCode,
    browserSecret: sent.browserSecret,
  });
  if (result.status !== 'complete') throw new Error(`no se pudo entrar: ${result.userError.error}`);
  return { tokens: result.tokens, as: t.withIdentity(sessionIdentity(result.tokens)), emailCode };
}

describe('sesión real con enlace mágico', () => {
  test('entrar, resolver al usuario con requireUser, cambiar el nombre y cerrar sesión', async () => {
    const { t } = setupTest();
    const session = await signIn(t, 'Lia.Mora@example.com');

    // Perfil creado en el primer acceso, nombre = parte local del correo.
    const me = await session.as.query(api.profiles.me, {});
    expect(me?.displayName).toBe('Lia.Mora');
    expect(me?.email).toBe('Lia.Mora@example.com');
    expect(me?.userId).toBe(session.tokens.userId);

    // `requireUser` (mutations con permisos) resuelve por la sesión verdadera.
    const campaignId = await session.as.mutation(api.campaigns.create, { name: 'Mesa real' });
    const mine = await session.as.query(api.campaigns.listMine, {});
    expect(mine).toEqual([
      { _id: campaignId, name: 'Mesa real', role: 'master', imageUrl: null, hasOpenSession: false },
    ]);
    await session.as.mutation(api.profiles.setDisplayName, { displayName: 'Lía' });
    expect((await session.as.query(api.profiles.me, {}))?.displayName).toBe('Lía');

    // Sin identidad no hay usuario.
    expect(await t.query(api.profiles.me, {})).toBeNull();
    await expect(t.mutation(api.campaigns.create, { name: 'x' })).rejects.toThrow(/iniciar sesión/);

    // Cerrar sesión: la sesión desaparece y requireUser vuelve a fallar con el mismo token.
    await t.mutation(api.auth.signOut, { refreshToken: session.tokens.refreshToken });
    expect(await session.as.query(api.profiles.me, {})).toBeNull();
    await expect(session.as.mutation(api.campaigns.create, { name: 'y' })).rejects.toThrow(
      /iniciar sesión/,
    );
  });

  test('un segundo acceso con el mismo correo entra al mismo usuario y no duplica el perfil', async () => {
    const { t } = setupTest();
    const first = await signIn(t, 'repite@example.com');
    const second = await signIn(t, 'repite@example.com');
    expect(second.tokens.userId).toBe(first.tokens.userId);
    expect(await t.run((ctx) => ctx.db.query('profiles').collect())).toHaveLength(1);
    expect(await t.run((ctx) => ctx.db.query('users').collect())).toHaveLength(1);
  });

  test('un enlace solo sirve una vez', async () => {
    const { t } = setupTest();
    const client = t.withRequestMetadata(IP);
    const { result: sent, links } = await captureDevLinks(() =>
      client.mutation(api.auth.sendEmailMagicLink, { email: 'una@example.com' }),
    );
    if (!sent.success) throw new Error('envío');
    const emailCode = new URL(links[0]!.link).searchParams.get('code')!;
    const args = { emailCode, browserSecret: sent.browserSecret };
    expect((await client.mutation(api.auth.signInWithEmailMagicLink, args)).status).toBe(
      'complete',
    );
    expect((await client.mutation(api.auth.signInWithEmailMagicLink, args)).status).toBe('error');
  });

  test('un correo mal formado se rechaza sin enviar nada', async () => {
    const { t } = setupTest();
    const { result: sent, links } = await captureDevLinks(() =>
      t.withRequestMetadata(IP).mutation(api.auth.sendEmailMagicLink, { email: 'no-es-un-correo' }),
    );
    expect(sent).toEqual({ success: false, userError: { error: 'INVALID_EMAIL' } });
    expect(links).toHaveLength(0);
  });

  test('con sesión real, borrar la cuenta cierra la sesión y borra al usuario', async () => {
    const { t } = setupTest();
    const session = await signIn(t, 'adios@example.com');
    await session.as.mutation(api.campaigns.create, { name: 'Efímera' });
    await session.as.mutation(api.account.deleteMyAccount, { confirmation: 'BORRAR' });

    expect(await session.as.query(api.profiles.me, {})).toBeNull();
    expect(await t.run((ctx) => ctx.db.query('users').collect())).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query('campaigns').collect())).toHaveLength(0);

    // El mismo correo vuelve a registrarse como un usuario nuevo.
    const again = await signIn(t, 'adios@example.com');
    expect(again.tokens.userId).not.toBe(session.tokens.userId);
  });

  test('providers: el enlace mágico solo con la variable de desarrollo; Google solo con las dos suyas', async () => {
    const { t } = setupTest();
    delete process.env.AUTH_GOOGLE_ID;
    delete process.env.AUTH_GOOGLE_SECRET;
    expect(await t.query(api.auth.providers, {})).toEqual({ magicLink: true, google: false });
    process.env.AUTH_GOOGLE_ID = '';
    process.env.AUTH_GOOGLE_SECRET = '';
    expect((await t.query(api.auth.providers, {})).google).toBe(false);
    process.env.AUTH_GOOGLE_ID = 'id-de-prueba';
    expect((await t.query(api.auth.providers, {})).google).toBe(false);
    process.env.AUTH_GOOGLE_SECRET = 'secreto-de-prueba';
    const result = await t.query(api.auth.providers, {});
    expect(result).toEqual({ magicLink: true, google: true });
    expect(JSON.stringify(result)).not.toContain('prueba');
    delete process.env.AUTH_GOOGLE_ID;
    delete process.env.AUTH_GOOGLE_SECRET;

    for (const value of ['0', 'true', '']) {
      process.env.MASTERMAX_DEV_EMAIL_LOG = value;
      expect((await t.query(api.auth.providers, {})).magicLink).toBe(false);
    }
    delete process.env.MASTERMAX_DEV_EMAIL_LOG;
    expect((await t.query(api.auth.providers, {})).magicLink).toBe(false);
    process.env.MASTERMAX_DEV_EMAIL_LOG = '1';
  });
});
