import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import { internalMutation } from './_generated/server';
import type { MutationCtx } from './_generated/server';
import { buildSearchText } from './lib/text';
import type { SrdTextKind } from './rules/srdTextsEn';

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

// Textos en inglés (§9.3): un documento por elemento en `srdTextsEn`, con la forma
// de `rules/srdTextsEn.ts`. Se buscan por `kind` + `srdKey`.

const featureEn = v.union(v.object({ name: v.string(), text: v.string() }), v.null());
const textOrNull = v.union(v.string(), v.null());
const listOrNull = v.union(v.array(v.string()), v.null());

const spellTextEn = v.object({
  time: v.string(),
  range: v.string(),
  components: v.string(),
  duration: v.string(),
  description: v.string(),
  scaling: textOrNull,
});

const monsterTextEn = v.object({
  type: textOrNull,
  size: textOrNull,
  alignment: textOrNull,
  tags: textOrNull,
  acNote: textOrNull,
  speed: textOrNull,
  skills: textOrNull,
  gear: textOrNull,
  senses: textOrNull,
  languages: textOrNull,
  resist: listOrNull,
  vuln: listOrNull,
  immune: listOrNull,
  condImmune: listOrNull,
  legendaryIntro: textOrNull,
  traits: v.array(featureEn),
  actions: v.array(featureEn),
  bonusActions: v.array(featureEn),
  reactions: v.array(featureEn),
  legendaryActions: v.array(featureEn),
});

const conditionTextEn = v.object({ description: v.string() });

async function putTexts(
  ctx: MutationCtx,
  kind: SrdTextKind,
  items: { srdKey: string; text: unknown }[],
): Promise<Counts> {
  const counts: Counts = { inserted: 0, updated: 0, unchanged: 0 };
  for (const { srdKey, text } of items) {
    const existing = await ctx.db
      .query('srdTextsEn')
      .withIndex('by_kind_srdKey', (q) => q.eq('kind', kind).eq('srdKey', srdKey))
      .unique();
    await put(ctx, 'srdTextsEn', existing, { kind, srdKey, text }, counts);
  }
  return counts;
}

export const upsertSpellTexts = internalMutation({
  args: { items: v.array(v.object({ srdKey: v.string(), text: spellTextEn })) },
  handler: (ctx, { items }) => putTexts(ctx, 'spell', items),
});

export const upsertMonsterTexts = internalMutation({
  args: { items: v.array(v.object({ srdKey: v.string(), text: monsterTextEn })) },
  handler: (ctx, { items }) => putTexts(ctx, 'monster', items),
});

export const upsertConditionTexts = internalMutation({
  args: { items: v.array(v.object({ srdKey: v.string(), text: conditionTextEn })) },
  handler: (ctx, { items }) => putTexts(ctx, 'condition', items),
});

async function put<T extends 'conditionsSrd' | 'spellsSrd' | 'monsters' | 'srdTextsEn'>(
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

// Reparación de copias (`basedOnSrdKey`) hechas con un SRD importado con dos fallos de
// análisis: el tipo de daño era "de"/"del" (de "de daño de ácido"), algunos textos
// empezaban por ". " y uno acababa con el título del apéndice. La versión defectuosa se reconstruye desde el original ya corregido,
// repitiendo aquel análisis; así no hace falta haber guardado la anterior.

type SrdFeature = Doc<'monsters'>['actions'][number];

const SECTIONS = ['traits', 'actions', 'bonusActions', 'reactions', 'legendaryActions'] as const;
/** La expresión con la que se sacaban los daños antes de corregirla. */
const OLD_DAMAGE = /\d+\s*\((\d+d\d+(?:\s*[+−-]\s*\d+)?)\)\s+de\s+daño\s+(\p{L}+)/giu;

/** Las formas defectuosas que pudo tener un rasgo o acción del SRD. */
function legacyVersions(srdKey: string, f: SrdFeature): SrdFeature[] {
  const old: SrdFeature = { ...f };
  const parts =
    f.attackType === undefined
      ? []
      : [...f.description.matchAll(OLD_DAMAGE)].map((m) => ({
          damage: m[1]!.replace(/\s+/g, '').replace(/[−–]/g, '-'),
          damageType: m[2]!.toLowerCase(),
        }));
  if (parts.length > 0) {
    old.damage = parts[0]!.damage;
    old.damageType = parts[0]!.damageType;
    if (parts.length > 1) old.extraDamage = parts.slice(1);
  }
  const versions = [old, { ...old, description: `. ${old.description}` }];
  // El último monstruo antes del apéndice se quedó con su título pegado.
  if (srdKey === 'ogre-zombie')
    versions.push({ ...old, description: `${old.description} Animales` });
  return versions;
}

/**
 * Repara una página de monstruos propios. Solo cambia los rasgos y acciones idénticos a
 * la versión defectuosa; lo que el Master haya editado no se toca. Repetible.
 */
export const repairCopies = internalMutation({
  args: { cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db
      .query('monsters')
      .withIndex('by_source', (q) => q.eq('source', 'custom'))
      .paginate({ cursor, numItems: 50 });
    const originals = new Map<string, Doc<'monsters'> | null>();
    let monsters = 0;
    let features = 0;
    for (const copy of page.page) {
      const key = copy.basedOnSrdKey;
      if (key === undefined) continue;
      if (!originals.has(key))
        originals.set(
          key,
          await ctx.db
            .query('monsters')
            .withIndex('by_srdKey', (q) => q.eq('srdKey', key))
            .first(),
        );
      const original = originals.get(key);
      if (!original) continue;
      const patch: Partial<Record<(typeof SECTIONS)[number], SrdFeature[]>> = {};
      for (const section of SECTIONS) {
        let changed = false;
        const next = (copy[section] ?? []).map((f) => {
          const fixed = (original[section] ?? []).find(
            (o) =>
              o.name === f.name &&
              !sameValue(f, o) &&
              legacyVersions(key, o).some((old) => sameValue(f, old)),
          );
          if (fixed === undefined) return f;
          changed = true;
          features += 1;
          return fixed;
        });
        if (changed) patch[section] = next;
      }
      if (Object.keys(patch).length > 0) {
        await ctx.db.patch('monsters', copy._id, patch);
        monsters += 1;
      }
    }
    return { monsters, features, cursor: page.continueCursor, isDone: page.isDone };
  },
});

/** Recuento de documentos del SRD en la base (para verificar la importación). */
export const counts = internalMutation({
  args: {},
  handler: async (ctx) => {
    const n = async (t: 'conditionsSrd' | 'spellsSrd') => (await ctx.db.query(t).collect()).length;
    const texts = async (kind: SrdTextKind) =>
      (
        await ctx.db
          .query('srdTextsEn')
          .withIndex('by_kind_srdKey', (q) => q.eq('kind', kind))
          .collect()
      ).length;
    const srdMonsters = await ctx.db
      .query('monsters')
      .withIndex('by_source', (q) => q.eq('source', 'srd'))
      .collect();
    return {
      conditionsSrd: await n('conditionsSrd'),
      spellsSrd: await n('spellsSrd'),
      monstersSrd: srdMonsters.length,
      monstersSrdWithOwner: srdMonsters.filter((m) => m.ownerId !== undefined).length,
      spellTextsEn: await texts('spell'),
      monsterTextsEn: await texts('monster'),
      conditionTextsEn: await texts('condition'),
    };
  },
});
