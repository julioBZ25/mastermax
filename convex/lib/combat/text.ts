import type { Doc } from '../../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../../_generated/server';
import { CUSTOM_CONDITION_KEY, conditionName } from '../../rules/conditions';

/**
 * Texto del registro en los dos idiomas (ESPECIFICACION §9.3). Cada suceso se redacta como un
 * `Bi`: olvidar un idioma no compila, y las reglas de ocultación (§7) se aplican una sola vez,
 * al `Bi` entero.
 */
export type Bi = { readonly es: string; readonly en: string };

export const bi = (es: string, en: string): Bi => ({ es, en });

export const NOTHING: Bi = bi('', '');

export const joinBi = (parts: readonly Bi[], sep = ''): Bi =>
  bi(parts.map((p) => p.es).join(sep), parts.map((p) => p.en).join(sep));

/** Nombre de un combatiente en cada idioma. Sin `nameEn` (PJ, renombrado, antiguo), el que hay. */
export const nameOf = (c: { name: string; nameEn?: string }): Bi => bi(c.name, c.nameEn ?? c.name);

/** Pares de `data/srd/conditions.json` (un test los compara con `src/content/terms.ts`). */
export const CONDITION_NAMES_EN: Readonly<Record<string, string>> = {
  blinded: 'Blinded',
  charmed: 'Charmed',
  deafened: 'Deafened',
  exhaustion: 'Exhaustion',
  frightened: 'Frightened',
  grappled: 'Grappled',
  incapacitated: 'Incapacitated',
  invisible: 'Invisible',
  paralyzed: 'Paralyzed',
  petrified: 'Petrified',
  poisoned: 'Poisoned',
  prone: 'Prone',
  restrained: 'Restrained',
  stunned: 'Stunned',
  unconscious: 'Unconscious',
};

/** Nombre de un estado. Los escritos a mano van tal cual. */
export function conditionBi(key: string, custom?: { name: string }): Bi {
  const es = conditionName(key, custom);
  if (key === CUSTOM_CONDITION_KEY) return bi(es, custom?.name ?? 'Condition');
  return bi(es, CONDITION_NAMES_EN[key] ?? es);
}

const DAMAGE_TYPES_EN: Readonly<Record<string, string>> = {
  ácido: 'Acid',
  contundente: 'Bludgeoning',
  cortante: 'Slashing',
  frío: 'Cold',
  fuego: 'Fire',
  fuerza: 'Force',
  necrótico: 'Necrotic',
  perforante: 'Piercing',
  psíquico: 'Psychic',
  radiante: 'Radiant',
  rayo: 'Lightning',
  relámpago: 'Lightning',
  trueno: 'Thunder',
  veneno: 'Poison',
};

/** " Slashing" (va delante de "damage"), "" sin tipo. Un tipo desconocido va tal cual. */
export function damageTypeEn(type?: string): string {
  const t = type?.trim() ?? '';
  if (t === '') return '';
  return ` ${DAMAGE_TYPES_EN[t.toLowerCase()] ?? t}`;
}

export const ABILITY_BI: Readonly<Record<string, Bi>> = {
  str: bi('Fuerza', 'Strength'),
  dex: bi('Destreza', 'Dexterity'),
  con: bi('Constitución', 'Constitution'),
  int: bi('Inteligencia', 'Intelligence'),
  wis: bi('Sabiduría', 'Wisdom'),
  cha: bi('Carisma', 'Charisma'),
};

export const SOURCE_BI = {
  app: bi('dado de la app', 'app die'),
  physical: bi('dado físico', 'physical die'),
} as const;

/** "1 fallo", "2 failures"… */
export const countBi = (n: number, one: Bi, many: Bi): Bi => {
  const word = n === 1 ? one : many;
  return bi(`${n} ${word.es}`, `${n} ${word.en}`);
};

export const successesBi = (n: number) =>
  countBi(n, bi('éxito', 'success'), bi('éxitos', 'successes'));
export const failuresBi = (n: number) =>
  countBi(n, bi('fallo', 'failure'), bi('fallos', 'failures'));

/**
 * El nombre en inglés de un conjuro que solo se conoce por su nombre en español (la
 * concentración se guarda así). Primero se busca en el suceso con el que se lanzó y después en
 * la hoja del personaje. `null` si no se puede saber.
 */
export async function spellNameEn(
  ctx: QueryCtx | MutationCtx,
  combatant: Doc<'combatants'>,
  nameEs: string,
): Promise<string | null> {
  const events = ctx.db
    .query('events')
    .withIndex('by_subject', (q) => q.eq('subjectCombatantId', combatant._id))
    .order('desc');
  let seen = 0;
  for await (const e of events) {
    if (++seen > 200) break;
    if (e.type !== 'spell_cast') continue;
    const payload = e.payload as { spell?: string; spellEn?: string | null };
    if (payload.spell === nameEs && payload.spellEn !== undefined) return payload.spellEn;
  }
  if (combatant.characterId === undefined) return null;
  const characterId = combatant.characterId;
  const links = await ctx.db
    .query('characterSpells')
    .withIndex('by_character', (q) => q.eq('characterId', characterId))
    .take(200);
  for (const link of links) {
    const spell =
      link.spellId !== undefined
        ? await ctx.db.get('spellsSrd', link.spellId)
        : link.customSpellId !== undefined
          ? await ctx.db.get('spellsCustom', link.customSpellId)
          : null;
    if (spell !== null && spell.nameEs === nameEs) return spell.nameEn ?? null;
  }
  return null;
}

export async function spellBi(
  ctx: QueryCtx | MutationCtx,
  combatant: Doc<'combatants'>,
  nameEs: string,
): Promise<Bi> {
  return bi(nameEs, (await spellNameEn(ctx, combatant, nameEs)) ?? nameEs);
}
