import { getFunctionName } from 'convex/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from './_generated/api';
import * as devSeed from './devSeed';
import { setupTest } from './test.setup';

describe('devSeed (solo para medir latencia)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('es una función interna: no está en la API pública', () => {
    const fn = devSeed.createUsers as unknown as { isInternal?: boolean; isPublic?: boolean };
    expect(fn.isInternal).toBe(true);
    expect(fn.isPublic).toBeUndefined();
    expect(getFunctionName(internal.devSeed.createUsers)).toBe('devSeed:createUsers');
    // @ts-expect-error `devSeed` no existe en `api` (solo en `internal`).
    void api.devSeed;
    // Ningún módulo público (api) debe exportar una función con ese nombre.
    const publicExports = Object.entries(devSeed).filter(
      ([, v]) => (v as { isPublic?: boolean }).isPublic === true,
    );
    expect(publicExports).toEqual([]);
  });

  it('sin MASTERMAX_DEV_SEED=1 se niega a crear usuarios', async () => {
    const { t } = setupTest();
    await expect(t.mutation(internal.devSeed.createUsers, { names: ['A'] })).rejects.toThrow(
      /MASTERMAX_DEV_SEED/,
    );
    expect(await t.run((ctx) => ctx.db.query('users').collect())).toHaveLength(0);
  });
});
