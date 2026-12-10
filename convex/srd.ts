import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import { internalMutation } from './_generated/server';
import type { MutationCtx } from './_generated/server';
import { buildSearchText } from './lib/text';

/**
 * Importación del SRD 5.2.1 (T04). Las llama `scripts/srd/import.mjs` con
 * `npx convex run srd:upsert...` por lotes. Son idempotentes: se busca por
 * `srdKey`; si el documento existe y es idéntico no se toca, si difiere se
 * reemplaza y si no existe se crea. Los monstruos del SRD no tienen `ownerId`.
 */

const feature = v.object({
  name: v.string(),
  // El JSON usa `text`; en la base es `description` (§11).
  text: v.string(),
  attackType: v.optional(v.string()),
  bonus: v.optional(v.number()),
  damage: v.optional(v.string()),
  damageType: v.optional(v.string()),
  extraDamage: v.optional(v.array(v.object({ damage: v.string(), damageType: v.string() }))),
});

type Feature = typeof feature.type;
const toFeature = (f: Feature) => {
  const { text, ...rest } = f;
  return { ...rest, description: text };
};

/** Igualdad profunda ignorando el orden de las claves y las claves `undefined`. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
    const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
    return (
      ka.length === kb.length &&
      ka.every((k) =>
        sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
      )
    );
  }
  return a === b;
}

function differs(existing: Record<string, unknown>, wanted: Record<string, unknown>): boolean {
  const { _id, _creationTime, ...rest } = existing;
  void _id;
  void _creationTime;
  return !sameValue(rest, wanted);
}

type Counts = { inserted: number; updated: number; unchanged: number };

export const upsertConditions = internalMutation({
  args: {
    items: v.array(
      v.object({
        srdKey: v.string(),
        nameEs: v.string(),
        nameEn: v.string(),
        description: v.string(),
        hasLevels: v.boolean(),
      }),
    ),
  },
  handler: async (ctx, { items }): Promise<Counts> => {
    const counts: Counts = { inserted: 0, updated: 0, unchanged: 0 };
    for (const it of items) {
      const doc = { ...it, searchText: buildSearchText(it.nameEs, it.nameEn) };
      const existing = await ctx.db
        .query('conditionsSrd')
        .withIndex('by_srdKey', (q) => q.eq('srdKey', it.srdKey))
        .unique();
      await put(ctx, 'conditionsSrd', existing, doc, counts);
    }
    return counts;
  },
});

export const upsertSpells = internalMutation({
  args: {
    items: v.array(
      v.object({
        srdKey: v.string(),
        nameEs: v.string(),
        nameEn: v.string(),
        level: v.number(),
        school: v.string(),
        castingTime: v.string(),
        ritual: v.boolean(),
        range: v.string(),
        components: v.object({
          v: v.boolean(),
          s: v.boolean(),
          m: v.boolean(),
          material: v.union(v.string(), v.null()),
          text: v.string(),
        }),
        duration: v.string(),
        concentration: v.boolean(),
        classes: v.array(v.string()),
        description: v.string(),
        scaling: v.union(v.string(), v.null()),
        resolution: v.union(v.string(), v.null()),
        saveAbility: v.union(v.string(), v.null()),
        damage: v.union(v.string(), v.null()),
        damageType: v.union(v.string(), v.null()),
      }),
    ),
  },
  handler: async (ctx, { items }): Promise<Counts> => {
    const counts: Counts = { inserted: 0, updated: 0, unchanged: 0 };
    for (const it of items) {
      const doc = {
        srdKey: it.srdKey,
        nameEs: it.nameEs,
        nameEn: it.nameEn,
        level: it.level,
        school: it.school,
        time: it.castingTime,
        range: it.range,
        components: it.components.text,
        material: it.components.material ?? undefined,
        duration: it.duration,
        concentration: it.concentration,
        ritual: it.ritual,
        classes: it.classes,
        resolution: it.resolution ?? undefined,
        saveAbility: it.saveAbility ?? undefined,
        damage: it.damage ?? undefined,
        damageType: it.damageType ?? undefined,
        scaling: it.scaling ?? undefined,
        description: it.description,
        searchText: buildSearchText(it.nameEs, it.nameEn),
      };
      const existing = await ctx.db
        .query('spellsSrd')
        .withIndex('by_srdKey', (q) => q.eq('srdKey', it.srdKey))
        .unique();
      await put(ctx, 'spellsSrd', existing, doc, counts);
    }
    return counts;
  },
});

export const upsertMonsters = internalMutation({
  args: {
    items: v.array(
      v.object({
        srdKey: v.string(),
        nameEs: v.string(),
        nameEn: v.string(),
        category: v.string(),
        size: v.string(),
        type: v.string(),
        tags: v.union(v.string(), v.null()),
        alignment: v.string(),
        ac: v.number(),
        acNote: v.union(v.string(), v.null()),
        initiative: v.number(),
        hp: v.number(),
        hpFormula: v.union(v.string(), v.null()),
        speed: v.string(),
        abilities: v.object({
          str: v.number(),
          dex: v.number(),
          con: v.number(),
          int: v.number(),
          wis: v.number(),
          cha: v.number(),
        }),
        saves: v.record(v.string(), v.number()),
        skills: v.union(v.string(), v.null()),
        resist: v.array(v.string()),
        vuln: v.array(v.string()),
        immune: v.array(v.string()),
        condImmune: v.array(v.string()),
        gear: v.union(v.string(), v.null()),
        senses: v.string(),
        languages: v.union(v.string(), v.null()),
        cr: v.string(),
        xp: v.number(),
        xpLair: v.optional(v.number()),
        traits: v.array(feature),
        actions: v.array(feature),
        bonusActions: v.array(feature),
        reactions: v.array(feature),
        legendaryActions: v.array(feature),
        legendaryIntro: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, { items }): Promise<Counts> => {
    const counts: Counts = { inserted: 0, updated: 0, unchanged: 0 };
    for (const it of items) {
      const doc = {
        source: 'srd' as const,
        srdKey: it.srdKey,
        name: it.nameEs,
        nameEn: it.nameEn,
        category: it.category,
        size: it.size,
        type: it.type,
        tags: it.tags ?? undefined,
        alignment: it.alignment,
        ac: it.ac,
        acNote: it.acNote ?? undefined,
        initiative: it.initiative,
        hp: it.hp,
        hpFormula: it.hpFormula ?? undefined,
        speed: it.speed,
        abilities: it.abilities,
        saves: it.saves,
        skills: it.skills ?? undefined,
        resist: it.resist,
        vuln: it.vuln,
        immune: it.immune,
        condImmune: it.condImmune,
        gear: it.gear ?? undefined,
        senses: it.senses,
        languages: it.languages ?? undefined,
        cr: it.cr,
        xp: it.xp,
        xpLair: it.xpLair,
        traits: it.traits.map(toFeature),
        actions: it.actions.map(toFeature),
        bonusActions: it.bonusActions.map(toFeature),
        reactions: it.reactions.map(toFeature),
        legendaryActions: it.legendaryActions.map(toFeature),
        legendaryIntro: it.legendaryIntro,
        searchText: buildSearchText(it.nameEs, it.nameEn),
      };
      const existing = await ctx.db
        .query('monsters')
        .withIndex('by_srdKey', (q) => q.eq('srdKey', it.srdKey))
        .unique();
      await put(ctx, 'monsters', existing, doc, counts);
    }
    return counts;
  },
});

async function put<T extends 'conditionsSrd' | 'spellsSrd' | 'monsters'>(
  ctx: MutationCtx,
  table: T,
  existing: Doc<T> | null,
  doc: Record<string, unknown>,
  counts: Counts,
) {
  if (existing === null) {
    await ctx.db.insert(table, doc as never);
    counts.inserted += 1;
  } else if (differs(existing as unknown as Record<string, unknown>, doc)) {
    // `replace` conserva el id; los campos ausentes en `doc` desaparecen.
    await ctx.db.replace(table, existing._id, doc as never);
    counts.updated += 1;
  } else counts.unchanged += 1;
}

/** Recuento de documentos del SRD en la base (para verificar la importación). */
export const counts = internalMutation({
  args: {},
  handler: async (ctx) => {
    const n = async (t: 'conditionsSrd' | 'spellsSrd') => (await ctx.db.query(t).collect()).length;
    const srdMonsters = await ctx.db
      .query('monsters')
      .withIndex('by_source', (q) => q.eq('source', 'srd'))
      .collect();
    return {
      conditionsSrd: await n('conditionsSrd'),
      spellsSrd: await n('spellsSrd'),
      monstersSrd: srdMonsters.length,
      monstersSrdWithOwner: srdMonsters.filter((m) => m.ownerId !== undefined).length,
    };
  },
});
