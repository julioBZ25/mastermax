import { ConvexError, v, type ObjectType } from 'convex/values';
import type { Doc } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { MSG, fail } from '../access';
import { spendSlot } from '../../rules/slots';
import {
  combatantsOf,
  loadActor,
  loadCombatant,
  requireActive,
  requireMasterOrOwner,
} from './access';

import { hasPending, orphanDependents, pendingWithout, pub } from './state';
import { CombatTx } from './tx';

export const castSpellArgs = {
  combatantId: v.id('combatants'),
  spellId: v.optional(v.id('spellsSrd')),
  customSpellId: v.optional(v.id('spellsCustom')),
  // Espacio de nivel superior (§6.8). Por defecto, el nivel del conjuro.
  castLevel: v.optional(v.number()),
  // Confirma que termina la concentración actual para empezar otra (§6.7).
  replaceConcentration: v.optional(v.boolean()),
};

type SpellInfo = Pick<
  Doc<'spellsSrd'>,
  | 'nameEs'
  | 'level'
  | 'concentration'
  | 'resolution'
  | 'saveAbility'
  | 'damage'
  | 'damageType'
  | 'scaling'
>;

export async function castSpellAction(ctx: MutationCtx, args: ObjectType<typeof castSpellArgs>) {
  const first = await ctx.db.get('combatants', args.combatantId);
  if (first === null) return fail(MSG.combatantNotFound);
  const actor = await loadActor(ctx, first.encounterId);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  await requireMasterOrOwner(ctx, actor, c);
  if ((args.spellId === undefined) === (args.customSpellId === undefined)) {
    return fail('Indica un conjuro.');
  }
  let spell: SpellInfo | null = null;
  if (args.spellId !== undefined) spell = await ctx.db.get('spellsSrd', args.spellId);
  else if (args.customSpellId !== undefined) {
    const custom = await ctx.db.get('spellsCustom', args.customSpellId);
    if (
      custom !== null &&
      custom.ownerId !== actor.userId &&
      custom.sharedCampaignId !== actor.encounter.campaignId
    ) {
      return fail('Conjuro no encontrado.');
    }
    spell = custom;
  }
  if (spell === null) return fail('Conjuro no encontrado.');
  if (c.kind === 'pc' && (c.hp === 0 || c.dead === true)) {
    return fail(`${c.name} no puede lanzar conjuros con 0 PV.`);
  }
  if (!actor.isMaster && hasPending(c, 'death')) {
    return fail('Antes debes tirar la salvación contra muerte.');
  }

  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  // Espacios: se gastan directamente en el personaje (§6.10). Los monstruos no gastan.
  let spent: number | null = null;
  if (c.kind === 'pc' && c.characterId !== undefined) {
    const ch = await ctx.db.get('characters', c.characterId);
    if (ch === null) return fail(MSG.characterNotFound);
    const r = spendSlot(ch.slots, spell.level, args.castLevel);
    if (!r.ok) return fail(r.error);
    spent = r.spent;
    if (r.spent !== null) await tx.patch('characters', ch._id, { slots: r.slots });
  } else if (args.castLevel !== undefined && args.castLevel < spell.level) {
    return fail(`El conjuro es de nivel ${spell.level}.`);
  }

  // Concentración: una sola a la vez; la nueva pide confirmar que termina la anterior.
  let replaced: string | undefined;
  if (spell.concentration) {
    if (c.concentration !== undefined && args.replaceConcentration !== true) {
      throw new ConvexError({
        code: 'replaceConcentration',
        current: c.concentration,
        message: `${c.name} ya se concentra en ${c.concentration}. Confirma para terminarla y lanzar ${spell.nameEs}.`,
      });
    }
    replaced = c.concentration;
    await tx.patch('combatants', c._id, {
      concentration: spell.nameEs,
      pending: pendingWithout(c.pending, (p) => p.kind === 'concentration'),
    });
    if (replaced !== undefined) {
      await orphanDependents(tx, c._id, await combatantsOf(ctx, c.encounterId));
    }
  }

  const level = spent ?? args.castLevel ?? spell.level;
  const levelText =
    spell.level > 0 && level > spell.level ? ` con un espacio de nivel ${level}` : '';
  const tail = replaced !== undefined ? ` Deja de concentrarse en ${replaced}.` : '';
  const eventId = await tx.log({
    type: 'spell_cast',
    subjectCombatantId: c._id,
    payload: {
      combatantId: c._id,
      spell: spell.nameEs,
      spellLevel: spell.level,
      castLevel: spell.level === 0 ? 0 : level,
      concentration: spell.concentration,
      replaced,
    },
    publicText: pub(c, `${c.name} lanza ${spell.nameEs}${levelText}.${tail}`),
    privateText: `${c.name} lanza ${spell.nameEs}${levelText}${spent === null ? '' : ` (gasta un espacio de nivel ${spent})`}.${tail}`,
  });
  return {
    eventId,
    castLevel: spell.level === 0 ? 0 : level,
    slotSpent: spent,
    concentration: spell.concentration,
    // El daño a niveles superiores lo indica el propio conjuro (texto libre del SRD).
    spell: {
      name: spell.nameEs,
      level: spell.level,
      resolution: spell.resolution,
      saveAbility: spell.saveAbility,
      damage: spell.damage,
      damageType: spell.damageType,
      scaling: spell.scaling,
    },
  };
}
