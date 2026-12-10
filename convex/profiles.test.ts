import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { defaultDisplayName, ensureProfile } from './lib/profiles';
import { setupTest } from './test.setup';

describe('perfil', () => {
  test('el nombre por defecto es la parte local del correo', () => {
    expect(defaultDisplayName('ana.garcia@example.com')).toBe('ana.garcia');
    expect(defaultDisplayName(undefined, 'Ana Google')).toBe('Ana Google');
    expect(defaultDisplayName(undefined)).toBe('Jugador');
    expect(defaultDisplayName(`${'x'.repeat(60)}@example.com`)).toHaveLength(40);
  });

  test('ensureProfile crea el perfil una sola vez y completa el correo', async () => {
    const { t, makeUser } = setupTest();
    const { userId, as } = await makeUser('Ignorado');
    await t.run(async (ctx) => {
      await ensureProfile(ctx, userId, 'beto@example.com');
      await ensureProfile(ctx, userId, 'otro@example.com');
    });
    const me = await as.query(api.profiles.me, {});
    expect(me).toEqual({ userId, displayName: 'beto', email: 'beto@example.com' });
    const rows = await t.run((ctx) => ctx.db.query('profiles').collect());
    expect(rows).toHaveLength(1);
  });

  test('sin sesión, me es null', async () => {
    const { t } = setupTest();
    expect(await t.query(api.profiles.me, {})).toBeNull();
  });

  test('cambiar el nombre: se recorta y se valida entre 1 y 40 caracteres', async () => {
    const { t, makeUser } = setupTest();
    const { userId, as } = await makeUser('x');
    await t.run((ctx) => ensureProfile(ctx, userId, 'ana@example.com'));

    expect(
      await as.mutation(api.profiles.setDisplayName, { displayName: '  Ana la Bardo  ' }),
    ).toBe('Ana la Bardo');
    expect((await as.query(api.profiles.me, {}))?.displayName).toBe('Ana la Bardo');

    await expect(as.mutation(api.profiles.setDisplayName, { displayName: '   ' })).rejects.toThrow(
      /entre 1 y 40/,
    );
    await expect(
      as.mutation(api.profiles.setDisplayName, { displayName: 'x'.repeat(41) }),
    ).rejects.toThrow(/entre 1 y 40/);
    await as.mutation(api.profiles.setDisplayName, { displayName: 'y'.repeat(40) });
    expect((await as.query(api.profiles.me, {}))?.displayName).toHaveLength(40);
    // Nada inválido llegó a guardarse.
    const rows = await t.run((ctx) => ctx.db.query('profiles').collect());
    expect(rows).toHaveLength(1);
  });

  test('sin sesión no se puede renombrar, y cada usuario solo cambia el suyo', async () => {
    const { t, makeUser } = setupTest();
    const a = await makeUser('A');
    const b = await makeUser('B');
    await t.run(async (ctx) => {
      await ensureProfile(ctx, a.userId, 'a@example.com');
      await ensureProfile(ctx, b.userId, 'b@example.com');
    });
    await expect(t.mutation(api.profiles.setDisplayName, { displayName: 'X' })).rejects.toThrow(
      /iniciar sesión/,
    );
    await a.as.mutation(api.profiles.setDisplayName, { displayName: 'Nuevo A' });
    expect((await b.as.query(api.profiles.me, {}))?.displayName).toBe('b');
  });
});
