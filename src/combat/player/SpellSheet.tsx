import { useQuery } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { availableCastLevels } from '../../../convex/rules/slots';
import { levelName, resolutionText } from '../../content/catalog';
import { spellValueLabel } from '../../content/phrases/catalog';
import { COMBAT_PHRASES, damageTypeName, useCombatPhrases } from '../../content/phrases/combat';
import { useTerms } from '../../content/terms';
import ui from '../../ui/ui.module.css';
import { useReactionChoice, type ReactionState } from '../reaction';
import { ReactionRow } from '../ReactionRow';
import type { SheetSpell, Sheet } from './model';
import styles from './player.module.css';
import { toFeet } from '../../content/distance';

type Props = {
  spell: SheetSpell;
  sheet: Sheet;
  /** Hay una salvación contra muerte pendiente: no se puede lanzar. */
  blocked: boolean;
  /** Mi reacción, con el combate en rondas (§6.11). */
  reaction: ReactionState | undefined;
  offTurn: boolean;
  onClose: () => void;
  /**
   * Lanza el conjuro con el espacio elegido (`castLevel`); `undefined` para los trucos.
   * `scalingEn`: el texto a nivel superior en inglés, si es lo que se está leyendo.
   */
  onCast: (
    spell: SheetSpell,
    castLevel: number | undefined,
    scalingEn: string | null | undefined,
    useReaction: boolean | undefined,
  ) => Promise<void>;
};

/** ¿El tiempo de lanzamiento (guardado en español, o escrito a mano) es una reacción? */
const isReactionTime = (time: string) => /^\s*(1\s+)?(reacci[oó]n|reaction)/i.test(time);

/** Hoja inferior con el detalle completo de un conjuro y "Lanzar" (DISENO §8). */
export function SpellSheet(props: Props) {
  const { spell, sheet, blocked, offTurn, onClose, onCast } = props;
  const reaction = offTurn || isReactionTime(spell.time) ? props.reaction : undefined;
  const reactionChoice = useReactionChoice(reaction);
  const full = useQuery(api.catalog.getSpell, { source: spell.source, id: spell.id });
  const levels = availableCastLevels(sheet.slots, spell.level);
  const [chosen, setChosen] = useState<number | null>(null);
  const level = chosen !== null && levels.includes(chosen) ? chosen : levels[0];
  const [busy, setBusy] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const noSlots = spell.level > 0 && levels.length === 0;
  const t = useTerms();
  const p = useCombatPhrases();
  const names = t.spell(spell);
  const resolution = resolutionText(spell.resolution, spell.saveAbility, t);
  // Texto en inglés del SRD (§9.3): solo se pide al abrir el conjuro y con ese ajuste.
  const wantsEn = t.lang === 'en' && spell.source === 'srd';
  const en = useQuery(api.catalog.spellTextEn, wantsEn ? { id: spell.id } : 'skip');
  // Mientras llega no se enseña el español; `null` = sin inglés, se ve lo guardado.
  const loadingEn = wantsEn && en === undefined;
  const d = loadingEn ? null : (en ?? full ?? null);
  // El encabezado va en el idioma del texto que acompaña.
  const higher = COMBAT_PHRASES[en ? 'en' : wantsEn ? 'es' : t.lang].higherLevelsHeading;

  // Lo guardado trae los valores fijos en español; lo escrito a mano pasa tal cual.
  const value = (stored: string | undefined) =>
    stored === undefined ? '…' : toFeet(en ? stored : spellValueLabel(stored, t.lang), t.lang);

  async function cast() {
    setBusy(true);
    try {
      const castLevel = spell.level > 0 ? level : undefined;
      await onCast(spell, castLevel, en?.scaling, reactionChoice.send);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className={styles.scrim} onClick={onClose} aria-hidden="true" />
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={names.primary}>
        <h3 className={styles.sheetTitle}>{names.primary}</h3>
        {names.secondary === null ? null : <p className={styles.meta}>{names.secondary}</p>}
        <p className={styles.meta}>
          {levelName(spell.level, t)} · {t.school(spell.school)}
        </p>
        <dl className={styles.kv}>
          <dt>{p.time}</dt>
          <dd>{value(d?.time ?? (t.lang === 'en' ? undefined : spell.time))}</dd>
          <dt>{p.range}</dt>
          <dd>{value(d?.range)}</dd>
          <dt>{p.duration}</dt>
          <dd>{value(d?.duration)}</dd>
          <dt>{p.concentration}</dt>
          <dd>{spell.concentration ? p.yes : p.no}</dd>
          {resolution ? (
            <>
              <dt>{p.resolutionLabel}</dt>
              <dd>{resolution}</dd>
            </>
          ) : null}
          {spell.damage ? (
            <>
              <dt>{p.damage}</dt>
              <dd>
                <b>{spell.damage}</b> {damageTypeName(t, spell.damageType ?? '')}
              </dd>
            </>
          ) : null}
        </dl>
        {d === null ? (
          <p role="status" className={styles.meta}>
            {p.loadingDetail}
          </p>
        ) : (
          <div className={styles.prose}>
            {toFeet(d.description, t.lang)
              .split('\n')
              .map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            {/* En el SRD la descripción ya termina con este texto. */}
            {d.scaling && !d.description.includes(d.scaling) ? (
              <p>
                <b>{higher}</b> {toFeet(d.scaling, t.lang)}
              </p>
            ) : null}
          </div>
        )}
        <p className={styles.meta}>{spell.source === 'srd' ? 'SRD 5.2.1' : p.own}</p>

        {spell.level > 0 && levels.length > 1 ? (
          <div className={styles.levels} role="group" aria-label={p.slotGroup}>
            {levels.map((l) => (
              <button
                key={l}
                type="button"
                className={ui.btn}
                aria-pressed={l === level}
                onClick={() => setChosen(l)}
              >
                {p.slotOfLevel(l)}
              </button>
            ))}
          </div>
        ) : null}
        {noSlots ? (
          <p className={ui.error} role="status" style={{ marginTop: 12 }}>
            {p.noSlots(spell.level)}
          </p>
        ) : null}
        {blocked ? (
          <p className={styles.block} role="status" style={{ marginTop: 12 }}>
            {p.blocked}
          </p>
        ) : null}
        {reaction !== undefined ? (
          <ReactionRow
            state={reaction}
            checked={reactionChoice.checked}
            onChange={reactionChoice.setChecked}
          />
        ) : null}
        <div className={styles.acts}>
          <button
            type="button"
            className={`${ui.btn} ${ui.primary}`}
            disabled={busy || blocked || noSlots || loadingEn}
            onClick={() => void cast()}
          >
            {p.cast(
              spell.level > 0 && level !== undefined && level > spell.level ? level : undefined,
            )}
          </button>
          <button ref={closeRef} type="button" className={ui.btn} onClick={onClose}>
            {p.close}
          </button>
        </div>
      </div>
    </>
  );
}

export type CastIds = { spellId?: Id<'spellsSrd'>; customSpellId?: Id<'spellsCustom'> };
export const spellIds = (s: SheetSpell): CastIds =>
  s.source === 'srd'
    ? { spellId: s.id as Id<'spellsSrd'> }
    : { customSpellId: s.id as Id<'spellsCustom'> };
