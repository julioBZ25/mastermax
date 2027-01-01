import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { fail, requireCharacterOwner, requireUser } from './lib/access';
import {
  validateAbilities,
  validateAc,
  validateAttacks,
  validateClasses,
  validateFeatures,
  validateHitDiceTotals,
  validateHpMax,
  validateInitMod,
  validateName,
  validateSaveProfs,
  validateSkillProfs,
  validateSlotTotals,
  validateSpeed,
  validateSpellAbility,
  validateSpecies,
} from './lib/character';
import { inActiveCombat, MSG_COUNTER_COMBAT, spendOrReturn } from './lib/counters';
import { purgeCharacterData } from './lib/purge';
import { assertValidUploadedToken, resolveToken } from './lib/tokens';
import { buildCounters } from './rules/counters';
import { LIMITS } from './rules/sheet';
import { isHeroKey, isSwatchKey } from './rules/tokens';
import { rechargeValidator, tokenValidator } from './schema';

/**
 * Personajes (ESPECIFICACION §4.2, §11). El editor guarda por pasos: el
 * personaje nace como borrador y `complete` lo marca terminado. Solo su dueño
 * lo lee y lo edita (la lectura por miembros de campaña llega con T06).
 */

const abilitiesArg = v.object({
  str: v.number(),
  dex: v.number(),
  con: v.number(),
  int: v.number(),
  wis: v.number(),
  cha: v.number(),
});

const classesArg = v.array(v.object({ name: v.string(), level: v.number() }));

export const create = mutation({
  args: {
    name: v.string(),
    species: v.optional(v.string()),
    classes: v.optional(classesArg),
    hpMax: v.optional(v.number()),
    ac: v.optional(v.number()),
    initMod: v.optional(v.number()),
    speed: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const ownerId = await requireUser(ctx);
    const name = validateName(args.name);
    const { classes, level } = validateClasses(args.classes ?? [], { allowEmpty: true });
    const hpMax = validateHpMax(args.hpMax ?? 1);
    return await ctx.db.insert('characters', {
      ownerId,
      name,
      species: validateSpecies(args.species),
      classes,
      level,
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      saveProfs: [],
      skillProfs: {},
      hpMax,
      hp: hpMax,
      hpTemp: 0,
      ac: validateAc(args.ac ?? 10),
      speed: validateSpeed(args.speed ?? 9),
      initMod: validateInitMod(args.initMod ?? 0),
      hitDice: {},
      deathSaves: { successes: 0, failures: 0 },
      slots: {},
      features: '',
      status: 'draft',
      editorStep: 1,
    });
  },
});

/** Solo el dueño edita su personaje (§2). Ajuste directo de PV y CA; los pasos van por `saveStep`. */
export const update = mutation({
  args: {
    characterId: v.id('characters'),
    name: v.optional(v.string()),
    hp: v.optional(v.number()),
    ac: v.optional(v.number()),
  },
  handler: async (ctx, { characterId, ...changes }) => {
    const { character } = await requireCharacterOwner(ctx, characterId);
    const patch: { name?: string; hp?: number; ac?: number } = {};
    if (changes.name !== undefined) patch.name = validateName(changes.name);
    if (changes.hp !== undefined) patch.hp = Math.min(Math.max(changes.hp, 0), character.hpMax);
    if (changes.ac !== undefined) patch.ac = validateAc(changes.ac);
    await ctx.db.patch('characters', characterId, patch);
  },
});

const spellRef = v.object({
  source: v.union(v.literal('srd'), v.literal('custom')),
  id: v.string(),
  prepared: v.boolean(),
});

const stepData = v.union(
  v.object({
    step: v.literal(1),
    name: v.string(),
    species: v.optional(v.string()),
    classes: classesArg,
  }),
  v.object({ step: v.literal(2), abilities: abilitiesArg }),
  v.object({
    step: v.literal(3),
    hpMax: v.number(),
    ac: v.number(),
    speed: v.number(),
    initMod: v.number(),
  }),
  v.object({
    step: v.literal(4),
    saveProfs: v.array(v.string()),
    skillProfs: v.record(v.string(), v.number()),
  }),
  v.object({
    step: v.literal(5),
    attacks: v.array(
      v.object({
        name: v.string(),
        bonus: v.number(),
        damage: v.string(),
        damageType: v.string(),
        note: v.optional(v.string()),
      }),
    ),
  }),
  v.object({
    step: v.literal(6),
    spellAbility: v.optional(v.string()),
    // Total de espacios por nivel ("1" a "9"); los usados no se tocan desde el editor.
    slots: v.record(v.string(), v.number()),
    spells: v.array(spellRef),
  }),
  v.object({ step: v.literal(7), features: v.string() }),
  // Cantidad de dados de golpe por tipo ("d6" a "d12").
  v.object({ step: v.literal(8), hitDice: v.record(v.string(), v.number()) }),
);

/** Guarda un paso del editor y deja anotado dónde retomar. */
export const saveStep = mutation({
  args: { characterId: v.id('characters'), data: stepData },
  handler: async (ctx, { characterId, data }) => {
    const { character, userId } = await requireCharacterOwner(ctx, characterId);
    const patch: Partial<Doc<'characters'>> = {};

    switch (data.step) {
      case 1: {
        patch.name = validateName(data.name);
        patch.species = validateSpecies(data.species);
        const { classes, level } = validateClasses(data.classes);
        patch.classes = classes;
        patch.level = level;
        break;
      }
      case 2:
        patch.abilities = validateAbilities(data.abilities);
        break;
      case 3: {
        const hpMax = validateHpMax(data.hpMax);
        patch.hpMax = hpMax;
        // Un borrador empieza con los PV al máximo; uno terminado conserva los PV actuales.
        patch.hp = character.status === 'draft' ? hpMax : Math.min(character.hp, hpMax);
        patch.ac = validateAc(data.ac);
        patch.speed = validateSpeed(data.speed);
        patch.initMod = validateInitMod(data.initMod);
        break;
      }
      case 4:
        patch.saveProfs = validateSaveProfs(data.saveProfs);
        patch.skillProfs = validateSkillProfs(data.skillProfs);
        break;
      case 5:
        await replaceAttacks(ctx, characterId, validateAttacks(data.attacks));
        break;
      case 6: {
        patch.spellAbility = validateSpellAbility(data.spellAbility);
        const totals = validateSlotTotals(data.slots);
        const slots: Doc<'characters'>['slots'] = {};
        for (const [level, total] of Object.entries(totals)) {
          slots[level] = { total, used: Math.min(character.slots[level]?.used ?? 0, total) };
        }
        patch.slots = slots;
        await replaceSpells(ctx, userId, characterId, data.spells);
        break;
      }
      case 7:
        patch.features = validateFeatures(data.features);
        break;
      case 8: {
        const totals = validateHitDiceTotals(data.hitDice);
        const hitDice: Doc<'characters'>['hitDice'] = {};
        for (const [die, total] of Object.entries(totals)) {
          hitDice[die] = { total, used: Math.min(character.hitDice[die]?.used ?? 0, total) };
        }
        patch.hitDice = hitDice;
        break;
      }
    }

    patch.editorStep = Math.max(character.editorStep, Math.min(data.step + 1, 8));
    await ctx.db.patch('characters', characterId, patch);
  },
});

/** La lista de contadores del editor (§6.14). Los gastados se conservan aquí, no se reciben. */
export const saveCounters = mutation({
  args: {
    characterId: v.id('characters'),
    counters: v.array(
      v.object({
        id: v.optional(v.string()),
        name: v.string(),
        key: v.optional(v.string()),
        total: v.number(),
        recharge: rechargeValidator,
      }),
    ),
  },
  handler: async (ctx, { characterId, counters }) => {
    const { character } = await requireCharacterOwner(ctx, characterId);
    const built = buildCounters(counters, character.counters ?? [], () =>
      Math.random().toString(36).slice(2, 10),
    );
    if (!built.ok) return fail(built.error);
    // Sin contadores, el campo no existe.
    await ctx.db.patch('characters', characterId, {
      counters: built.counters.length === 0 ? undefined : built.counters,
    });
  },
});

/** Gastar (`delta` > 0) o devolver (`delta` < 0) fuera de combate: solo el dueño. */
export const changeCounter = mutation({
  args: { characterId: v.id('characters'), counterId: v.string(), delta: v.number() },
  handler: async (ctx, { characterId, counterId, delta }) => {
    const { character } = await requireCharacterOwner(ctx, characterId);
    if (await inActiveCombat(ctx, characterId)) return fail(MSG_COUNTER_COMBAT);
    const { counters } = spendOrReturn(character, counterId, delta);
    await ctx.db.patch('characters', characterId, { counters });
  },
});

async function replaceAttacks(
  ctx: MutationCtx,
  characterId: Id<'characters'>,
  attacks: ReturnType<typeof validateAttacks>,
) {
  const old = await ctx.db
    .query('characterAttacks')
    .withIndex('by_character', (q) => q.eq('characterId', characterId))
    .take(LIMITS.maxAttacks * 2);
  for (const a of old) await ctx.db.delete('characterAttacks', a._id);
  for (const a of attacks) await ctx.db.insert('characterAttacks', { characterId, ...a });
}

async function replaceSpells(
  ctx: MutationCtx,
  userId: Id<'users'>,
  characterId: Id<'characters'>,
  spells: { source: 'srd' | 'custom'; id: string; prepared: boolean }[],
) {
  if (spells.length > LIMITS.maxSpells) return fail(`Como máximo ${LIMITS.maxSpells} conjuros.`);
  const rows: Omit<Doc<'characterSpells'>, '_id' | '_creationTime'>[] = [];
  const seen = new Set<string>();
  for (const s of spells) {
    const key = `${s.source}:${s.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (s.source === 'srd') {
      const spellId = ctx.db.normalizeId('spellsSrd', s.id);
      if (spellId === null || (await ctx.db.get('spellsSrd', spellId)) === null) {
        return fail('Conjuro del catálogo no encontrado.');
      }
      rows.push({ characterId, spellId, prepared: s.prepared });
    } else {
      const customSpellId = ctx.db.normalizeId('spellsCustom', s.id);
      const doc = customSpellId === null ? null : await ctx.db.get('spellsCustom', customSpellId);
      // Solo se puede añadir un conjuro propio que sea del mismo usuario.
      if (customSpellId === null || doc === null || doc.ownerId !== userId) {
        return fail('Conjuro propio no encontrado.');
      }
      rows.push({ characterId, customSpellId, prepared: s.prepared });
    }
  }
  const old = await ctx.db
    .query('characterSpells')
    .withIndex('by_character', (q) => q.eq('characterId', characterId))
    .take(LIMITS.maxSpells * 2);
  for (const o of old) await ctx.db.delete('characterSpells', o._id);
  for (const r of rows) await ctx.db.insert('characterSpells', r);
}

/** "Terminar": marca el personaje como completo. */
export const complete = mutation({
  args: { characterId: v.id('characters') },
  handler: async (ctx, { characterId }) => {
    const { character } = await requireCharacterOwner(ctx, characterId);
    validateName(character.name);
    validateClasses(character.classes);
    await ctx.db.patch('characters', characterId, { status: 'complete', editorStep: 8 });
  },
});

/** Borra el personaje con sus ataques, conjuros, vínculos a campañas y su archivo de token (§12). */
export const remove = mutation({
  args: { characterId: v.id('characters') },
  handler: async (ctx, { characterId }) => {
    const { character } = await requireCharacterOwner(ctx, characterId);
    const done = await purgeCharacterData(ctx, { left: 4000 }, character);
    if (!done) return fail('Este personaje tiene demasiados datos. Vuelve a intentarlo.');
    await ctx.db.delete('characters', characterId);
  },
});

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Cambia el token. Los jugadores solo eligen entre los 12 héroes o una imagen
 * subida (§2, §8); el archivo se comprueba con sus metadatos y el anterior se
 * borra (§12).
 */
export const setToken = mutation({
  args: { characterId: v.id('characters'), token: tokenValidator },
  handler: async (ctx, { characterId, token }) => {
    const { character } = await requireCharacterOwner(ctx, characterId);
    if (token.kind === 'pool') {
      if (!isHeroKey(token.key)) return fail('Los jugadores solo pueden elegir retratos de héroe.');
      if (!isSwatchKey(token.color)) return fail('Color de fondo desconocido.');
    } else {
      await assertValidUploadedToken(ctx, token.storageId);
    }
    const old = character.token;
    if (
      old?.kind === 'upload' &&
      !(token.kind === 'upload' && token.storageId === old.storageId) &&
      (await ctx.db.system.get('_storage', old.storageId)) !== null
    ) {
      await ctx.storage.delete(old.storageId);
    }
    await ctx.db.patch('characters', characterId, { token });
  },
});

/** Mis personajes (resumen para Inicio), construido campo a campo. */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const characters = await ctx.db
      .query('characters')
      .withIndex('by_owner', (q) => q.eq('ownerId', userId))
      .take(200);
    return await Promise.all(
      characters.map(async (c) => ({
        _id: c._id,
        name: c.name,
        species: c.species ?? null,
        classes: c.classes,
        level: c.level,
        status: c.status,
        token: await resolveToken(ctx, c.token),
      })),
    );
  },
});

/**
 * El Master de una campaña a la que el personaje está vinculado puede leer su
 * hoja completa (solo lectura, T06). Los demás jugadores no: ven la información
 * pública a través de `campaigns.get`.
 */
async function isMasterOfLinkedCampaign(
  ctx: QueryCtx,
  userId: Id<'users'>,
  characterId: Id<'characters'>,
): Promise<boolean> {
  const links = await ctx.db
    .query('campaignCharacters')
    .withIndex('by_character', (q) => q.eq('characterId', characterId))
    .take(50);
  for (const link of links) {
    const campaign = await ctx.db.get('campaigns', link.campaignId);
    if (campaign?.masterId === userId) return true;
  }
  return false;
}

/** Ficha completa para su dueño o para el Master de una campaña donde está vinculado. Para otros (o si no existe) devuelve `null`. */
export const get = query({
  // Texto y no `v.id`: un enlace con un id mal escrito no debe romper la pantalla.
  args: { characterId: v.string() },
  handler: async (ctx, { characterId: rawId }) => {
    const userId = await requireUser(ctx);
    const characterId = ctx.db.normalizeId('characters', rawId);
    const c = characterId === null ? null : await ctx.db.get('characters', characterId);
    if (characterId === null || c === null) return null;
    const isOwner = c.ownerId === userId;
    if (!isOwner && !(await isMasterOfLinkedCampaign(ctx, userId, characterId))) return null;

    const attacks = await ctx.db
      .query('characterAttacks')
      .withIndex('by_character', (q) => q.eq('characterId', characterId))
      .take(LIMITS.maxAttacks * 2);
    const links = await ctx.db
      .query('characterSpells')
      .withIndex('by_character', (q) => q.eq('characterId', characterId))
      .take(LIMITS.maxSpells * 2);

    const spells = [];
    for (const link of links) {
      const srd = link.spellId ? await ctx.db.get('spellsSrd', link.spellId) : null;
      const own = link.customSpellId ? await ctx.db.get('spellsCustom', link.customSpellId) : null;
      const s = srd ?? own;
      if (s === null) continue;
      spells.push({
        source: srd ? ('srd' as const) : ('custom' as const),
        id: s._id as string,
        nameEs: s.nameEs,
        nameEn: s.nameEn ?? null,
        level: s.level,
        school: s.school,
        time: s.time,
        concentration: s.concentration,
        ritual: s.ritual ?? false,
        resolution: s.resolution ?? null,
        saveAbility: s.saveAbility ?? null,
        damage: s.damage ?? null,
        damageType: s.damageType ?? null,
        prepared: link.prepared,
      });
    }
    spells.sort((a, b) => a.level - b.level || a.nameEs.localeCompare(b.nameEs, 'es'));

    return {
      _id: c._id,
      isOwner,
      name: c.name,
      species: c.species ?? null,
      classes: c.classes,
      level: c.level,
      abilities: c.abilities,
      saveProfs: c.saveProfs,
      skillProfs: c.skillProfs,
      hpMax: c.hpMax,
      hp: c.hp,
      hpTemp: c.hpTemp,
      ac: c.ac,
      speed: c.speed,
      initMod: c.initMod,
      hitDice: c.hitDice,
      deathSaves: c.deathSaves,
      spellAbility: c.spellAbility ?? null,
      slots: c.slots,
      features: c.features,
      status: c.status,
      editorStep: c.editorStep,
      exhaustion: c.exhaustion ?? 0,
      counters: c.counters ?? [],
      // Con un combate activo, los usos se gastan desde el combate (§6.14).
      inCombat: await inActiveCombat(ctx, characterId),
      token: await resolveToken(ctx, c.token),
      attacks: attacks
        .sort((a, b) => a.sort - b.sort)
        .map((a) => ({
          name: a.name,
          bonus: a.bonus,
          damage: a.damage,
          damageType: a.damageType,
          note: a.note ?? null,
        })),
      spells,
    };
  },
});
