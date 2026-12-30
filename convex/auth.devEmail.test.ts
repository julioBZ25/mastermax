/** El enlace mágico es solo de desarrollo: va a los logs, o no existe. */
import { sessionIdentity } from '@convex-dev/auth/test';
import type { AnyDataModel, GenericQueryCtx } from 'convex/server';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { api } from './_generated/api';
import { MSG_NO_EMAIL_SENDER } from './devEmail';
import { captureDevLinks } from './test.devEmail';
import { setupTest } from './test.setup';

vi.unmock('@convex-dev/auth/server');

beforeAll(() => {
  process.env.CONVEX_CLOUD_URL = 'https://test.convex.cloud';
  process.env.SITE_URL = 'http://localhost:5173';
  process.env.MASTERMAX_DEV_EMAIL_LOG = '1';
});

/** Enlaces pendientes guardados en el componente de correo. */
function pendingChallenges(t: ReturnType<typeof setupTest>['t']) {
  // `runInComponent` existe en convex-test pero no está en sus tipos.
  const testApi = t as unknown as {
    runInComponent<R>(
      path: string,
      handler: (ctx: GenericQueryCtx<AnyDataModel>) => Promise<R>,
    ): Promise<R>;
  };
  return testApi.runInComponent('authEmail', (ctx) => ctx.db.query('challenges').collect());
}

describe('enlace de acceso en los logs (solo desarrollo)', () => {
  test('escribe el enlace con prefijo y permite entrar con él', async () => {
    const { t } = setupTest();
    const client = t.withRequestMetadata({ ip: '203.0.113.9' });
    const { result: sent, links } = await captureDevLinks(() =>
      client.mutation(api.auth.sendEmailMagicLink, { email: 'dev@example.com' }),
    );
    if (!sent.success) throw new Error('envío');
    expect(links.map((l) => l.to)).toEqual(['dev@example.com']);
    expect(await pendingChallenges(t)).toHaveLength(1);
    const url = new URL(links[0]!.link);
    expect(url.origin + url.pathname).toBe('http://localhost:5173/acceso/enlace');

    const result = await client.mutation(api.auth.signInWithEmailMagicLink, {
      emailCode: url.searchParams.get('code')!,
      browserSecret: sent.browserSecret,
    });
    if (result.status !== 'complete') throw new Error('entrada');
    const me = await t.withIdentity(sessionIdentity(result.tokens)).query(api.profiles.me, {});
    expect(me?.displayName).toBe('dev');
  });

  test('sin la variable, no se ofrece y pedir un enlace falla sin enviar ni crear nada', async () => {
    delete process.env.MASTERMAX_DEV_EMAIL_LOG;
    try {
      const { t } = setupTest();
      expect((await t.query(api.auth.providers, {})).magicLink).toBe(false);
      const { links } = await captureDevLinks(() =>
        expect(
          t
            .withRequestMetadata({ ip: '203.0.113.10' })
            .mutation(api.auth.sendEmailMagicLink, { email: 'prod@example.com' }),
        ).rejects.toThrow(MSG_NO_EMAIL_SENDER),
      );
      expect(links).toHaveLength(0);
      expect(await pendingChallenges(t)).toHaveLength(0);
      expect(await t.run((ctx) => ctx.db.query('users').collect())).toHaveLength(0);
      expect(await t.run((ctx) => ctx.db.query('profiles').collect())).toHaveLength(0);
    } finally {
      process.env.MASTERMAX_DEV_EMAIL_LOG = '1';
    }
  });
});
