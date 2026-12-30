import { useState } from 'react';
import { includesIncapacitated } from '../../../convex/rules/conditions';
import { feetFromMeters } from '../../content/distance';
import { GUIDE } from '../../content/guide';
import { useCombatPhrases } from '../../content/phrases/combat';
import { useTerms } from '../../content/terms';
import { useSettingsStore } from '../../store/settings';
import { GlossarySheet } from '../../ui/Glossary';
import ui from '../../ui/ui.module.css';
import type { Me, Sheet, TurnState } from './model';
import styles from './player.module.css';

type Props = { me: Me; sheet: Sheet | undefined; state: TurnState };

/** Tarjeta de guía (§9.5): qué puedo hacer ahora. Solo explica; no cambia nada. */
export function GuideCard({ me, sheet, state }: Props) {
  const guide = useSettingsStore((s) => s.guide);
  const collapsed = useSettingsStore((s) => s.guideCollapsed);
  const setCollapsed = useSettingsStore((s) => s.setGuideCollapsed);
  const [actions, setActions] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const { lang } = useTerms();
  const p = useCombatPhrases().guide;
  if (!guide) return null;

  const incapacitated = me.conditions.some((c) => includesIncapacitated(c.conditionKey));
  // Muerte, estable y 0 PV mandan; después, Incapacitado; al final, el turno.
  const kind =
    me.dead === true
      ? 'dead'
      : me.hp === 0
        ? me.stable
          ? 'stable'
          : 'dying'
        : incapacitated
          ? 'incapacitated'
          : state === 'setup'
            ? 'initiative'
            : state === 'mine'
              ? 'mine'
              : me.reactionUsed
                ? 'spent'
                : 'ready';

  // Agarrado o Apresado: velocidad 0.
  const held = me.conditions.some((c) => ['grappled', 'restrained'].includes(c.conditionKey));
  const move = held
    ? p.moveNone
    : p.moveText(sheet === undefined ? undefined : feetFromMeters(sheet.speed));
  const line = (text: string) => <p className={styles.guideText}>{text}</p>;
  const myTurn = kind === 'mine' && !collapsed;

  return (
    <section className={styles.guide} aria-label={p.title} data-guide={kind}>
      <button
        type="button"
        className={styles.guideHead}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed(!collapsed)}
      >
        {myTurn ? p.yourTurn : p.title}
        <span aria-hidden="true">{collapsed ? '▸' : '▾'}</span>
      </button>
      {collapsed ? null : (
        <div className={styles.guideBody}>
          {kind === 'mine' ? (
            <ul className={styles.guideList}>
              {[
                [p.move, move],
                [p.action, p.actionText],
                [p.bonus, p.bonusText],
              ].map(([name, text]) => (
                <li key={name}>
                  <b>{name}:</b> <span>{text}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {kind === 'ready' ? line(p.reactionReady) : null}
          {kind === 'spent' ? line(p.reactionSpent) : null}
          {kind === 'dying' ? line(p.dying) : null}
          {kind === 'stable' ? line(p.stable) : null}
          {kind === 'dead' ? line(p.dead) : null}
          {kind === 'incapacitated' ? (
            <>
              {line(p.incapacitated)}
              {state === 'mine' ? line(p.incapacitatedEnd) : null}
            </>
          ) : null}
          {kind === 'initiative' ? line(p.initiative) : null}
          <div className={styles.guideButtons}>
            {kind === 'mine' ? (
              <button
                type="button"
                className={ui.btn}
                aria-expanded={actions}
                onClick={() => setActions((v) => !v)}
              >
                {p.seeActions}
              </button>
            ) : null}
            <button type="button" className={ui.btn} onClick={(e) => setOpener(e.currentTarget)}>
              {p.glossary}
            </button>
          </div>
          {kind === 'mine' && actions ? (
            <ul className={styles.guideActions}>
              {GUIDE[lang].actions.map((a) => (
                <li key={a.name}>
                  <b>{a.name}.</b> <span>{a.text}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
      {opener ? <GlossarySheet opener={opener} onClose={() => setOpener(null)} /> : null}
    </section>
  );
}
