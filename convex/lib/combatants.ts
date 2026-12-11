import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { MSG, fail } from './access';

/** Instantánea con la que entra un combatiente (PJ copiado de su hoja, o monstruo). */
export type CombatantBase = {
  name: string;
  hp: number;
  hpMax: number;
  hpTemp: number;
  ac: number;
  initMod: number;
  deathSaves?: Doc<'characters'>['deathSaves'];
  token?: Doc<'combatants'>['token'];
};

export type CombatantSource = {
  kind: 'pc' | 'monster';
  characterId?: Id<'characters'>;
  monsterId?: Id<'monsters'>;
  // Para monstruos sin ficha de bestiario.
  name?: string;
  hp?: number;
  ac?: number;
};

/** Copia de un personaje de la campaña (T07, T08). */
export function pcSnapshot(character: Doc<'characters'>): CombatantBase {
  return {
    name: character.name,
    hp: character.hp,
    hpMax: character.hpMax,
    hpTemp: character.hpTemp,
    ac: character.ac,
    initMod: character.initMod,
    deathSaves: character.deathSaves,
    token: character.token,
  };
}

/** Valida y copia el origen de un combatiente añadido a mano. */
export async function snapshotFor(
  ctx: MutationCtx,
  userId: Id<'users'>,
  campaignId: Id<'campaigns'>,
  args: CombatantSource,
): Promise<CombatantBase> {
  if (args.kind === 'pc') {
    if (args.characterId === undefined) return fail('Falta el personaje.');
    const linked = await ctx.db
      .query('campaignCharacters')
      .withIndex('by_campaign', (q) => q.eq('campaignId', campaignId))
      .collect();
    if (!linked.some((l) => l.characterId === args.characterId)) {
      return fail('Ese personaje no pertenece a la campaña.');
    }
    const character = await ctx.db.get('characters', args.characterId);
    if (character === null) return fail(MSG.characterNotFound);
    return pcSnapshot(character);
  }
  if (args.monsterId !== undefined) {
    const monster = await ctx.db.get('monsters', args.monsterId);
    if (monster === null || (monster.source === 'custom' && monster.ownerId !== userId)) {
      return fail('Monstruo no encontrado.');
    }
    return {
      name: args.name?.trim() || monster.name,
      hp: monster.hp,
      hpMax: monster.hp,
      hpTemp: 0,
      ac: monster.ac,
      initMod: monster.initiative ?? Math.floor((monster.abilities.dex - 10) / 2),
      token: monster.token,
    };
  }
  if (!args.name?.trim() || args.hp === undefined || args.ac === undefined) {
    return fail('Faltan el nombre, los PV o la CA del monstruo.');
  }
  if (args.hp < 1) return fail('Los PV deben ser al menos 1.');
  return {
    name: args.name.trim(),
    hp: args.hp,
    hpMax: args.hp,
    hpTemp: 0,
    ac: args.ac,
    initMod: 0,
  };
}
