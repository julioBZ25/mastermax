import type { Doc, Id } from '../../_generated/dataModel';
import type { QueryCtx } from '../../_generated/server';
import { ownsCombatant } from './access';
import { openEffectOf } from './areaAccess';

/**
 * Lo que cada uno ve del efecto de área abierto (§6.12, §7). Se construye CAMPO A CAMPO: un
 * jugador nunca recibe el documento. De lo ajeno solo sabe el estado ("Supera" o "Falla"); los
 * ocultos no existen (ni en la cuenta); el nombre y el daño de una acción de monstruo no le
 * llegan.
 */

type Viewer = { isMaster: boolean; userId: Id<'users'> };

async function areaView(ctx: QueryCtx, effect: Doc<'areaEffects'>, viewer: Viewer) {
  const caster = await ctx.db.get('combatants', effect.casterId);
  const owns = async (c: Doc<'combatants'>) =>
    !viewer.isMaster && (await ownsCombatant(ctx, c, viewer.userId));
  const casterIsMine = caster !== null && (await owns(caster));
  const canManage = viewer.isMaster || casterIsMine;

  const targets = [];
  for (const t of effect.targets) {
    const c = await ctx.db.get('combatants', t.combatantId);
    if (c === null || (!viewer.isMaster && c.hidden)) continue;
    const isMine = await owns(c);
    // Quien no lanzó solo recibe lo suyo.
    if (!canManage && !isMine) continue;
    // Uno pendiente que se retiró o murió se salta: no se espera su tirada.
    const out = c.retired === true || c.dead === true || (c.kind === 'monster' && c.defeated);
    if (out && t.status === 'pending') continue;
    const roll =
      (viewer.isMaster || isMine) && t.status !== 'pending'
        ? { d20: t.d20, bonus: t.bonus, total: t.total, autoFail: t.autoFail }
        : undefined;
    targets.push({
      combatantId: c._id,
      status: t.status,
      isMine,
      ...(roll === undefined ? {} : { roll }),
    });
  }
  // Un jugador que no lanzó ni está afectado no ve nada.
  if (!canManage && targets.length === 0) return null;

  const casterShown = caster !== null && (viewer.isMaster || !caster.hidden);
  const secret = caster === null || caster.kind === 'monster';
  const showName = viewer.isMaster || (!secret && casterShown);
  return {
    _id: effect._id,
    canManage,
    name: showName ? effect.nameEs : null,
    nameEn: showName ? (effect.nameEn ?? null) : null,
    casterId: casterShown ? effect.casterId : null,
    saveAbility: effect.saveAbility,
    // Como en las salvaciones pendientes, quien tira ve la CD.
    dc: effect.dc as number | null,
    damage: canManage
      ? {
          formula: effect.formula,
          total: effect.total,
          damageType: effect.damageType ?? null,
          onSave: effect.onSave,
        }
      : null,
    targets,
  };
}

export async function openAreaView(ctx: QueryCtx, encounterId: Id<'encounters'>, viewer: Viewer) {
  const effect = await openEffectOf(ctx, encounterId);
  return effect === null ? null : await areaView(ctx, effect, viewer);
}
