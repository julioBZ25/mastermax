import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import { query } from './_generated/server';
import type { QueryCtx } from './_generated/server';
import { requireUser } from './lib/access';
import { isRenamed, monsterTokenView, originalNames, sortName } from './lib/monster';
import { crValue } from './rules/monsters';
import type {
  ConditionTextEn,
  FeatureEn,
  MonsterTextEn,
  SpellTextEn,
  SrdTextKind,
} from './rules/srdTextsEn';
import { matchesSearch, normalizeText, sortLang } from './lib/text';

/**
 * Catálogo de reglas (T04): conjuros, monstruos y estados.
 * Las listas devuelven resúmenes (sin textos largos); el texto completo solo
 * llega en la consulta de detalle. SRD y contenido propio van mezclados.
 */

const DEFAULT_LIMIT = 60;
const MAX_LIMIT = 400;

const clampLimit = (n: number | undefined) =>
  Math.min(Math.max(Math.floor(n ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
const byName = (a: { sortKey: string }, b: { sortKey: string }) =>
  a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0;

export { crValue };

function spellSummary(
  s: Doc<'spellsSrd'> | Doc<'spellsCustom'>,
  source: 'srd' | 'custom',
  lang: 'es' | 'en' | undefined,
) {
  return {
    id: s._id as string,
    source,
    nameEs: s.nameEs,
    nameEn: s.nameEn ?? null,
    level: s.level,
    school: s.school,
    time: s.time,
    concentration: s.concentration,
    ritual: s.ritual ?? false,
    classes: s.classes ?? [],
    resolution: s.resolution ?? null,
    damage: s.damage ?? null,
    damageType: s.damageType ?? null,
    sortKey: normalizeText(lang === 'en' ? (s.nameEn ?? s.nameEs) : s.nameEs),
  };
}

export const listSpells = query({
  args: {
    search: v.optional(v.string()),
    level: v.optional(v.number()),
    school: v.optional(v.string()),
    classKey: v.optional(v.string()),
    limit: v.optional(v.number()),
    lang: sortLang,
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const srd =
      args.level === undefined
        ? await ctx.db.query('spellsSrd').collect()
        : await ctx.db
            .query('spellsSrd')
            .withIndex('by_level', (q) => q.eq('level', args.level!))
            .collect();
    const own = await ctx.db
      .query('spellsCustom')
      .withIndex('by_owner', (q) => q.eq('ownerId', userId))
      .collect();
    const all = [
      ...srd.map((s) => ({ s, source: 'srd' as const })),
      ...own.map((s) => ({ s, source: 'custom' as const })),
    ];
    const filtered = all.filter(({ s }) => {
      if (args.level !== undefined && s.level !== args.level) return false;
      if (args.school !== undefined && s.school.toLowerCase() !== args.school.toLowerCase())
        return false;
      if (args.classKey !== undefined && !(s.classes ?? []).includes(args.classKey)) return false;
      if (
        args.search !== undefined &&
        !matchesSearch(s.searchText ?? normalizeText(`${s.nameEs} ${s.nameEn ?? ''}`), args.search)
      )
        return false;
      return true;
    });
    const items = filtered.map(({ s, source }) => spellSummary(s, source, args.lang));
    items.sort((a, b) => a.level - b.level || byName(a, b));
    const limit = clampLimit(args.limit);
    return {
      total: items.length,
      items: items.slice(0, limit).map((i) => {
        const { sortKey, ...rest } = i;
        void sortKey;
        return rest;
      }),
    };
  },
});

export const getSpell = query({
  args: { source: v.union(v.literal('srd'), v.literal('custom')), id: v.string() },
  handler: async (ctx, { source, id }) => {
    const userId = await requireUser(ctx);
    if (source === 'srd') {
      const key = ctx.db.normalizeId('spellsSrd', id);
      const s = key === null ? null : await ctx.db.get('spellsSrd', key);
      return s === null ? null : { ...fullSpell(s), source, mine: false };
    }
    const key = ctx.db.normalizeId('spellsCustom', id);
    const s = key === null ? null : await ctx.db.get('spellsCustom', key);
    // Un conjuro propio solo lo ve su autor.
    if (s === null || s.ownerId !== userId) return null;
    return { ...fullSpell(s), source, mine: true };
  },
});

function fullSpell(s: Doc<'spellsSrd'> | Doc<'spellsCustom'>) {
  return {
    id: s._id as string,
    nameEs: s.nameEs,
    nameEn: s.nameEn ?? null,
    level: s.level,
    school: s.school,
    time: s.time,
    range: s.range,
    components: s.components,
    material: s.material ?? null,
    duration: s.duration,
    concentration: s.concentration,
    ritual: s.ritual ?? false,
    classes: s.classes ?? [],
    resolution: s.resolution ?? null,
    saveAbility: s.saveAbility ?? null,
    damage: s.damage ?? null,
    damageType: s.damageType ?? null,
    scaling: s.scaling ?? null,
    description: s.description,
  };
}

export const listMonsters = query({
  args: {
    search: v.optional(v.string()),
    type: v.optional(v.string()),
    crMin: v.optional(v.string()),
    crMax: v.optional(v.string()),
    limit: v.optional(v.number()),
    lang: sortLang,
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const srd = await ctx.db
      .query('monsters')
      .withIndex('by_source', (q) => q.eq('source', 'srd'))
      .collect();
    const own = await ctx.db
      .query('monsters')
      .withIndex('by_owner', (q) => q.eq('ownerId', userId))
      .collect();
    const all = [...srd, ...own];
    const originals = new Map(srd.map((m) => [m.srdKey ?? '', m.name]));
    const types = [...new Set(all.map((m) => m.type))].sort((a, b) => a.localeCompare(b, 'es'));
    const lo = args.crMin === undefined ? -Infinity : crValue(args.crMin);
    const hi = args.crMax === undefined ? Infinity : crValue(args.crMax);
    const items = all
      .filter((m) => {
        if (args.type !== undefined && m.type !== args.type) return false;
        const cr = crValue(m.cr);
        if (cr < lo || cr > hi) return false;
        if (
          args.search !== undefined &&
          !matchesSearch(m.searchText ?? normalizeText(`${m.name} ${m.nameEn ?? ''}`), args.search)
        )
          return false;
        return true;
      })
      .map((m) => ({
        id: m._id as string,
        source: m.source,
        nameEs: m.name,
        nameEn: m.nameEn ?? null,
        type: m.type,
        size: m.size ?? null,
        cr: m.cr,
        crValue: crValue(m.cr),
        ac: m.ac,
        hp: m.hp,
        category: m.category ?? null,
        renamed: isRenamed(m, originals),
        sortKey: sortName(m, args.lang, isRenamed(m, originals)),
      }));
    items.sort(byName);
    const limit = clampLimit(args.limit);
    return {
      total: items.length,
      types,
      items: items.slice(0, limit).map((i) => {
        const { sortKey, ...rest } = i;
        void sortKey;
        return rest;
      }),
    };
  },
});

export const getMonster = query({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const key = ctx.db.normalizeId('monsters', id);
    const m = key === null ? null : await ctx.db.get('monsters', key);
    if (m === null) return null;
    if (m.source === 'custom' && m.ownerId !== userId) return null;
    return {
      id: m._id as string,
      source: m.source,
      nameEs: m.name,
      nameEn: m.nameEn ?? null,
      renamed: isRenamed(m, await originalNames(ctx, [m])),
      category: m.category ?? null,
      size: m.size ?? null,
      type: m.type,
      tags: m.tags ?? null,
      alignment: m.alignment ?? null,
      ac: m.ac,
      acNote: m.acNote ?? null,
      initiative: m.initiative ?? null,
      hp: m.hp,
      hpFormula: m.hpFormula ?? null,
      speed: m.speed,
      abilities: m.abilities,
      saves: m.saves ?? {},
      skills: m.skills ?? null,
      resist: m.resist,
      vuln: m.vuln,
      immune: m.immune,
      condImmune: m.condImmune,
      gear: m.gear ?? null,
      senses: m.senses ?? null,
      languages: m.languages ?? null,
      cr: m.cr,
      xp: m.xp ?? null,
      xpLair: m.xpLair ?? null,
      traits: m.traits ?? [],
      actions: m.actions,
      bonusActions: m.bonusActions ?? [],
      reactions: m.reactions ?? [],
      legendaryActions: m.legendaryActions ?? [],
      legendaryIntro: m.legendaryIntro ?? null,
      // T07: el monstruo propio puede venir de una copia del SRD y lleva su token.
      mine: m.source === 'custom' && m.ownerId === userId,
      basedOnSrd: m.basedOnSrdKey !== undefined,
      token: await monsterTokenView(ctx, m),
    };
  },
});

export const listConditions = query({
  args: { search: v.optional(v.string()) },
  handler: async (ctx, { search }) => {
    await requireUser(ctx);
    const all = await ctx.db.query('conditionsSrd').collect();
    return all
      .filter((c) => search === undefined || matchesSearch(c.searchText, search))
      .map((c) => ({
        id: c._id as string,
        srdKey: c.srdKey,
        nameEs: c.nameEs,
        nameEn: c.nameEn,
        hasLevels: c.hasLevels,
        sortKey: normalizeText(c.nameEs),
      }))
      .sort(byName)
      .map(({ sortKey, ...rest }) => {
        void sortKey;
        return rest;
      });
  },
});

export const getCondition = query({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    await requireUser(ctx);
    const key = ctx.db.normalizeId('conditionsSrd', id);
    const c = key === null ? null : await ctx.db.get('conditionsSrd', key);
    if (c === null) return null;
    return {
      id: c._id as string,
      srdKey: c.srdKey,
      nameEs: c.nameEs,
      nameEn: c.nameEn,
      description: c.description,
      hasLevels: c.hasLevels,
    };
  },
});

// §9.3: textos en inglés del SRD. Van aparte de las listas y cada consulta lee un
// solo documento de `srdTextsEn` por índice.

async function srdText<T>(ctx: QueryCtx, kind: SrdTextKind, srdKey: string): Promise<T | null> {
  const doc = await ctx.db
    .query('srdTextsEn')
    .withIndex('by_kind_srdKey', (q) => q.eq('kind', kind).eq('srdKey', srdKey))
    .unique();
  return doc === null ? null : (doc.text as T);
}

/** Textos en inglés de un conjuro del SRD; `null` si es propio, no existe o no está cargado. */
export const spellTextEn = query({
  args: { id: v.string() },
  handler: async (ctx, { id }): Promise<SpellTextEn | null> => {
    await requireUser(ctx);
    const key = ctx.db.normalizeId('spellsSrd', id);
    const s = key === null ? null : await ctx.db.get('spellsSrd', key);
    return s?.srdKey === undefined ? null : await srdText<SpellTextEn>(ctx, 'spell', s.srdKey);
  },
});

const sameList = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

const SCALAR_FIELDS = [
  'type',
  'size',
  'alignment',
  'tags',
  'acNote',
  'speed',
  'skills',
  'gear',
  'senses',
  'languages',
  'legendaryIntro',
] as const;
const LIST_FIELDS = ['resist', 'vuln', 'immune', 'condImmune'] as const;
const SECTIONS = ['traits', 'actions', 'bonusActions', 'reactions', 'legendaryActions'] as const;

/**
 * En una copia del SRD solo vale el inglés de lo que sigue igual al original. Las
 * listas de rasgos y acciones siguen el orden de la copia.
 */
function textForCopy(
  copy: Doc<'monsters'>,
  original: Doc<'monsters'>,
  en: MonsterTextEn,
): MonsterTextEn {
  const out = { ...en };
  for (const k of SCALAR_FIELDS) if (copy[k] !== original[k]) out[k] = null;
  for (const k of LIST_FIELDS) if (!sameList(copy[k], original[k])) out[k] = null;
  for (const section of SECTIONS) {
    const originals = original[section] ?? [];
    out[section] = (copy[section] ?? []).map((f): FeatureEn | null => {
      const i = originals.findIndex((o) => o.name === f.name && o.description === f.description);
      return i < 0 ? null : (en[section][i] ?? null);
    });
  }
  return out;
}

/** Textos en inglés de un monstruo del SRD o de una copia propia. Mismo acceso que `getMonster`. */
export const monsterTextEn = query({
  args: { id: v.string() },
  handler: async (ctx, { id }): Promise<MonsterTextEn | null> => {
    const userId = await requireUser(ctx);
    const key = ctx.db.normalizeId('monsters', id);
    const m = key === null ? null : await ctx.db.get('monsters', key);
    if (m === null) return null;
    if (m.source === 'custom' && m.ownerId !== userId) return null;
    return await englishMonsterText(ctx, m);
  },
});

/** El inglés de un monstruo del SRD o de una copia (solo lo que sigue igual al original). */
export async function englishMonsterText(
  ctx: QueryCtx,
  m: Doc<'monsters'>,
): Promise<MonsterTextEn | null> {
  const srdKey = m.source === 'srd' ? m.srdKey : m.basedOnSrdKey;
  if (srdKey === undefined) return null;
  const en = await srdText<MonsterTextEn>(ctx, 'monster', srdKey);
  if (en === null || m.source === 'srd') return en;
  const original = await ctx.db
    .query('monsters')
    .withIndex('by_srdKey', (q) => q.eq('srdKey', srdKey))
    .first();
  return original === null ? null : textForCopy(m, original, en);
}

/** Descripción en inglés de un estado. */
export const conditionTextEn = query({
  args: { srdKey: v.string() },
  handler: async (ctx, { srdKey }): Promise<ConditionTextEn | null> => {
    await requireUser(ctx);
    return await srdText<ConditionTextEn>(ctx, 'condition', srdKey);
  },
});
