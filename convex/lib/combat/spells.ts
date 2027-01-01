import { ConvexError, v, type ObjectType } from 'convex/values';
import type { Doc } from '../../_generated/dataModel';
import type { MutationCtx } from '../../_generated/server';
import { MSG, fail } from '../access';
import { proposeOnSave, scaleSpellDamage, type Scaled } from '../../rules/area';
import { isAbilityKey, normalizeDamage } from '../../rules/sheet';
import { spendSlot } from '../../rules/slots';
import {
  combatantsOf,
  loadActor,
  loadCombatant,
  requireActive,
  requireMasterOrOwner,
} from './access';
import { MSG_OPEN, sheetSaveDc } from './area';
import { openEffectOf } from './areaAccess';
import { requireRounds, spendReaction } from './reaction';
import { hasPending, orphanDependents, pendingWithout, pub } from './state';
import { NOTHING, bi, joinBi, nameOf, spellBi } from './text';
import { CombatTx } from './tx';

export const castSpellArgs = {
  combatantId: v.id('combatants'),
  spellId: v.optional(v.id('spellsSrd')),
  customSpellId: v.optional(v.id('spellsCustom')),
  // Espacio de nivel superior (§6.8). Por defecto, el nivel del conjuro.
  castLevel: v.optional(v.number()),
  // Confirma que termina la concentración actual para empezar otra (§6.7).
  replaceConcentration: v.optional(v.boolean()),
  // Lanzado fuera de turno o como reacción: la gasta en el mismo evento (§6.11).
  useReaction: v.optional(v.boolean()),
};

type SpellInfo = Pick<
  Doc<'spellsSrd'>,
  | 'nameEs'
  | 'nameEn'
  | 'level'
  | 'concentration'
  | 'resolution'
  | 'saveAbility'
  | 'damage'
  | 'damageType'
  | 'scaling'
  | 'description'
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

  if (args.useReaction === true) requireRounds(actor);
  // §6.12: si va a pedir un efecto de área y ya hay uno, se avisa antes de gastar nada.
  const saveAbility = spell.saveAbility ?? '';
  const needsArea =
    spell.resolution === 'save' &&
    isAbilityKey(saveAbility) &&
    spell.damage !== undefined &&
    normalizeDamage(spell.damage) !== null;
  if (needsArea && (await openEffectOf(ctx, c.encounterId)) !== null) return fail(MSG_OPEN);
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
      const current = await spellBi(ctx, c, c.concentration);
      throw new ConvexError({
        code: 'replaceConcentration',
        current: c.concentration,
        currentEn: current.en,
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
  const upcast = spell.level > 0 && level > spell.level;
  const who = nameOf(c);
  const spellEn = spell.nameEn ?? null;
  const cast = bi(
    `${who.es} lanza ${spell.nameEs}${upcast ? ` con un espacio de nivel ${level}` : ''}`,
    `${who.en} casts ${spellEn ?? spell.nameEs}${upcast ? ` using a level ${level} spell slot` : ''}`,
  );
  let tail = NOTHING;
  if (replaced !== undefined) {
    const old = await spellBi(ctx, c, replaced);
    tail = bi(
      ` Deja de concentrarse en ${old.es}.`,
      ` ${who.en} stops concentrating on ${old.en}.`,
    );
  }
  const dot = bi('.', '.');
  const slotNote =
    spent === null
      ? NOTHING
      : bi(` (gasta un espacio de nivel ${spent})`, ` (expends a level ${spent} spell slot)`);
  const reaction = args.useReaction === true ? await spendReaction(tx, c) : NOTHING;
  const eventId = await tx.log({
    type: 'spell_cast',
    subjectCombatantId: c._id,
    payload: {
      combatantId: c._id,
      spell: spell.nameEs,
      spellEn,
      spellLevel: spell.level,
      castLevel: spell.level === 0 ? 0 : level,
      concentration: spell.concentration,
      replaced,
    },
    // La reacción de un monstruo no sale en el registro público (§6.11).
    publicText: pub(c, joinBi([cast, dot, tail, c.kind === 'pc' ? reaction : NOTHING])),
    privateText: joinBi([cast, slotNote, dot, tail, reaction]),
  });
  // §6.12: los dados salen ya sumados si el texto del nivel superior se entiende.
  let scaled: Scaled | null = null;
  if (spell.damage !== undefined && normalizeDamage(spell.damage) !== null) {
    let characterLevel: number | undefined;
    if (spell.level === 0 && c.characterId !== undefined) {
      characterLevel = (await ctx.db.get('characters', c.characterId))?.level;
    }
    scaled = scaleSpellDamage({
      damage: spell.damage,
      level: spell.level,
      slotLevel: level,
      characterLevel,
      scaling: spell.scaling,
    });
  }
  const area = needsArea
    ? {
        dc: await sheetSaveDc(ctx, c),
        saveAbility,
        onSave: proposeOnSave(spell.description),
      }
    : null;

  return {
    eventId,
    area,
    damageFormula: scaled?.formula ?? null,
    damageScaled: scaled === null ? null : scaled.scaled,
    castLevel: spell.level === 0 ? 0 : level,
    slotSpent: spent,
    concentration: spell.concentration,
    // El daño a niveles superiores lo indica el propio conjuro (texto libre del SRD).
    spell: {
      name: spell.nameEs,
      nameEn: spellEn,
      level: spell.level,
      resolution: spell.resolution,
      saveAbility: spell.saveAbility,
      damage: spell.damage,
      damageType: spell.damageType,
      scaling: spell.scaling,
    },
  };
}

/* ------------------------------------------------------------------ */
/* setSlotUsed: gastar o recuperar un espacio a mano (T11, §2, §6.8)   */
/* ------------------------------------------------------------------ */

export const setSlotUsedArgs = {
  combatantId: v.id('combatants'),
  level: v.number(),
  // `true` gasta un espacio de ese nivel; `false` recupera uno.
  used: v.boolean(),
};

export async function setSlotUsedAction(
  ctx: MutationCtx,
  args: ObjectType<typeof setSlotUsedArgs>,
) {
  const first = await ctx.db.get('combatants', args.combatantId);
  if (first === null) return fail(MSG.combatantNotFound);
  const actor = await loadActor(ctx, first.encounterId);
  requireActive(actor);
  const c = await loadCombatant(ctx, actor, args.combatantId);
  await requireMasterOrOwner(ctx, actor, c);
  if (c.kind !== 'pc' || c.characterId === undefined) {
    return fail('Solo los personajes tienen espacios de conjuro.');
  }
  if (!Number.isInteger(args.level) || args.level < 1 || args.level > 9) {
    return fail('El nivel del espacio debe ser un entero entre 1 y 9.');
  }
  const ch = await ctx.db.get('characters', c.characterId);
  if (ch === null) return fail(MSG.characterNotFound);
  const slot = ch.slots[String(args.level)];
  if (slot === undefined) return fail(`No tienes espacios de nivel ${args.level}.`);
  if (args.used && slot.used >= slot.total) {
    return fail(`No quedan espacios de nivel ${args.level}.`);
  }
  if (!args.used && slot.used <= 0) {
    return fail(`Ya tienes todos los espacios de nivel ${args.level}.`);
  }
  const used = slot.used + (args.used ? 1 : -1);
  const tx = new CombatTx(ctx, actor.encounter, actor.userId);
  await tx.patch('characters', ch._id, {
    slots: { ...ch.slots, [String(args.level)]: { total: slot.total, used } },
  });
  const who = nameOf(c);
  const text = args.used
    ? bi(
        `${who.es} gasta un espacio de nivel ${args.level}.`,
        `${who.en} expends a level ${args.level} spell slot.`,
      )
    : bi(
        `${who.es} recupera un espacio de nivel ${args.level}.`,
        `${who.en} recovers a level ${args.level} spell slot.`,
      );
  const eventId = await tx.log({
    type: 'slot_changed',
    subjectCombatantId: c._id,
    payload: { combatantId: c._id, level: args.level, used },
    publicText: pub(c, text),
    privateText: bi(
      `${text.es} (${slot.total - used} de ${slot.total} disponibles).`,
      `${text.en.slice(0, -1)} (${slot.total - used} of ${slot.total} available).`,
    ),
  });
  return { eventId, level: args.level, used, total: slot.total };
}
