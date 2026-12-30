import { v } from 'convex/values';
import { keepD20, rollD20, validatePhysicalD20, type RollMode } from '../../rules/dice';
import { fail } from '../access';
import { rng } from './rng';
import { bi, type Bi } from './text';

export const rollSourceValidator = v.union(v.literal('app'), v.literal('physical'));
export const rollModeValidator = v.union(
  v.literal('normal'),
  v.literal('advantage'),
  v.literal('disadvantage'),
);

/** Cómo se obtiene un d20: dado de la app (el servidor lo genera) o físico (lo escribe el usuario). */
export const d20Args = {
  source: v.optional(rollSourceValidator),
  mode: v.optional(rollModeValidator),
  // Dado físico: el d20 crudo (dos con ventaja o desventaja).
  physical: v.optional(v.array(v.number())),
};

export type D20Input = {
  source?: 'app' | 'physical';
  mode?: RollMode;
  physical?: number[];
};

export type D20Result = {
  source: 'app' | 'physical';
  mode: RollMode;
  rolls: number[];
  kept: number;
};

/** Resuelve el d20 (§6.1, §10.4). Con `forceNormal` ignora ventaja/desventaja (salvaciones contra muerte). */
export function resolveD20(input: D20Input, forceNormal = false): D20Result {
  const source = input.source ?? 'app';
  const mode: RollMode = forceNormal ? 'normal' : (input.mode ?? 'normal');
  if (source === 'physical') {
    const rolls = input.physical ?? [];
    const err = validatePhysicalD20(mode, rolls);
    if (err !== null) return fail(err);
    return { source, mode, rolls: [...rolls], kept: keepD20(mode, rolls) };
  }
  const r = rollD20(rng, mode);
  return { source, mode, ...r };
}

/** "17" o "17 (ventaja: 17, 4)". */
export function describeD20(r: D20Result): Bi {
  if (r.mode === 'normal') return bi(String(r.kept), String(r.kept));
  const adv = r.mode === 'advantage';
  const rolls = r.rolls.join(', ');
  return bi(
    `${r.kept} (${adv ? 'ventaja' : 'desventaja'}: ${rolls})`,
    `${r.kept} (${adv ? 'Advantage' : 'Disadvantage'}: ${rolls})`,
  );
}

export const signed = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);
