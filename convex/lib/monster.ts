import { v } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { monsterFeature, tokenValidator } from '../schema';
import { CR_VALUES, MONSTER_LIMITS as L } from '../rules/monsters';
import { instanceNameEn } from '../rules/encounterNames';
import { defaultMonsterToken } from '../rules/monsterToken';
import { normalizeDamage } from '../rules/sheet';
import { isHeroKey, isMonsterKey, isSwatchKey } from '../rules/tokens';
import { fail } from './access';
import { MAX_MONSTERS_PER_OWNER } from './limits';
import { buildSearchText, normalizeText } from './text';
import { assertValidUploadedToken, resolveToken } from './tokens';

/** Campos editables de un monstruo propio (T07). Los opcionales vacíos se quitan al guardar. */
export const monsterFieldArgs = {
  name: v.string(),
  ac: v.number(),
  hp: v.number(),
  hpFormula: v.optional(v.string()),
  type: v.optional(v.string()),
  size: v.optional(v.string()),
  alignment: v.optional(v.string()),
  speed: v.optional(v.string()),
  cr: v.optional(v.string()),
  xp: v.optional(v.number()),
  abilities: v.optional(
    v.object({
      str: v.number(),
      dex: v.number(),
      con: v.number(),
      int: v.number(),
      wis: v.number(),
      cha: v.number(),
    }),
  ),
  saves: v.optional(v.record(v.string(), v.number())),
  skills: v.optional(v.string()),
  resist: v.optional(v.array(v.string())),
  vuln: v.optional(v.array(v.string())),
  immune: v.optional(v.array(v.string())),
  condImmune: v.optional(v.array(v.string())),
  senses: v.optional(v.string()),
  languages: v.optional(v.string()),
  traits: v.optional(v.array(monsterFeature)),
  actions: v.optional(v.array(monsterFeature)),
  bonusActions: v.optional(v.array(monsterFeature)),
  reactions: v.optional(v.array(monsterFeature)),
  legendaryActions: v.optional(v.array(monsterFeature)),
  legendaryIntro: v.optional(v.string()),
  token: v.optional(tokenValidator),
};

export type RawMonsterInput = {
  name: string;
  ac: number;
  hp: number;
  hpFormula?: string;
  type?: string;
  size?: string;
  alignment?: string;
  speed?: string;
  cr?: string;
  xp?: number;
  abilities?: Doc<'monsters'>['abilities'];
  saves?: Record<string, number>;
  skills?: string;
  resist?: string[];
  vuln?: string[];
  immune?: string[];
  condImmune?: string[];
  senses?: string;
  languages?: string;
  traits?: Doc<'monsters'>['actions'];
  actions?: Doc<'monsters'>['actions'];
  bonusActions?: Doc<'monsters'>['actions'];
  reactions?: Doc<'monsters'>['actions'];
  legendaryActions?: Doc<'monsters'>['actions'];
  legendaryIntro?: string;
};

function int(value: number, label: string, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    return fail(`${label} debe ser un número entero entre ${min} y ${max}.`);
  }
  return value;
}

function text(
  value: string | undefined,
  label: string,
  max: number = L.shortTextMax,
): string | undefined {
  const s = value?.trim();
  if (s === undefined || s === '') return undefined;
  if (s.length > max) return fail(`${label} admite hasta ${max} letras.`);
  return s;
}

function list(value: string[] | undefined, label: string): string[] {
  if (value === undefined) return [];
  if (value.length > L.listMax) return fail(`${label}: como máximo ${L.listMax} elementos.`);
  return value
    .map((s) => s.trim())
    .filter((s) => s !== '')
    .map((s) => {
      if (s.length > L.listItemMax)
        return fail(`${label}: cada elemento admite hasta ${L.listItemMax} letras.`);
      return s;
    });
}

function dice(value: string, label: string): string {
  const d = normalizeDamage(value);
  if (d === null) return fail(`${label}: dados no válidos (por ejemplo 2d6+3).`);
  return d;
}

function features(items: RawMonsterInput['actions'], label: string) {
  if (items === undefined) return [];
  if (items.length > L.featuresMax) return fail(`${label}: como máximo ${L.featuresMax}.`);
  return items.map((f) => {
    const name = f.name.trim();
    if (name === '') return fail(`${label}: cada entrada necesita un nombre.`);
    if (name.length > L.featureNameMax) {
      return fail(`${label}: el nombre «${name.slice(0, 20)}…» es demasiado largo.`);
    }
    if (f.description.length > L.featureTextMax) {
      return fail(`${label}: la descripción de «${name}» es demasiado larga.`);
    }
    const out: Doc<'monsters'>['actions'][number] = { name, description: f.description.trim() };
    if (f.attackType !== undefined && f.attackType.trim() !== '')
      out.attackType = f.attackType.trim().slice(0, 30);
    if (f.bonus !== undefined) out.bonus = int(f.bonus, `El bonificador de «${name}»`, -10, 30);
    if (f.damage !== undefined && f.damage.trim() !== '') {
      out.damage = dice(f.damage, `Daño de «${name}»`);
    }
    if (f.damageType !== undefined && f.damageType.trim() !== '') {
      if (f.damageType.trim().length > 30)
        return fail(`El tipo de daño de «${name}» es muy largo.`);
      out.damageType = f.damageType.trim();
    }
    if (f.extraDamage !== undefined && f.extraDamage.length > 0) {
      if (f.extraDamage.length > 5) return fail(`«${name}» admite hasta 5 daños adicionales.`);
      out.extraDamage = f.extraDamage.map((e) => ({
        damage: dice(e.damage, `Daño adicional de «${name}»`),
        damageType: e.damageType.trim().slice(0, 30),
      }));
    }
    return out;
  });
}

/** Valida y normaliza los campos de un monstruo propio. Lanza `ConvexError` en español. */
export function parseMonsterInput(raw: RawMonsterInput) {
  const name = raw.name.trim();
  if (name === '') return fail('El monstruo necesita un nombre.');
  if (name.length > L.nameMax) return fail(`El nombre admite hasta ${L.nameMax} letras.`);
  const ac = int(raw.ac, 'La CA', L.acMin, L.acMax);
  const hp = int(raw.hp, 'Los PV', L.hpMin, L.hpMax);
  const cr = raw.cr === undefined ? '0' : raw.cr.trim();
  if (!(CR_VALUES as readonly string[]).includes(cr)) return fail('El VD no es válido.');
  const abilities = raw.abilities ?? { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  const checked = {} as typeof abilities;
  for (const k of ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const) {
    checked[k] = int(abilities[k], 'Cada característica', L.abilityMin, L.abilityMax);
  }
  const saves: Record<string, number> = {};
  for (const [k, val] of Object.entries(raw.saves ?? {})) {
    if (!(k in checked)) return fail('Salvación desconocida.');
    saves[k] = int(val, 'Cada salvación', -10, 30);
  }
  let xp: number | undefined;
  if (raw.xp !== undefined) xp = int(raw.xp, 'Los PX', 0, 1_000_000);
  let hpFormula: string | undefined;
  if (raw.hpFormula !== undefined && raw.hpFormula.trim() !== '') {
    hpFormula = dice(raw.hpFormula, 'La fórmula de PV');
  }
  return {
    name,
    ac,
    hp,
    hpFormula,
    type: text(raw.type, 'El tipo', 60) ?? 'Sin tipo',
    size: text(raw.size, 'El tamaño', 40),
    alignment: text(raw.alignment, 'El alineamiento', 60),
    speed: text(raw.speed, 'La velocidad') ?? '9 m',
    cr,
    xp,
    abilities: checked,
    saves,
    skills: text(raw.skills, 'Las habilidades'),
    resist: list(raw.resist, 'Resistencias'),
    vuln: list(raw.vuln, 'Vulnerabilidades'),
    immune: list(raw.immune, 'Inmunidades'),
    condImmune: list(raw.condImmune, 'Inmunidades a estados'),
    senses: text(raw.senses, 'Los sentidos'),
    languages: text(raw.languages, 'Los idiomas'),
    traits: features(raw.traits, 'Rasgos'),
    actions: features(raw.actions, 'Acciones'),
    bonusActions: features(raw.bonusActions, 'Acciones adicionales'),
    reactions: features(raw.reactions, 'Reacciones'),
    legendaryActions: features(raw.legendaryActions, 'Acciones legendarias'),
    legendaryIntro: text(raw.legendaryIntro, 'La introducción legendaria', L.featureTextMax),
  };
}

/** Token de monstruo: del pool (monstruos y héroes, §8) o imagen subida (≤ 5 MB, imagen). */
export async function validateMonsterToken(
  ctx: MutationCtx,
  token: NonNullable<Doc<'monsters'>['token']>,
) {
  if (token.kind === 'pool') {
    if (!isMonsterKey(token.key) && !isHeroKey(token.key)) return fail('Retrato desconocido.');
    if (!isSwatchKey(token.color)) return fail('Color de fondo desconocido.');
  } else {
    await assertValidUploadedToken(ctx, token.storageId);
  }
}

/** Cuántos monstruos propios tiene el usuario (hasta el máximo). */
export async function ownedMonsters(ctx: QueryCtx | MutationCtx, ownerId: Id<'users'>) {
  return await ctx.db
    .query('monsters')
    .withIndex('by_owner', (q) => q.eq('ownerId', ownerId))
    .take(MAX_MONSTERS_PER_OWNER + 1);
}

export function assertRoomInBestiary(count: number, adding = 1) {
  if (count + adding > MAX_MONSTERS_PER_OWNER) {
    return fail(`Tu bestiario ya tiene el máximo de ${MAX_MONSTERS_PER_OWNER} monstruos.`);
  }
}

/** Copia un monstruo del SRD al bestiario del usuario (editable, `basedOnSrdKey`). */
export async function copySrdMonster(
  ctx: MutationCtx,
  ownerId: Id<'users'>,
  srd: Doc<'monsters'>,
): Promise<Id<'monsters'>> {
  const owned = await ownedMonsters(ctx, ownerId);
  assertRoomInBestiary(owned.length);
  const { _id: _id1, _creationTime: _ct, srdKey, ownerId: _owner, source: _source, ...rest } = srd;
  void [_id1, _ct, _owner, _source];
  return await ctx.db.insert('monsters', {
    ...rest,
    ownerId,
    source: 'custom',
    basedOnSrdKey: srdKey,
    token: srd.token ?? defaultMonsterToken(srd.type, srd.name),
    searchText: buildSearchText(srd.name, srd.nameEn),
  });
}

/** Nombre original de los monstruos del SRD de los que se copiaron `monsters`, por `srdKey`. */
export async function originalNames(ctx: QueryCtx, monsters: Doc<'monsters'>[]) {
  const names = new Map<string, string>();
  for (const key of new Set(monsters.map((m) => m.basedOnSrdKey))) {
    if (key === undefined) continue;
    const srd = await ctx.db
      .query('monsters')
      .withIndex('by_srdKey', (q) => q.eq('srdKey', key))
      .first();
    if (srd !== null) names.set(key, srd.name);
  }
  return names;
}

/**
 * ¿Es una copia del SRD con el nombre cambiado? Entonces manda el escrito a mano, no el
 * inglés heredado de la copia (§9.3).
 */
export function isRenamed(m: Doc<'monsters'>, originals: Map<string, string>): boolean {
  const original = m.basedOnSrdKey === undefined ? undefined : originals.get(m.basedOnSrdKey);
  return original !== undefined && m.name !== original;
}

/**
 * El `nameEn` con el que entra un combatiente llamado `name` (§9.3): solo si viene de un
 * monstruo con inglés que no fue renombrado y conserva su nombre (con o sin letra).
 */
export async function combatantNameEn(
  ctx: QueryCtx,
  monsterId: Id<'monsters'> | undefined,
  name: string,
): Promise<string | undefined> {
  if (monsterId === undefined) return undefined;
  const monster = await ctx.db.get('monsters', monsterId);
  if (monster === null || isRenamed(monster, await originalNames(ctx, [monster]))) {
    return undefined;
  }
  return instanceNameEn(name, monster.name, monster.nameEn);
}

/** Nombre por el que se ordena una lista que se recorta. */
export const sortName = (m: Doc<'monsters'>, lang: 'es' | 'en' | undefined, renamed: boolean) =>
  normalizeText(lang === 'en' && !renamed ? (m.nameEn ?? m.name) : m.name);

/** Token a mostrar: el guardado o, si falta, el que toca por su tipo. */
export async function monsterTokenView(ctx: QueryCtx, m: Doc<'monsters'>) {
  return (await resolveToken(ctx, m.token)) ?? defaultMonsterToken(m.type, m.name);
}
