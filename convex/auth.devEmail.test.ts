/** Alternativa de desarrollo: sin AUTH_RESEND_KEY, el enlace va a los logs de Convex. */
import { sessionIdentity } from '@convex-dev/auth/test';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { api } from './_generated/api';
import { setupTest } from './test.setup';

vi.unmock('@convex-dev/auth/server');

beforeAll(() => {
  process.env.CONVEX_CLOUD_URL = 'https://test.convex.cloud';
  process.env.SITE_URL = 'http://localhost:5173';
  delete process.env.AUTH_RESEND_KEY;
  process.env.MASTERMAX_DEV_EMAIL_LOG = '1';
});

describe('enlace de acceso en los logs (solo desarrollo)', () => {
  test('escribe el enlace con prefijo y permite entrar con él', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const { t } = setupTest();
    const client = t.withRequestMetadata({ ip: '203.0.113.9' });
    const sent = await client.mutation(api.auth.sendEmailMagicLink, { email: 'dev@example.com' });
    if (!sent.success) throw new Error('envío');

    const lines = log.mock.calls.map((c) => String(c[0]));
    log.mockRestore();
    const line = lines.find((l) =>
      l.startsWith('[MasterMax][dev] Enlace de acceso para dev@example.com: '),
    );
    expect(line).toBeDefined();
    const url = new URL(line!.split(': ').slice(1).join(': ').trim());
    expect(url.origin + url.pathname).toBe('http://localhost:5173/acceso/enlace');

    const result = await client.mutation(api.auth.signInWithEmailMagicLink, {
      emailCode: url.searchParams.get('code')!,
      browserSecret: sent.browserSecret,
    });
    if (result.status !== 'complete') throw new Error('entrada');
    const me = await t.withIdentity(sessionIdentity(result.tokens)).query(api.profiles.me, {});
    expect(me?.displayName).toBe('dev');
  });

  test('sin MASTERMAX_DEV_EMAIL_LOG=1 no escribe el enlace y falla con un error claro', async () => {
    process.env.MASTERMAX_DEV_EMAIL_LOG = '0';
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const { t } = setupTest();
      await expect(
        t
          .withRequestMetadata({ ip: '203.0.113.10' })
          .mutation(api.auth.sendEmailMagicLink, { email: 'prod@example.com' }),
      ).rejects.toThrow(/AUTH_RESEND_KEY/);
      expect(log.mock.calls.flat().join('\n')).not.toContain('Enlace de acceso');
    } finally {
      log.mockRestore();
      process.env.MASTERMAX_DEV_EMAIL_LOG = '1';
    }
  });
});
