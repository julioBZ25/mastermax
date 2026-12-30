import { describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { diceRange, rollDice } from './rules/dice';
import { letterSuffix, nextInstanceNames, parseLetterSuffix } from './rules/encounterNames';
import { seedSrdMonsters, setupTest, srdMonsterId } from './test.setup';

async function world() {
  const w = setupTest();
  await seedSrdMonsters(w.t);
  const master = await w.makeUser('Master');
  const player = await w.makeUser('Ana');
  const outsider = await w.makeUser('Intruso');
  const campaignId = await master.as.mutation(api.campaigns.create, { name: 'La Mina Perdida' });
  await master.as.mutation(api.campaigns.addPlayer, { campaignId, userId: player.userId });
  const encounterId = await master.as.mutation(api.encounters.create, {
    campaignId,
    name: 'Emboscada en la mina',
  });
  const goblinSrd = await srdMonsterId(w.t, 'goblin-warrior');
  const ogreSrd = await srdMonsterId(w.t, 'ogre');
  return { ...w, master, player, outsider, campaignId, encounterId, goblinSrd, ogreSrd };
}
type World = Awaited<ReturnType<typeof world>>;

const view = (w: World, encounterId: Id<'encounters'> = w.encounterId) =>
  w.master.as.query(api.encounters.get, { encounterId });
const names = async (w: World) => (await view(w))?.combatants.map((c) => c.name) ?? [];

describe('letras de las instancias', () => {
  test('A…Z, AA, AB… y su inverso', () => {
    expect([0, 1, 2, 25, 26, 27, 51, 52, 701, 702].map(letterSuffix)).toEqual([
      'A',
      'B',
      'C',
      'Z',
      'AA',
      'AB',
      'AZ',
      'BA',
      'ZZ',
      'AAA',
    ]);
    for (const i of [0, 5, 25, 26, 100, 701, 702, 5000]) {
      expect(parseLetterSuffix(letterSuffix(i))).toBe(i);
    }
    expect(parseLetterSuffix('a1')).toBeNull();
    expect(parseLetterSuffix('')).toBeNull();
  });

  test('continúa tras la última letra usada y no repite nombres', () => {
    expect(nextInstanceNames('Goblin', [], 3)).toEqual(['Goblin A', 'Goblin B', 'Goblin C']);
    expect(nextInstanceNames('Goblin', ['Goblin A', 'Goblin B'], 2)).toEqual([
      'Goblin C',
      'Goblin D',
    ]);
    expect(nextInstanceNames('Goblin', ['Goblin A', 'Goblin C', 'Jefe'], 1)).toEqual(['Goblin D']);
    expect(nextInstanceNames('Goblin', ['Goblin Z'], 2)).toEqual(['Goblin AA', 'Goblin AB']);
    // Un nombre renombrado no cuenta; otro monstruo con nombre parecido tampoco.
    expect(nextInstanceNames('Ogro', ['Ogro mago A'], 1)).toEqual(['Ogro A']);
  });
});

describe('dados', () => {
  test('rango y tirada de la fórmula', () => {
    expect(diceRange('3d6')).toEqual({ min: 3, max: 18 });
    expect(diceRange('8d10+24')).toEqual({ min: 32, max: 104 });
    expect(diceRange('2d8 - 1')).toEqual({ min: 1, max: 15 });
    expect(diceRange('xx')).toBeNull();
    expect(rollDice('2d6+3', () => 0)).toBe(5);
    expect(rollDice('2d6+3', (max) => max - 1)).toBe(15);
    expect(rollDice('nada')).toBeNull();
  });
});

describe('encuentros preparados (T07)', () => {
  test('crear, renombrar, duplicar y borrar; el nombre se valida', async () => {
    const w = await world();
    const { master, campaignId, encounterId } = w;
    await expect(
      master.as.mutation(api.encounters.create, { campaignId, name: ' ' }),
    ).rejects.toThrow(/nombre/);
    await expect(
      master.as.mutation(api.encounters.create, { campaignId, name: 'x'.repeat(61) }),
    ).rejects.toThrow(/60/);
    await master.as.mutation(api.encounters.rename, { encounterId, name: 'Emboscada' });
    expect((await view(w))?.encounter.name).toBe('Emboscada');
    await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: w.goblinSrd,
      quantity: 2,
    });
    const copyId = await master.as.mutation(api.encounters.duplicate, { encounterId });
    const copy = await view(w, copyId);
    expect(copy?.encounter).toMatchObject({ name: 'Emboscada (copia)', status: 'prepared' });
    expect(copy?.combatants.map((c) => c.name)).toEqual(['Guerrero goblin A', 'Guerrero goblin B']);
    const list = await master.as.query(api.encounters.listForCampaign, { campaignId });
    expect(list.map((e) => [e.name, e.status, e.monsterCount, e.hiddenCount])).toEqual([
      ['Emboscada', 'prepared', 2, 0],
      ['Emboscada (copia)', 'prepared', 2, 0],
    ]);
    await master.as.mutation(api.encounters.remove, { encounterId: copyId });
    expect(await view(w, copyId)).toBeNull();
    expect((await master.as.query(api.encounters.listForCampaign, { campaignId })).length).toBe(1);
    // El original sigue intacto.
    expect(await names(w)).toHaveLength(2);
  });

  test('4 guerreros goblin -> A–D; 2 más -> E y F; las copias del SRD se importan solas', async () => {
    const w = await world();
    const { master, encounterId } = w;
    expect((await master.as.query(api.bestiary.list, {})).total).toBe(0);
    const first = await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: w.goblinSrd,
      quantity: 4,
    });
    expect(first.imported).toBe(true);
    expect(first.names).toEqual([
      'Guerrero goblin A',
      'Guerrero goblin B',
      'Guerrero goblin C',
      'Guerrero goblin D',
    ]);
    // Se importó una sola copia al bestiario, con basedOnSrdKey.
    const bestiary = await master.as.query(api.bestiary.list, {});
    expect(bestiary.items.map((m) => [m.name, m.basedOnSrd])).toEqual([['Guerrero goblin', true]]);

    // Elegir el mismo del SRD otra vez reutiliza la copia (no importa de nuevo).
    const second = await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: w.goblinSrd,
      quantity: 2,
    });
    expect(second.imported).toBe(false);
    expect(second.names).toEqual(['Guerrero goblin E', 'Guerrero goblin F']);
    // Y elegir la copia propia da el mismo resultado.
    const third = await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: first.monsterId,
      quantity: 1,
    });
    expect(third.names).toEqual(['Guerrero goblin G']);
    expect((await master.as.query(api.bestiary.list, {})).total).toBe(1);
  });

  test('la instancia es una instantánea (nombre, PV, CA, token, monsterId) y se puede ocultar', async () => {
    const w = await world();
    const { master, encounterId } = w;
    const r = await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: w.ogreSrd,
      quantity: 1,
      hidden: true,
    });
    const doc = await w.t.run((ctx) => ctx.db.get('combatants', r.combatantIds[0]!));
    expect(doc).toMatchObject({
      kind: 'monster',
      name: 'Ogro A',
      hp: 68,
      hpMax: 68,
      ac: 11,
      hidden: true,
      acRevealed: false,
      monsterId: r.monsterId,
      initMod: -1,
      token: { kind: 'pool', key: 'ogre', color: 'rojo' },
    });
    // Editar el monstruo no cambia la instantánea.
    await master.as.mutation(api.monsters.update, {
      monsterId: r.monsterId,
      name: 'Ogro cambiado',
      ac: 20,
      hp: 200,
    });
    const after = await w.t.run((ctx) => ctx.db.get('combatants', r.combatantIds[0]!));
    expect(after).toMatchObject({ name: 'Ogro A', ac: 11, hpMax: 68 });
  });

  test('"Tirar PV" da valores dentro del rango de la fórmula, por instancia', async () => {
    const w = await world();
    const { master, encounterId } = w;
    const r = await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: w.ogreSrd,
      quantity: 6,
    });
    const range = diceRange('8d10+24')!;
    const seen = new Set<number>();
    for (let i = 0; i < 5; i++) {
      const rolled = await master.as.mutation(api.encounters.rollHp, {
        encounterId,
        monsterId: r.monsterId,
      });
      expect(rolled).toHaveLength(6);
      for (const { hp } of rolled) {
        expect(hp).toBeGreaterThanOrEqual(range.min);
        expect(hp).toBeLessThanOrEqual(range.max);
        seen.add(hp);
      }
    }
    expect(seen.size).toBeGreaterThan(1);
    const v = await view(w);
    expect(v?.combatants.every((c) => c.hp >= range.min && c.hp <= range.max)).toBe(true);
    // PV y máximo quedan iguales en el documento.
    const docs = await w.t.run((ctx) => ctx.db.query('combatants').collect());
    expect(docs.every((c) => c.hp === c.hpMax)).toBe(true);
    // Una sola instancia.
    const one = await master.as.mutation(api.encounters.rollHp, {
      encounterId,
      combatantId: r.combatantIds[2]!,
    });
    expect(one).toHaveLength(1);
    // Hay que dar un objetivo (y solo uno).
    await expect(master.as.mutation(api.encounters.rollHp, { encounterId })).rejects.toThrow(
      /monstruo o una instancia/,
    );
  });

  test('"Tirar PV" falla si el monstruo no tiene fórmula', async () => {
    const w = await world();
    const id = await w.master.as.mutation(api.monsters.create, {
      name: 'Sin fórmula',
      ac: 10,
      hp: 9,
    });
    await w.master.as.mutation(api.encounters.addMonsters, {
      encounterId: w.encounterId,
      monsterId: id,
      quantity: 1,
    });
    await expect(
      w.master.as.mutation(api.encounters.rollHp, { encounterId: w.encounterId, monsterId: id }),
    ).rejects.toThrow(/fórmula/);
  });

  test('editar nombre y PV de una instancia, con validación', async () => {
    const w = await world();
    const { master, encounterId } = w;
    const r = await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: w.goblinSrd,
      quantity: 1,
    });
    const combatantId = r.combatantIds[0]!;
    await master.as.mutation(api.encounters.updateCombatant, {
      combatantId,
      name: 'Snaga',
      hp: 14,
    });
    const c = (await view(w))?.combatants[0];
    expect(c).toMatchObject({ name: 'Snaga', hp: 14 });
    await expect(
      master.as.mutation(api.encounters.updateCombatant, { combatantId, hp: 0 }),
    ).rejects.toThrow(/PV/);
    await expect(
      master.as.mutation(api.encounters.updateCombatant, { combatantId, hp: 1000 }),
    ).rejects.toThrow(/PV/);
    await expect(
      master.as.mutation(api.encounters.updateCombatant, { combatantId, name: ' ' }),
    ).rejects.toThrow(/nombre/);
    await master.as.mutation(api.encounters.removeCombatant, { combatantId });
    expect(await names(w)).toEqual([]);
  });

  test('ocultar, mostrar y revelar la CA en preparación no escriben eventos', async () => {
    const w = await world();
    const { master, encounterId } = w;
    const r = await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: w.ogreSrd,
      quantity: 1,
    });
    const combatantId = r.combatantIds[0]!;
    await master.as.mutation(api.encounters.setHidden, { combatantId, hidden: true });
    expect((await view(w))?.combatants[0]?.hidden).toBe(true);
    await master.as.mutation(api.encounters.setHidden, { combatantId, hidden: false });
    expect((await view(w))?.combatants[0]?.hidden).toBe(false);
    await master.as.mutation(api.encounters.revealAc, { combatantId, revealed: true });
    expect((await view(w))?.combatants[0]?.acRevealed).toBe(true);
    const events = await w.t.run((ctx) => ctx.db.query('events').collect());
    expect(events).toEqual([]);
    const list = await master.as.query(api.encounters.listForCampaign, {
      campaignId: w.campaignId,
    });
    expect(list[0]).toMatchObject({ monsterCount: 1, hiddenCount: 0 });
    await master.as.mutation(api.encounters.setHidden, { combatantId, hidden: true });
    expect(
      (await master.as.query(api.encounters.listForCampaign, { campaignId: w.campaignId }))[0]
        ?.hiddenCount,
    ).toBe(1);
  });

  test('límite de 25 combatientes: se rechaza el 26.º', async () => {
    const w = await world();
    const { master, encounterId } = w;
    await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: w.goblinSrd,
      quantity: 24,
    });
    await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: w.ogreSrd,
      quantity: 1,
    });
    expect(await names(w)).toHaveLength(25);
    await expect(
      master.as.mutation(api.encounters.addMonsters, {
        encounterId,
        monsterId: w.ogreSrd,
        quantity: 1,
      }),
    ).rejects.toThrow(/máximo de 25/);
    // También por la vía antigua de un combatiente suelto.
    await expect(
      master.as.mutation(api.encounters.addCombatant, {
        encounterId,
        kind: 'monster',
        name: 'Extra',
        hp: 5,
        ac: 10,
      }),
    ).rejects.toThrow(/máximo de 25/);
    // Una cantidad que no cabe da un mensaje claro y no añade nada.
    const e2 = await master.as.mutation(api.encounters.create, {
      campaignId: w.campaignId,
      name: 'Otro',
    });
    await master.as.mutation(api.encounters.addMonsters, {
      encounterId: e2,
      monsterId: w.goblinSrd,
      quantity: 20,
    });
    await expect(
      master.as.mutation(api.encounters.addMonsters, {
        encounterId: e2,
        monsterId: w.goblinSrd,
        quantity: 6,
      }),
    ).rejects.toThrow(/Solo caben 5/);
    expect((await view(w, e2))?.combatants).toHaveLength(20);
    // Cantidades fuera de 1–25.
    for (const quantity of [0, 26, 1.5]) {
      await expect(
        master.as.mutation(api.encounters.addMonsters, {
          encounterId: e2,
          monsterId: w.goblinSrd,
          quantity,
        }),
      ).rejects.toThrow(/entre 1 y 25/);
    }
  });

  test('importar desde el selector respeta el límite de 200 del bestiario', async () => {
    const w = await world();
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 200; i++) {
        await ctx.db.insert('monsters', {
          ownerId: w.master.userId,
          source: 'custom',
          name: `M${i}`,
          type: 'Bestia',
          cr: '0',
          ac: 10,
          hp: 5,
          speed: '9 m',
          abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
          resist: [],
          vuln: [],
          immune: [],
          condImmune: [],
          actions: [],
        });
      }
    });
    await expect(
      w.master.as.mutation(api.encounters.addMonsters, {
        encounterId: w.encounterId,
        monsterId: w.ogreSrd,
        quantity: 1,
      }),
    ).rejects.toThrow(/máximo de 200/);
    expect(await names(w)).toEqual([]);
  });

  test('borrar un monstruo del bestiario no toca los encuentros: la instantánea sobrevive', async () => {
    const w = await world();
    const r = await w.master.as.mutation(api.encounters.addMonsters, {
      encounterId: w.encounterId,
      monsterId: w.ogreSrd,
      quantity: 2,
    });
    await w.master.as.mutation(api.monsters.remove, { monsterId: r.monsterId });
    const v = await view(w);
    expect(v?.combatants.map((c) => [c.name, c.hp, c.ac, c.monsterId])).toEqual([
      ['Ogro A', 68, 11, null],
      ['Ogro B', 68, 11, null],
    ]);
    // Sin monstruo no hay fórmula que tirar.
    await expect(
      w.master.as.mutation(api.encounters.rollHp, {
        encounterId: w.encounterId,
        combatantId: v!.combatants[0]!._id,
      }),
    ).rejects.toThrow(/fórmula/);
  });

  test('el archivo de token de una imagen subida sobrevive mientras un encuentro lo use', async () => {
    const w = await world();
    const file = await w.t.run((ctx) => ctx.storage.store(new Blob(['x'], { type: 'image/png' })));
    const monsterId = await w.master.as.mutation(api.monsters.create, {
      name: 'Con cara',
      ac: 10,
      hp: 10,
      token: { kind: 'upload', storageId: file },
    });
    await w.master.as.mutation(api.encounters.addMonsters, {
      encounterId: w.encounterId,
      monsterId,
      quantity: 1,
    });
    await w.master.as.mutation(api.monsters.remove, { monsterId });
    expect(await w.t.run((ctx) => ctx.db.system.get('_storage', file))).not.toBeNull();
    const v = await view(w);
    expect(v?.combatants[0]?.token.kind).toBe('upload');
    await w.master.as.mutation(api.encounters.remove, { encounterId: w.encounterId });
    expect(await w.t.run((ctx) => ctx.db.system.get('_storage', file))).toBeNull();
  });

  test('solo el Master toca los encuentros', async () => {
    const w = await world();
    const r = await w.master.as.mutation(api.encounters.addMonsters, {
      encounterId: w.encounterId,
      monsterId: w.ogreSrd,
      quantity: 1,
    });
    const combatantId = r.combatantIds[0]!;
    for (const who of [w.player, w.outsider]) {
      const { as } = who;
      const encounterId = w.encounterId;
      expect(await as.query(api.encounters.get, { encounterId })).toBeNull();
      await expect(
        as.query(api.encounters.listForCampaign, { campaignId: w.campaignId }),
      ).rejects.toThrow();
      await expect(
        as.mutation(api.encounters.create, { campaignId: w.campaignId, name: 'X' }),
      ).rejects.toThrow();
      await expect(
        as.mutation(api.encounters.rename, { encounterId, name: 'X' }),
      ).rejects.toThrow();
      await expect(as.mutation(api.encounters.duplicate, { encounterId })).rejects.toThrow();
      await expect(as.mutation(api.encounters.remove, { encounterId })).rejects.toThrow();
      await expect(
        as.mutation(api.encounters.addMonsters, { encounterId, monsterId: w.ogreSrd, quantity: 1 }),
      ).rejects.toThrow();
      await expect(
        as.mutation(api.encounters.updateCombatant, { combatantId, hp: 1 }),
      ).rejects.toThrow();
      await expect(
        as.mutation(api.encounters.rollHp, { encounterId, combatantId }),
      ).rejects.toThrow();
      await expect(as.mutation(api.encounters.removeCombatant, { combatantId })).rejects.toThrow();
      await expect(
        as.mutation(api.encounters.setHidden, { combatantId, hidden: true }),
      ).rejects.toThrow();
    }
    expect(await names(w)).toEqual(['Ogro A']);
  });

  test('un monstruo propio de otro Master no se puede añadir', async () => {
    const w = await world();
    const foreign = await w.outsider.as.mutation(api.monsters.create, {
      name: 'Ajeno',
      ac: 10,
      hp: 10,
    });
    await expect(
      w.master.as.mutation(api.encounters.addMonsters, {
        encounterId: w.encounterId,
        monsterId: foreign,
        quantity: 1,
      }),
    ).rejects.toThrow(/no encontrado/);
  });

  test('un encuentro preparado no filtra nada a los jugadores (vista, registro, JSON)', async () => {
    const w = await world();
    const { master, player, outsider, encounterId } = w;
    await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: w.goblinSrd,
      quantity: 4,
    });
    const ogre = await master.as.mutation(api.encounters.addMonsters, {
      encounterId,
      monsterId: w.ogreSrd,
      quantity: 1,
      hidden: true,
    });
    await master.as.mutation(api.encounters.revealAc, {
      combatantId: ogre.combatantIds[0]!,
      revealed: true,
    });
    await master.as.mutation(api.encounters.setHidden, {
      combatantId: ogre.combatantIds[0]!,
      hidden: false,
    });

    const pv = await player.as.query(api.combat.playerView, { encounterId });
    const pl = await player.as.query(api.combat.playerLog, { encounterId });
    expect(pv).toBeNull();
    expect(pl).toEqual([]);
    const json = JSON.stringify([pv, pl]);
    for (const secret of ['goblin', 'Goblin', 'Ogro', 'ogro', 'Emboscada', 'Guerrero']) {
      expect(json).not.toContain(secret);
    }
    // Quien no es de la campaña sigue sin acceso (error, no "vacío").
    await expect(outsider.as.query(api.combat.playerView, { encounterId })).rejects.toThrow();
    await expect(outsider.as.query(api.combat.playerLog, { encounterId })).rejects.toThrow();

    // El Master sí ve todo en su vista.
    const mv = await master.as.query(api.combat.masterView, { encounterId });
    expect(mv.combatants).toHaveLength(5);

    // Y cuando el encuentro pasa a activo (T08), nada de lo escrito en preparación aparece en el registro.
    await w.t.run((ctx) => ctx.db.patch('encounters', encounterId, { status: 'active' }));
    expect(await player.as.query(api.combat.playerLog, { encounterId })).toEqual([]);
    const active = await player.as.query(api.combat.playerView, { encounterId });
    expect(active?.combatants.some((c) => 'hp' in c)).toBe(false);
  });
});
