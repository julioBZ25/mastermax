import { afterEach, describe, expect, test } from 'vitest';
import { api } from './_generated/api';
import { CONDITION_EN } from '../src/content/terms';
import { CONDITION_NAMES_EN } from './lib/combat/text';
import { setTestRng } from './lib/combat/rng';
import { instanceNameEn } from './rules/encounterNames';
import {
  byName,
  combatWorld,
  combatants,
  fixRng,
  idOf,
  passUntil,
  startRounds,
  type CombatWorld,
} from './test.combat';

afterEach(() => setTestRng(null));

/** Restos de español en una frase en inglés. */
const SPANISH =
  /[áéíóúñ¡¿]|\b(el|la|los|las|de|del|con|se|queda|recibe|hace|turno|ronda|estado|dado|iniciativa|daño|fallo|PV|CA|CD|Guerrero|Ogro)\b/i;

const events = (w: CombatWorld) => w.t.run((ctx) => ctx.db.query('events').collect());

async function addSpell(w: CombatWorld, nameEs: string, nameEn: string, concentration: boolean) {
  return await w.t.run((ctx) =>
    ctx.db.insert('spellsSrd', {
      nameEs,
      nameEn,
      level: 1,
      school: 'Evocación',
      time: '1 acción',
      range: '18 m',
      components: 'V, S',
      duration: 'Instantánea',
      concentration,
      description: '-',
    }),
  );
}

const mv = (w: CombatWorld, encounterId = w.encounterId) =>
  w.master.as.query(api.combat.masterView, { encounterId });
const get = async (w: CombatWorld, encounterId = w.encounterId) =>
  (await w.master.as.query(api.encounters.get, { encounterId }))!.combatants;
const pairs = (list: { name: string; nameEn: string | null }[]) =>
  list.map((c) => [c.name, c.nameEn]);

describe('nombre en inglés del combatiente (§9.3)', () => {
  test('misma letra que el español, con sufijos de dos letras', () => {
    expect(instanceNameEn('Guerrero goblin B', 'Guerrero goblin', 'Goblin Warrior')).toBe(
      'Goblin Warrior B',
    );
    expect(instanceNameEn('Ogro AB', 'Ogro', 'Ogre')).toBe('Ogre AB');
    expect(instanceNameEn('Ogro', 'Ogro', 'Ogre')).toBe('Ogre');
    expect(instanceNameEn('Jefe', 'Ogro', 'Ogre')).toBeUndefined();
    expect(instanceNameEn('Ogro A', 'Ogro', undefined)).toBeUndefined();
  });

  test('preparación y duplicado; renombrar lo borra; los PJ no llevan', async () => {
    const w = await combatWorld();
    expect(pairs(await get(w))).toEqual([
      ['Guerrero goblin A', 'Goblin Warrior A'],
      ['Guerrero goblin B', 'Goblin Warrior B'],
      ['Guerrero goblin C', 'Goblin Warrior C'],
      ['Guerrero goblin D', 'Goblin Warrior D'],
      ['Ogro A', 'Ogre A'],
    ]);
    const [a, b] = await get(w);
    await w.master.as.mutation(api.encounters.updateCombatant, {
      combatantId: a!._id,
      name: 'El jefe',
    });
    // Guardar el mismo nombre (p. ej. al cambiar PV) no lo borra.
    await w.master.as.mutation(api.encounters.updateCombatant, {
      combatantId: b!._id,
      name: 'Guerrero goblin B',
      hp: 3,
    });
    const after = pairs(await get(w));
    expect(after.slice(0, 2)).toEqual([
      ['El jefe', null],
      ['Guerrero goblin B', 'Goblin Warrior B'],
    ]);
    const copy = await w.master.as.mutation(api.encounters.duplicate, {
      encounterId: w.encounterId,
    });
    expect(pairs(await get(w, copy))).toEqual(after);

    await startRounds(w);
    const view = await mv(w);
    expect(view.combatants.find((c) => c.name === 'Lyra')!.nameEn).toBeNull();
    const pv = await w.ana.as.query(api.combat.playerView, { encounterId: w.encounterId });
    expect(pv!.combatants.find((c) => c.name === 'El jefe')!.nameEn).toBeNull();
    expect(JSON.stringify(pv)).not.toContain('Goblin Warrior A');
    expect(JSON.stringify(pv)).not.toContain('Ogre');
  });

  test('en combate: con o sin letra; un monstruo renombrado en el bestiario no lo lleva', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const goblin = await byName(w, 'Guerrero goblin A');
    const add = async (name?: string) => {
      const r = await w.master.as.mutation(api.combat.addCombatant, {
        encounterId: w.encounterId,
        kind: 'monster',
        monsterId: goblin.monsterId,
        name,
      });
      return (await combatants(w)).find((c) => c._id === r.combatantId)!.nameEn;
    };
    expect(await add()).toBe('Goblin Warrior');
    expect(await add('Guerrero goblin E')).toBe('Goblin Warrior E');
    expect(await add('Rata')).toBeNull();

    await w.t.run((ctx) => ctx.db.patch('monsters', goblin.monsterId!, { name: 'Esbirro' }));
    expect(await add()).toBeNull();
    const last = (await events(w)).at(-1)!;
    expect(last.publicTextEn).toMatch(/^Esbirro joins the combat/);
    expect(JSON.stringify([last.publicTextEn, last.privateTextEn])).not.toContain('Goblin');
  });
});

describe('registro bilingüe (§7, §9.3)', () => {
  test('cada tipo de suceso sale en los dos idiomas, sin mezcla y con la misma ocultación', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const m = w.master.as;
    const lyra = await idOf(w, 'Lyra');
    const thorin = await idOf(w, 'Thorin');
    const goblin = await idOf(w, 'Guerrero goblin A');
    const ogre = await idOf(w, 'Ogro A');
    const encounterId = w.encounterId;
    const bless = await addSpell(w, 'Bendición', 'Bless', true);
    const bolt = await addSpell(w, 'Saeta', 'Bolt', false);

    await m.mutation(api.combat.setInitiative, { combatantId: thorin, initiative: 12 });
    await w.ana.as.mutation(api.combat.castSpell, { combatantId: lyra, spellId: bless });
    const concentrating = (await mv(w)).combatants.find((c) => c._id === lyra)!;
    expect(concentrating.concentrationEn).toBe('Bless');
    await m.mutation(api.combat.applyDamage, {
      combatantId: lyra,
      amount: 4,
      damageType: 'cortante',
      sourceCombatantId: goblin,
    });
    const pv = await w.ana.as.query(api.combat.playerView, { encounterId });
    expect(pv!.combatants.find((c) => c.kind === 'pc' && c.isMine)).toMatchObject({
      concentrationEn: 'Bless',
      pending: [{ kind: 'concentration', spell: 'Bendición', spellEn: 'Bless' }],
    });
    await w.ana.as.mutation(api.combat.resolvePending, {
      combatantId: lyra,
      kind: 'concentration',
      source: 'physical',
      physical: [2],
    });
    await w.ana.as.mutation(api.combat.castSpell, { combatantId: lyra, spellId: bless });
    await m.mutation(api.combat.endConcentration, { combatantId: lyra });
    await m.mutation(api.combat.castSpell, { combatantId: lyra, spellId: bolt, castLevel: 2 });
    await m.mutation(api.combat.setSlotUsed, { combatantId: lyra, level: 2, used: false });
    await m.mutation(api.combat.heal, { combatantId: lyra, amount: 2 });
    await m.mutation(api.combat.setTempHp, { combatantId: lyra, amount: 3 });
    await m.mutation(api.combat.setHp, { combatantId: thorin, hp: 5 });
    const added = await m.mutation(api.combat.addCondition, {
      combatantId: thorin,
      conditionKey: 'prone',
      duration: { kind: 'untilEndOfTurn', combatantId: lyra },
    });
    await m.mutation(api.combat.removeCondition, { conditionId: added.conditionId });
    await m.mutation(api.combat.addCondition, {
      combatantId: thorin,
      conditionKey: 'exhaustion',
      duration: { kind: 'rounds', n: 1 },
    });
    await m.mutation(api.combat.addCondition, {
      combatantId: lyra,
      conditionKey: 'charmed',
      duration: { kind: 'untilSave', ability: 'wis', dc: 12 },
    });
    await w.ana.as.mutation(api.combat.roll, {
      encounterId,
      combatantId: lyra,
      kind: 'save',
      label: 'Salvación de Sabiduría',
      labelEn: 'Wisdom Saving Throw',
      bonus: 2,
      dc: 30,
    });
    await w.ana.as.mutation(api.combat.roll, {
      encounterId,
      combatantId: lyra,
      kind: 'damage',
      label: 'Espada larga',
      labelEn: 'Longsword',
      formula: '1d8+3',
      damageType: 'contundente',
      critical: true,
    });
    await passUntil(w, 'Thorin'); // fin del turno de Lyra: pide la salvación de Charmed
    await w.ana.as.mutation(api.combat.resolvePending, {
      combatantId: lyra,
      kind: 'condition',
      conditionId: (await w.t.run((ctx) => ctx.db.query('combatantConditions').collect())).find(
        (c) => c.conditionKey === 'charmed',
      )!._id,
    });
    await passUntil(w, 'Guerrero goblin A'); // vence el Cansancio de Thorin
    await m.mutation(api.combat.applyDamage, { combatantId: thorin, amount: 5 });
    await passUntil(w, 'Thorin'); // salvación contra muerte pendiente
    await w.bruno.as.mutation(api.combat.resolvePending, {
      combatantId: thorin,
      kind: 'death',
      source: 'physical',
      physical: [1],
    });
    await m.mutation(api.combat.setDeathSaves, { combatantId: thorin, successes: 1 });
    await m.mutation(api.combat.setHidden, { combatantId: ogre, hidden: false });
    await m.mutation(api.combat.setAcRevealed, { combatantId: ogre, revealed: true });
    await m.mutation(api.combat.setHidden, { combatantId: ogre, hidden: true });
    await m.mutation(api.combat.retireCombatant, { combatantId: goblin, retired: true });
    const order = (await combatants(w)).map((c) => c._id);
    await m.mutation(api.combat.reorder, { encounterId, order });
    await m.mutation(api.combat.addCombatant, {
      encounterId,
      kind: 'monster',
      monsterId: (await byName(w, 'Ogro A')).monsterId,
    });
    await m.mutation(api.combat.undo, { encounterId });
    await m.mutation(api.combat.endCombat, { encounterId });

    const all = await events(w);
    expect([...new Set(all.map((e) => e.type))].sort()).toEqual(
      [
        'ac_reveal',
        'combat_ended',
        'combat_started',
        'combatant_added',
        'combatant_hidden',
        'combatant_retired',
        'combatant_revealed',
        'concentration_ended',
        'condition_added',
        'condition_removed',
        'damage',
        'death_saves_set',
        'heal',
        'hp_set',
        'initiative',
        'initiative_set',
        'next_turn',
        'pending_resolved',
        'reorder',
        'roll',
        'rounds_begin',
        'slot_changed',
        'spell_cast',
        'temp_hp',
        'undo',
      ].sort(),
    );
    for (const e of all) {
      expect(e.publicTextEn === undefined).toBe(e.publicText === undefined);
      expect(e.privateTextEn).toBeDefined();
      for (const text of [e.publicTextEn ?? '', e.privateTextEn!]) {
        expect(text).not.toMatch(SPANISH);
      }
    }
    const en = all.map((e) => e.privateTextEn).join('\n');
    for (const piece of [
      'Goblin Warrior A deals 4 Slashing damage to Lyra.',
      'Lyra must succeed on a Constitution saving throw (DC 10) to maintain Concentration.',
      'Constitution saving throw (d20 2',
      'Lyra casts Bless (expends a level 1 spell slot).',
      'Lyra stops concentrating on Bless.',
      'Lyra casts Bolt using a level 2 spell slot (expends a level 2 spell slot).',
      "Thorin has the Prone condition (until the end of Lyra's turn).",
      'Thorin has the Exhaustion (level 1) condition (1 round).',
      'Lyra: Wisdom saving throw, ',
      'Does not meet the DC.',
      'Lyra: damage with Longsword, ',
      ' Bludgeoning damage (2d8+3, Critical Hit; app die).',
      'must make a saving throw to end the Charmed condition (DC 12).',
      'The Exhaustion condition ends on Thorin.',
      'Thorin must make a Death Saving Throw.',
      'Thorin critically fails the Death Saving Throw (natural 1, two failures; 0 successes',
      'Ogre A is revealed.',
      "Reveals Ogre A's AC",
      'Undone by the Master: Ogre joins the combat',
    ]) {
      expect(en).toContain(piece);
    }

    // El registro del jugador: mismas entradas, sin PV de monstruos ni nada de ocultos.
    const log = await w.ana.as.query(api.combat.playerLog, { encounterId });
    expect(log.every((e) => e.textEn !== null)).toBe(true);
    const masterLog = await m.query(api.combat.masterLog, { encounterId });
    expect(masterLog.every((e) => e.textEn !== null)).toBe(true);
    // El ogro terminó oculto: lo suyo desaparece del registro en los dos idiomas.
    expect(all.map((e) => e.publicTextEn)).toContain('Ogre A appears.');
    expect(JSON.stringify(log)).not.toContain('Ogre A appears');
    expect((await mv(w)).lastUndoable?.textEn).toMatch(/^Combat ends in round/);
  });

  test('un monstruo oculto no aparece en ningún idioma', async () => {
    const w = await combatWorld();
    await startRounds(w);
    const ogre = await idOf(w, 'Ogro A');
    const lyra = await idOf(w, 'Lyra');
    await w.master.as.mutation(api.combat.applyDamage, {
      combatantId: lyra,
      amount: 3,
      sourceCombatantId: ogre,
    });
    await w.master.as.mutation(api.combat.applyDamage, { combatantId: ogre, amount: 3 });
    await passUntil(w, 'Ogro A');
    for (const e of await events(w)) {
      expect(`${e.publicText ?? ''}|${e.publicTextEn ?? ''}`).not.toMatch(/Ogr[eo]/);
    }
    const log = await w.ana.as.query(api.combat.playerLog, { encounterId: w.encounterId });
    expect(log[0]!.textEn).toContain("Enemies' turn.");
    expect(log.map((e) => e.textEn)).toContain('Lyra takes 3 damage.');
  });

  test('sin labelEn se usa la etiqueta en español', async () => {
    const w = await combatWorld();
    await startRounds(w);
    fixRng([12]);
    await w.ana.as.mutation(api.combat.roll, {
      encounterId: w.encounterId,
      combatantId: await idOf(w, 'Lyra'),
      kind: 'check',
      label: 'Atletismo',
    });
    const last = (await events(w)).at(-1)!;
    expect(last.publicText).toBe('Lyra: prueba de Atletismo, 12 (dado de la app).');
    expect(last.publicTextEn).toBe('Lyra: Atletismo check, 12 (app die).');
  });

  test('sucesos y combatientes antiguos devuelven null; deshacerlos no mezcla idiomas', async () => {
    const w = await combatWorld();
    await startRounds(w);
    await w.t.run(async (ctx) => {
      for (const e of await ctx.db.query('events').collect()) {
        await ctx.db.patch('events', e._id, {
          publicTextEn: undefined,
          privateTextEn: undefined,
        });
      }
      for (const c of await ctx.db.query('combatants').collect()) {
        await ctx.db.patch('combatants', c._id, { nameEn: undefined });
      }
    });
    const encounterId = w.encounterId;
    const view = await mv(w);
    expect(view.lastUndoable?.textEn).toBeNull();
    expect(view.combatants.every((c) => c.nameEn === null)).toBe(true);
    const log = await w.ana.as.query(api.combat.playerLog, { encounterId });
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((e) => e.textEn === null)).toBe(true);

    await w.master.as.mutation(api.combat.undo, { encounterId });
    const [undo] = await w.master.as.query(api.combat.masterLog, { encounterId });
    expect(undo!.textEn).toBeNull();
    const [pub] = await w.ana.as.query(api.combat.playerLog, { encounterId });
    expect(pub!.textEn).toBe('Action undone by the Master.');
  });

  test('los nombres de estados coinciden con el glosario de la app', () => {
    expect(CONDITION_NAMES_EN).toEqual(CONDITION_EN);
  });
});
