import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import { query } from './_generated/server';
import { requireUser } from './lib/access';
import { MAX_MONSTERS_PER_OWNER } from './lib/limits';
import { isRenamed, monsterTokenView, originalNames, ownedMonsters, sortName } from './lib/monster';
import { crValue } from './rules/monsters';
import { matchesSearch, normalizeText, sortLang } from './lib/text';
import { defaultMonsterToken } from './rules/monsterToken';

/**
 * Consultas del bestiario del usuario (T07). Solo devuelve monstruos propios y los
 * del SRD (que son públicos); nunca los de otro usuario.
 */

const clamp = (n: number | undefined, def: number, max: number) =>
  Math.min(Math.max(Math.floor(n ?? def), 1), max);

const matches = (m: Doc<'monsters'>, search: string | undefined) =>
  search === undefined ||
  matchesSearch(m.searchText ?? normalizeText(`${m.name} ${m.nameEn ?? ''}`), search);

/** Mi bestiario, con búsqueda, tipo y rango de VD. */
export const list = query({
  args: {
    search: v.optional(v.string()),
    type: v.optional(v.string()),
    crMin: v.optional(v.string()),
    crMax: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const own = await ownedMonsters(ctx, userId);
    const types = [...new Set(own.map((m) => m.type))].sort((a, b) => a.localeCompare(b, 'es'));
    const lo = args.crMin === undefined ? -Infinity : crValue(args.crMin);
    const hi = args.crMax === undefined ? Infinity : crValue(args.crMax);
    const filtered = own.filter((m) => {
      if (args.type !== undefined && m.type !== args.type) return false;
      const cr = crValue(m.cr);
      return cr >= lo && cr <= hi && matches(m, args.search);
    });
    filtered.sort((a, b) => normalizeText(a.name).localeCompare(normalizeText(b.name)));
    const originals = await originalNames(ctx, filtered);
    const items = await Promise.all(
      filtered.map(async (m) => ({
        id: m._id as string,
        name: m.name,
        nameEn: m.nameEn ?? null,
        renamed: isRenamed(m, originals),
        type: m.type,
        size: m.size ?? null,
        cr: m.cr,
        ac: m.ac,
        hp: m.hp,
        basedOnSrd: m.basedOnSrdKey !== undefined,
        token: await monsterTokenView(ctx, m),
      })),
    );
    return { total: own.length, max: MAX_MONSTERS_PER_OWNER, types, items };
  },
});

/** Cuántos monstruos tiene mi bestiario (para la página de la campaña). */
export const count = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const own = await ownedMonsters(ctx, userId);
    return { total: own.length, max: MAX_MONSTERS_PER_OWNER };
  },
});

/** Un monstruo propio completo, para el editor. `null` si no existe o no es tuyo. */
export const get = query({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const key = ctx.db.normalizeId('monsters', id);
    const m = key === null ? null : await ctx.db.get('monsters', key);
    if (m === null || m.source !== 'custom' || m.ownerId !== userId) return null;
    return {
      id: m._id as string,
      name: m.name,
      size: m.size ?? null,
      type: m.type,
      alignment: m.alignment ?? null,
      ac: m.ac,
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
      senses: m.senses ?? null,
      languages: m.languages ?? null,
      cr: m.cr,
      xp: m.xp ?? null,
      traits: m.traits ?? [],
      actions: m.actions,
      bonusActions: m.bonusActions ?? [],
      reactions: m.reactions ?? [],
      legendaryActions: m.legendaryActions ?? [],
      legendaryIntro: m.legendaryIntro ?? null,
      basedOnSrd: m.basedOnSrdKey !== undefined,
      token: await monsterTokenView(ctx, m),
      tokenKind: m.token?.kind ?? null,
    };
  },
});

/**
 * Monstruos del SRD para "Añadir del SRD" y para el selector de encuentros: cada
 * uno con cuántas copias tiene ya el usuario.
 */
export const srdList = query({
  args: {
    search: v.optional(v.string()),
    type: v.optional(v.string()),
    limit: v.optional(v.number()),
    lang: sortLang,
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const own = await ownedMonsters(ctx, userId);
    const copies = new Map<string, { count: number; firstId: string }>();
    for (const m of own) {
      if (m.basedOnSrdKey === undefined) continue;
      const prev = copies.get(m.basedOnSrdKey);
      copies.set(m.basedOnSrdKey, {
        count: (prev?.count ?? 0) + 1,
        firstId: prev?.firstId ?? m._id,
      });
    }
    const srd = await ctx.db
      .query('monsters')
      .withIndex('by_source', (q) => q.eq('source', 'srd'))
      .collect();
    const types = [...new Set(srd.map((m) => m.type))].sort((a, b) => a.localeCompare(b, 'es'));
    const filtered = srd.filter(
      (m) => (args.type === undefined || m.type === args.type) && matches(m, args.search),
    );
    filtered.sort((a, b) =>
      sortName(a, args.lang, false).localeCompare(sortName(b, args.lang, false)),
    );
    const limit = clamp(args.limit, 40, 400);
    return {
      total: filtered.length,
      types,
      items: filtered.slice(0, limit).map((m) => {
        const c = m.srdKey === undefined ? undefined : copies.get(m.srdKey);
        return {
          id: m._id as string,
          name: m.name,
          nameEn: m.nameEn ?? null,
          type: m.type,
          cr: m.cr,
          ac: m.ac,
          hp: m.hp,
          token: defaultMonsterToken(m.type, m.name),
          copies: c?.count ?? 0,
          copyId: c?.firstId ?? null,
        };
      }),
    };
  },
});

/** Selector del constructor de encuentros: mi bestiario y el SRD juntos (propios primero). */
export const picker = query({
  args: {
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
    // Sin búsqueda: solo mi bestiario (el SRD aparece al escribir).
    ownOnly: v.optional(v.boolean()),
    lang: sortLang,
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const own = await ownedMonsters(ctx, userId);
    const copyKeys = new Set(own.map((m) => m.basedOnSrdKey).filter((k) => k !== undefined));
    const limit = clamp(args.limit, 30, 100);
    const srdAll = await ctx.db
      .query('monsters')
      .withIndex('by_source', (q) => q.eq('source', 'srd'))
      .collect();
    const originals = new Map(srdAll.map((m) => [m.srdKey ?? '', m.name]));
    const key = (m: Doc<'monsters'>) => sortName(m, args.lang, isRenamed(m, originals));
    const byName = (a: Doc<'monsters'>, b: Doc<'monsters'>) => key(a).localeCompare(key(b));
    const mine = own.filter((m) => matches(m, args.search)).sort(byName);
    const srd =
      args.ownOnly === true ? [] : srdAll.filter((m) => matches(m, args.search)).sort(byName);
    const all = [
      ...mine.map((m) => ({ m, source: 'own' as const })),
      ...srd.map((m) => ({ m, source: 'srd' as const })),
    ];
    const items = await Promise.all(
      all.slice(0, limit).map(async ({ m, source }) => ({
        id: m._id as string,
        source,
        name: m.name,
        nameEn: m.nameEn ?? null,
        renamed: isRenamed(m, originals),
        type: m.type,
        cr: m.cr,
        ac: m.ac,
        hp: m.hp,
        inBestiary: source === 'srd' && m.srdKey !== undefined && copyKeys.has(m.srdKey),
        token: await monsterTokenView(ctx, m),
      })),
    );
    return { total: all.length, srdTotal: srdAll.length, items };
  },
});
