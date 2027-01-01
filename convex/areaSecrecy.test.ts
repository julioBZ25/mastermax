import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { setTestRng } from './lib/combat/rng';
import {
  combatWorld,
  idOf,
  patchCombatant,
  snapshot,
  startRounds,
  type CombatWorld,
} from './test.combat';
import { seedSrdMonsters, srdMonsterId } from './test.setup';

/** §6.12 atacado desde fuera: secretos (§7), permisos, números y Deshacer. */

afterEach(() => setTestRng(null));

/** d20 fijo (o en secuencia) y la misma cara para el resto de dados. */
function dice(d20: number | number[] = 10, other = 3) {
  const queue = Array.isArray(d20) ? [...d20] : null;
  setTestRng((max) => {
    if (max !== 20) return Math.min(other, max) - 1;
    return (queue === null ? (d20 as number) : (queue.shift() ?? 10)) - 1;
  });
}

async function world() {
  const w = await combatWorld();
  await w.t.run((ctx) => ctx.db.patch('characters', w.lyraId, { spellAbility: 'cha' }));
  await startRounds(w);
  return {
    w,
    lyra: await idOf(w, 'Lyra'),
    thorin: await idOf(w, 'Thorin'),
    goblin: await idOf(w, 'Guerrero goblin A'),
    goblinB: await idOf(w, 'Guerrero goblin B'),
    ogre: await idOf(w, 'Ogro A'),
  };
}
type World = Awaited<ReturnType<typeof world>>;
type User = CombatWorld['ana'];
type Ids = Id<'combatants'>[];

// CD 14 = la de la hoja de Lyra (8 + 3 + 3).
const fireball = (casterId: Id<'combatants'>, targetIds: Ids, extra: object = {}) => ({
  casterId,
  name: 'Bola de fuego',
  nameEn: 'Fireball',
  saveAbility: 'dex',
  dc: 14,
  formula: '8d6',
  damageType: 'fuego',
  onSave: 'half' as const,
  targetIds,
  physicalTotal: 27,
  ...extra,
});

const create = async (u: User, args: object) =>
  (await u.as.mutation(api.combat.createArea, args as never)).effectId;
const save = (u: User, effectId: Id<'areaEffects'>, combatantId: Id<'combatants'>, d20 = 10) =>
  u.as.mutation(api.combat.rollAreaSave, {
    effectId,
    combatantId,
    source: 'physical',
    physical: [d20],
  });
const apply = (u: User, effectId: Id<'areaEffects'>) =>
  u.as.mutation(api.combat.applyArea, { effectId });
const cancel = (u: User, effectId: Id<'areaEffects'>) =>
  u.as.mutation(api.combat.cancelArea, { effectId });
const override = (
  u: User,
  effectId: Id<'areaEffects'>,
  combatantId: Id<'combatants'>,
  success: boolean,
) => u.as.mutation(api.combat.setAreaSave, { effectId, combatantId, success });
const undo = (w: CombatWorld, u: User = w.master) =>
  u.as.mutation(api.combat.undo, { encounterId: w.encounterId });

const view = async (w: CombatWorld, u: User) =>
  (await u.as.query(api.combat.playerView, { encounterId: w.encounterId }))!;
const log = (w: CombatWorld, u: User) =>
  u.as.query(api.combat.playerLog, { encounterId: w.encounterId });
const masterArea = async (w: CombatWorld) =>
  (await w.master.as.query(api.combat.masterView, { encounterId: w.encounterId })).area;

const state = async (w: CombatWorld) => ({
  ...(await snapshot(w)),
  effects: await w.t.run((ctx) => ctx.db.query('areaEffects').collect()),
});
const doc = async (w: CombatWorld, id: Id<'combatants'>) =>
  (await w.t.run((ctx) => ctx.db.get('combatants', id)))!;

async function patchMonster(w: CombatWorld, id: Id<'combatants'>, patch: Partial<Doc<'monsters'>>) {
  const monsterId = (await doc(w, id)).monsterId!;
  await w.t.run((ctx) => ctx.db.patch('monsters', monsterId, patch));
}
async function bigDexSave(s: World) {
  const id = (await doc(s.w, s.goblin)).monsterId!;
  const m = (await s.w.t.run((ctx) => ctx.db.get('monsters', id)))!;
  await patchMonster(s.w, s.goblin, { saves: { ...m.saves, dex: 737 } });
}

async function addDragon(w: CombatWorld) {
  await seedSrdMonsters(w.t, ['ancient-red-dragon']);
  const before = await w.t.run((ctx) => ctx.db.query('combatants').collect());
  await w.master.as.mutation(api.combat.addCombatant, {
    encounterId: w.encounterId,
    kind: 'monster',
    monsterId: await srdMonsterId(w.t, 'ancient-red-dragon'),
  });
  const after = await w.t.run((ctx) => ctx.db.query('combatants').collect());
  return after.find((c) => !before.some((b) => b._id === c._id))!._id;
}

/** Todo lo que un jugador puede leer, sin ids, marcas de tiempo ni versiones. */
async function seen(w: CombatWorld, u: User, extra: unknown = null) {
  return JSON.stringify([await view(w, u), await log(w, u), extra], (key, value: unknown) =>
    /^(_id|.*Id|at|version|_creationTime|portrait)$/.test(key) ? undefined : value,
  );
}

const areaOf = async (w: CombatWorld, u: User) => (await view(w, u)).area;

describe('información oculta (§7)', () => {
  test('nadie ve el d20, el bono ni el total de un monstruo', async () => {
    const s = await world();
    await bigDexSave(s);
    dice(17);
    const effectId = await create(
      s.w.ana,
      fireball(s.lyra, [s.goblin, s.lyra, s.thorin], { physicalTotal: 27 }),
    );
    // El Master sí: prueba de que las marcas existen.
    expect((await masterArea(s.w))!.targets.find((t) => t.combatantId === s.goblin)!.roll).toEqual(
      expect.objectContaining({ d20: 17, bonus: 737, total: 754 }),
    );
    for (const u of [s.w.ana, s.w.bruno]) {
      expect(await seen(s.w, u)).not.toMatch(/737|754/);
      for (const t of (await areaOf(s.w, u))?.targets ?? []) {
        if (!t.isMine) expect(t).not.toHaveProperty('roll');
      }
    }
    await save(s.w.ana, effectId, s.lyra);
    await save(s.w.bruno, effectId, s.thorin);
    const result = await apply(s.w.ana, effectId);
    expect(result.applied.find((a) => a.combatantId === s.goblin)!.dealt).toBeNull();
    for (const u of [s.w.ana, s.w.bruno]) {
      expect(await seen(s.w, u, result)).not.toMatch(/737|754|d20/);
    }
  });

  test('quien no lanzó solo recibe sus personajes, y sin los dados del efecto', async () => {
    const s = await world();
    dice(5);
    await create(s.w.ana, fireball(s.lyra, [s.goblin, s.thorin]));
    const bruno = (await areaOf(s.w, s.w.bruno))!;
    expect(bruno.canManage).toBe(false);
    expect(bruno.damage).toBeNull();
    expect(bruno.targets.map((t) => t.combatantId)).toEqual([s.thorin]);
    expect((await areaOf(s.w, s.w.ana))!.canManage).toBe(true);
  });

  test('acción de monstruo: sin nombre, dados ni total', async () => {
    const s = await world();
    const dragon = await addDragon(s.w);
    dice(9);
    const effectId = await create(s.w.master, {
      ...fireball(dragon, [s.lyra, s.thorin, s.goblin]),
      name: 'Aliento de fuego',
      nameEn: 'Fire Breath',
      dc: 24,
      formula: '26d6',
      physicalTotal: 139,
    });
    const secret = /Aliento|Breath|26d6|139/;
    for (const u of [s.w.ana, s.w.bruno]) {
      const area = (await areaOf(s.w, u))!;
      expect(area).toMatchObject({ name: null, nameEn: null, damage: null, canManage: false });
      expect(await seen(s.w, u)).not.toMatch(secret);
    }
    const mine = await save(s.w.ana, effectId, s.lyra);
    expect(JSON.stringify(mine)).not.toMatch(secret);
    await save(s.w.bruno, effectId, s.thorin);
    expect(await seen(s.w, s.w.ana)).not.toMatch(secret);
    await apply(s.w.master, effectId);
    for (const u of [s.w.ana, s.w.bruno]) {
      expect(await seen(s.w, u)).not.toMatch(/Aliento|Breath|26d6/);
    }
  });

  test('objetivo oculto: no existe, ni en la cuenta ni en los textos', async () => {
    const s = await world();
    dice(9);
    const effectId = await create(s.w.master, fireball(s.lyra, [s.ogre, s.goblin, s.thorin]));
    for (const u of [s.w.ana, s.w.bruno]) {
      const v = await view(s.w, u);
      expect(JSON.stringify(v)).not.toContain(s.ogre);
      expect(await seen(s.w, u)).not.toMatch(/Ogro|Ogre/);
    }
    // Ana (dueña de quien lanza) ve dos objetivos, no tres.
    expect((await areaOf(s.w, s.w.ana))!.targets).toHaveLength(2);
    await save(s.w.bruno, effectId, s.thorin);
    const result = await apply(s.w.ana, effectId);
    expect(result.applied.map((a) => a.combatantId)).not.toContain(s.ogre);
    expect(JSON.stringify(result)).not.toContain(s.ogre);
    expect(await seen(s.w, s.w.ana)).not.toMatch(/Ogro|Ogre/);
    expect((await doc(s.w, s.ogre)).hp).toBeLessThan((await doc(s.w, s.ogre)).hpMax);
  });

  test('monstruo ocultado después de crear el efecto', async () => {
    const s = await world();
    dice(9);
    const effectId = await create(s.w.ana, fireball(s.lyra, [s.goblin, s.thorin]));
    await s.w.master.as.mutation(api.combat.setHidden, { combatantId: s.goblin, hidden: true });
    const before = (await log(s.w, s.w.ana)).map((e) => e.text);
    for (const u of [s.w.ana, s.w.bruno]) {
      expect(JSON.stringify((await view(s.w, u)).area)).not.toContain(s.goblin);
    }
    expect((await areaOf(s.w, s.w.ana))!.targets).toHaveLength(1);
    await save(s.w.bruno, effectId, s.thorin);
    const result = await apply(s.w.ana, effectId);
    expect(JSON.stringify(result)).not.toContain(s.goblin);
    const fresh = (await log(s.w, s.w.ana)).map((e) => e.text).filter((t) => !before.includes(t));
    expect(fresh.join('\n')).not.toContain('goblin A');
  });

  test('quien lanza está oculto: ni nombre ni identidad', async () => {
    const s = await world();
    dice(9);
    await create(s.w.master, { ...fireball(s.ogre, [s.lyra]), name: 'Grito secreto' });
    const area = (await areaOf(s.w, s.w.ana))!;
    expect(area).toMatchObject({ name: null, nameEn: null, casterId: null, damage: null });
    expect(await seen(s.w, s.w.ana)).not.toMatch(/Ogro|Ogre|secreto/);
  });

  test('un objetivo oculto da el mismo error que uno inexistente', async () => {
    const s = await world();
    const message = (targetIds: Ids) =>
      create(s.w.ana, fireball(s.lyra, targetIds)).then(
        () => 'aceptado',
        (e: Error) => e.message,
      );
    const gone = s.goblinB;
    await s.w.t.run((ctx) => ctx.db.delete('combatants', gone));
    const hidden = await message([s.ogre]);
    expect(hidden).not.toBe('aceptado');
    expect(hidden).not.toMatch(/Ogro|Ogre|ocult/i);
    expect(hidden).toBe(await message([gone]));
    // Y lo mismo aunque el oculto además esté derrotado.
    await patchCombatant(s.w, s.ogre, { defeated: true });
    expect(await message([s.ogre])).toBe(hidden);
  });

  test('las acciones de salvación solo van en la vista del Master', async () => {
    const s = await world();
    const dragon = await addDragon(s.w);
    const master = await s.w.master.as.query(api.combat.masterView, {
      encounterId: s.w.encounterId,
    });
    const actions = master.combatants.find((c) => c._id === dragon)!.saveActions;
    expect(actions).toContainEqual(
      expect.objectContaining({ ability: 'dex', dc: 24, formula: '26d6', onSave: 'half' }),
    );
    expect(await seen(s.w, s.w.ana)).not.toMatch(/saveActions|26d6/);
  });
});

describe('permisos', () => {
  test('un extraño no puede nada', async () => {
    const s = await world();
    const { outsider } = s.w;
    await expect(create(outsider, fireball(s.lyra, [s.goblin]))).rejects.toThrow();
    const effectId = await create(s.w.ana, fireball(s.lyra, [s.thorin]));
    await expect(save(outsider, effectId, s.thorin)).rejects.toThrow();
    await expect(override(outsider, effectId, s.thorin, true)).rejects.toThrow();
    await expect(apply(outsider, effectId)).rejects.toThrow();
    await expect(cancel(outsider, effectId)).rejects.toThrow();
  });

  test('cada jugador, solo lo suyo', async () => {
    const s = await world();
    const { ana, bruno } = s.w;
    await expect(create(ana, fireball(s.thorin, [s.goblin]))).rejects.toThrow();
    await expect(create(ana, fireball(s.goblin, [s.thorin]))).rejects.toThrow();
    const effectId = await create(ana, fireball(s.lyra, [s.thorin, s.goblin]));
    await expect(save(ana, effectId, s.thorin)).rejects.toThrow();
    await expect(override(ana, effectId, s.thorin, true)).rejects.toThrow();
    await expect(override(bruno, effectId, s.thorin, true)).rejects.toThrow();
    await expect(
      bruno.as.mutation(api.combat.rollAreaSave, {
        effectId,
        combatantId: s.thorin,
        bonus: 30,
        source: 'physical',
        physical: [1],
      }),
    ).rejects.toThrow();
    await expect(apply(bruno, effectId)).rejects.toThrow();
    await expect(cancel(bruno, effectId)).rejects.toThrow();
    await expect(save(bruno, effectId, s.thorin, 21)).rejects.toThrow();
    await expect(save(bruno, effectId, s.lyra)).rejects.toThrow();
    await save(bruno, effectId, s.thorin);
    await expect(save(bruno, effectId, s.thorin, 20)).rejects.toThrow();
  });

  test('objetivos inválidos y un segundo efecto', async () => {
    const s = await world();
    const bad = (targetIds: Ids) =>
      expect(create(s.w.master, fireball(s.lyra, targetIds))).rejects.toThrow();
    await bad([]);
    await bad([s.goblin, s.goblin]);
    for (const patch of [{ defeated: true }, { dead: true }, { retired: true }]) {
      await patchCombatant(s.w, s.goblin, patch);
      await bad([s.goblin]);
      await patchCombatant(s.w, s.goblin, {
        defeated: false,
        dead: undefined,
        retired: undefined,
      });
    }
    const other = await s.w.master.as.mutation(api.encounters.create, {
      campaignId: s.w.campaignId,
      name: 'Otro',
    });
    const foreign = await s.w.t.run(async (ctx) => {
      const c: Partial<Doc<'combatants'>> = { ...(await ctx.db.get('combatants', s.goblin))! };
      delete c._id;
      delete c._creationTime;
      return await ctx.db.insert('combatants', { ...(c as Doc<'combatants'>), encounterId: other });
    });
    await bad([foreign]);
    await create(s.w.master, fireball(s.lyra, [s.goblin]));
    await bad([s.thorin]);
  });

  test('dados físicos, fórmulas y CD fuera de rango', async () => {
    const s = await world();
    const bad = (extra: object) =>
      expect(
        create(s.w.master, fireball(s.lyra, [s.goblin], extra)),
        JSON.stringify(extra),
      ).rejects.toThrow();
    for (const physicalTotal of [7, 49, 20.5, -1]) await bad({ physicalTotal });
    for (const formula of ['', 'abc', '0d6', '9999d6']) await bad({ formula });
    for (const dc of [0, 41, 12.5, -3]) await bad({ dc });
    await bad({ saveAbility: 'suerte' });
    expect(await masterArea(s.w)).toBeNull();
  });

  test('la CD de un personaje sale de su hoja, no del cliente', async () => {
    const s = await world();
    await create(s.w.ana, fireball(s.lyra, [s.thorin], { dc: 1 }));
    expect((await masterArea(s.w))!.dc).toBe(14);
  });
});

describe('números (§6.5 y §6.12)', () => {
  /** Lanza 27 de fuego sobre un goblin con 100 PV y devuelve el daño que entra. */
  async function hit(patch: Partial<Doc<'monsters'>>, d20: number, onSave = 'half') {
    const s = await world();
    await patchMonster(s.w, s.goblin, patch);
    await patchCombatant(s.w, s.goblin, { hp: 100, hpMax: 100 });
    dice(d20);
    const effectId = await create(s.w.ana, fireball(s.lyra, [s.goblin], { onSave }));
    await apply(s.w.ana, effectId);
    return 100 - (await doc(s.w, s.goblin)).hp;
  }

  test.each([
    ['falla', {}, 1, 27],
    ['supera: la mitad hacia abajo', {}, 20, 13],
    ['mitad y luego resistencia', { resist: ['fuego'] }, 20, 6],
    ['mitad y luego vulnerabilidad', { vuln: ['fuego'] }, 20, 26],
    ['inmune', { immune: ['fuego'] }, 1, 0],
  ])('%s', async (_name, patch, d20, expected) => {
    expect(await hit(patch, d20)).toBe(expected);
  });

  test('con Nada, quien supera no recibe nada', async () => {
    expect(await hit({}, 20, 'none')).toBe(0);
  });

  test('quien lanza dentro de su área: PV temporales y concentración', async () => {
    const s = await world();
    await patchCombatant(s.w, s.lyra, {
      hp: 30,
      hpTemp: 5,
      concentration: 'Bendecir',
    });
    const effectId = await create(s.w.ana, fireball(s.lyra, [s.lyra]));
    await save(s.w.ana, effectId, s.lyra, 1);
    const result = await apply(s.w.ana, effectId);
    expect(result.applied).toEqual([
      expect.objectContaining({ combatantId: s.lyra, success: false, dealt: 27 }),
    ]);
    const c = await doc(s.w, s.lyra);
    expect(c).toMatchObject({ hp: 8, hpTemp: 0 });
    expect(c.pending).toContainEqual(expect.objectContaining({ kind: 'concentration', dc: 13 }));
  });

  test('cae a 0 PV; a 0 PV, un fallo de muerte; derrota al monstruo', async () => {
    const s = await world();
    await patchCombatant(s.w, s.lyra, { hp: 5, hpMax: 40 });
    await patchCombatant(s.w, s.thorin, { hp: 0 });
    dice(1);
    const effectId = await create(s.w.master, fireball(s.lyra, [s.lyra, s.thorin, s.goblin]));
    await save(s.w.ana, effectId, s.lyra, 1);
    await save(s.w.bruno, effectId, s.thorin, 20);
    await apply(s.w.master, effectId);
    expect(await doc(s.w, s.lyra)).toMatchObject({ hp: 0 });
    expect((await doc(s.w, s.thorin)).deathSaves.failures).toBe(1);
    expect(await doc(s.w, s.goblin)).toMatchObject({ hp: 0, defeated: true });
    const conditions = await s.w.t.run((ctx) => ctx.db.query('combatantConditions').collect());
    expect(conditions).toContainEqual(
      expect.objectContaining({ combatantId: s.lyra, conditionKey: 'unconscious' }),
    );
  });

  test('aturdido falla solo en Destreza, no en Sabiduría', async () => {
    const s = await world();
    for (const combatantId of [s.lyra, s.goblin]) {
      await s.w.master.as.mutation(api.combat.addCondition, {
        combatantId,
        conditionKey: 'stunned',
      });
    }
    dice(20);
    const effectId = await create(s.w.ana, fireball(s.lyra, [s.lyra, s.goblin]));
    for (const t of (await masterArea(s.w))!.targets) {
      expect(t.status).toBe('fail');
      expect(t.roll!.autoFail).toBe(true);
      expect(t.roll!.d20).toBeUndefined();
    }
    await expect(save(s.w.ana, effectId, s.lyra, 20)).rejects.toThrow();
    await cancel(s.w.ana, effectId);
    await create(s.w.ana, fireball(s.lyra, [s.lyra, s.goblin], { saveAbility: 'wis' }));
    const after = (await masterArea(s.w))!.targets;
    expect(after.find((t) => t.combatantId === s.lyra)!.status).toBe('pending');
    expect(after.find((t) => t.combatantId === s.goblin)!.roll!.autoFail).toBe(false);
  });

  test('un monstruo apresado tira Destreza con desventaja', async () => {
    const s = await world();
    await s.w.master.as.mutation(api.combat.addCondition, {
      combatantId: s.goblin,
      conditionKey: 'restrained',
    });
    dice([19, 2]);
    await create(s.w.ana, fireball(s.lyra, [s.goblin]));
    expect((await masterArea(s.w))!.targets[0]!.roll!.d20).toBe(2);
  });
});

describe('secuencia', () => {
  test('no se aplica con salvaciones pendientes; repetir no cambia nada', async () => {
    const s = await world();
    const everything = async () => ({
      ...(await state(s.w)),
      events: await s.w.t.run((ctx) => ctx.db.query('events').collect()),
    });
    const first = await create(s.w.ana, fireball(s.lyra, [s.thorin, s.goblin]));
    const before = await everything();
    await expect(apply(s.w.ana, first)).rejects.toThrow();
    expect(await everything()).toEqual(before);
    await save(s.w.bruno, first, s.thorin);
    // Dos a la vez: un solo daño y el mismo resultado.
    const ready = await everything();
    const [one, two] = await Promise.all([apply(s.w.ana, first), apply(s.w.master, first)]);
    const applied = await everything();
    expect(applied.events).toHaveLength(ready.events.length + 1);
    expect(two.applied.map((a) => [a.combatantId, a.success, a.skipped])).toEqual(
      one.applied.map((a) => [a.combatantId, a.success, a.skipped]),
    );
    expect(await apply(s.w.ana, first)).toEqual(one);
    await expect(cancel(s.w.ana, first)).rejects.toThrow();
    await expect(override(s.w.master, first, s.thorin, true)).rejects.toThrow();
    expect(await everything()).toEqual(applied);

    const second = await create(s.w.ana, fireball(s.lyra, [s.thorin]));
    await cancel(s.w.ana, second);
    const cancelled = await everything();
    expect(await cancel(s.w.ana, second)).toBeNull();
    await expect(save(s.w.bruno, second, s.thorin)).rejects.toThrow();
    await expect(apply(s.w.ana, second)).rejects.toThrow();
    expect(await everything()).toEqual(cancelled);
  });

  test('deshacer crear, salvar, cambiar y aplicar restaura el estado exacto', async () => {
    const s = await world();
    await patchCombatant(s.w, s.lyra, { concentration: 'Bendecir' });
    await patchCombatant(s.w, s.thorin, { hp: 4, hpTemp: 3 });
    const states = [await state(s.w)];
    dice(9);
    const effectId = await create(s.w.ana, fireball(s.lyra, [s.lyra, s.thorin, s.goblin]));
    states.push(await state(s.w));
    await save(s.w.ana, effectId, s.lyra, 2);
    states.push(await state(s.w));
    await save(s.w.bruno, effectId, s.thorin, 3);
    states.push(await state(s.w));
    await override(s.w.master, effectId, s.goblin, true);
    states.push(await state(s.w));
    await apply(s.w.ana, effectId);
    for (const expected of states.reverse()) {
      expect(await undo(s.w)).toMatchObject({ undone: true });
      const now = await state(s.w);
      // Deshacer la creación puede borrar el efecto o dejarlo como no existente.
      expect(now).toEqual(expected);
    }
    expect(await masterArea(s.w)).toBeNull();
  });

  test('un jugador deshace su salvación', async () => {
    const s = await world();
    const effectId = await create(s.w.ana, fireball(s.lyra, [s.thorin]));
    const before = await state(s.w);
    await save(s.w.bruno, effectId, s.thorin);
    await expect(undo(s.w, s.w.ana)).rejects.toThrow();
    await undo(s.w, s.w.bruno);
    expect(await state(s.w)).toEqual(before);
  });

  test('a quien se retira o muere antes de aplicar se le salta', async () => {
    const s = await world();
    dice(1);
    const effectId = await create(s.w.ana, fireball(s.lyra, [s.thorin, s.goblin, s.goblinB]));
    await save(s.w.bruno, effectId, s.thorin, 1);
    await s.w.master.as.mutation(api.combat.retireCombatant, {
      combatantId: s.thorin,
      retired: true,
    });
    await patchCombatant(s.w, s.goblin, { defeated: true, hp: 0 });
    const hp = (await doc(s.w, s.thorin)).hp;
    const { applied } = await apply(s.w.master, effectId);
    expect(applied.filter((a) => a.skipped).map((a) => a.combatantId)).toEqual([
      s.thorin,
      s.goblin,
    ]);
    expect((await doc(s.w, s.thorin)).hp).toBe(hp);
    expect((await doc(s.w, s.goblinB)).defeated).toBe(true);
  });

  test('retirado con la salvación pendiente: no bloquea el efecto', async () => {
    const s = await world();
    const effectId = await create(s.w.ana, fireball(s.lyra, [s.thorin, s.goblin]));
    await s.w.master.as.mutation(api.combat.retireCombatant, {
      combatantId: s.thorin,
      retired: true,
    });
    const { applied } = await apply(s.w.ana, effectId);
    expect(applied.find((a) => a.combatantId === s.thorin)!.skipped).toBe(true);
  });

  test('reacción de un monstruo: se gasta al crear y vuelve al deshacer', async () => {
    const s = await world();
    const before = await state(s.w);
    await create(s.w.master, fireball(s.goblin, [s.lyra], { useReaction: true }));
    expect((await doc(s.w, s.goblin)).reactionUsed).toBe(true);
    await undo(s.w);
    expect(await state(s.w)).toEqual(before);
  });

  test('terminar el combate cancela el efecto y deshacerlo lo reabre', async () => {
    const s = await world();
    const effectId = await create(s.w.ana, fireball(s.lyra, [s.thorin]));
    await s.w.master.as.mutation(api.combat.endCombat, { encounterId: s.w.encounterId });
    expect(await masterArea(s.w)).toBeNull();
    await expect(save(s.w.bruno, effectId, s.thorin)).rejects.toThrow();
    await expect(apply(s.w.master, effectId)).rejects.toThrow();
  });

  test.each(['encuentro', 'campaña', 'cuenta'])('borrar %s no deja filas', async (what) => {
    const s = await world();
    await create(s.w.ana, fireball(s.lyra, [s.thorin]));
    const { master, encounterId, campaignId } = s.w;
    if (what === 'encuentro') {
      await master.as.mutation(api.encounters.remove, { encounterId });
    } else if (what === 'campaña') {
      await master.as.mutation(api.campaigns.remove, { campaignId });
    } else {
      await master.as.mutation(api.account.deleteMyAccount, { confirmation: 'BORRAR' });
    }
    expect(await s.w.t.run((ctx) => ctx.db.query('areaEffects').collect())).toEqual([]);
  });
});
