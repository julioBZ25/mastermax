import { useQuery } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { availableCastLevels } from '../../../convex/rules/slots';
import { levelLabel, resolutionText } from '../../content/catalog';
import { useTerms } from '../../content/terms';
import ui from '../../ui/ui.module.css';
import type { SheetSpell, Sheet } from './model';
import styles from './player.module.css';

type Props = {
  spell: SheetSpell;
  sheet: Sheet;
  /** Hay una salvación contra muerte pendiente: no se puede lanzar. */
  blocked: boolean;
  onClose: () => void;
  /** Lanza el conjuro con el espacio elegido (`castLevel`); `undefined` para los trucos. */
  onCast: (spell: SheetSpell, castLevel: number | undefined) => Promise<void>;
};

/** Hoja inferior con el detalle completo de un conjuro y "Lanzar" (DISENO §8). */
export function SpellSheet({ spell, sheet, blocked, onClose, onCast }: Props) {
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
  const names = t.spell(spell);
  const resolution = resolutionText(spell.resolution, spell.saveAbility, t);
  const d = full ?? null;

  async function cast() {
    setBusy(true);
    try {
      await onCast(spell, spell.level > 0 ? level : undefined);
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
          {levelLabel(spell.level)} · {t.school(spell.school)}
        </p>
        <dl className={styles.kv}>
          <dt>Tiempo</dt>
          <dd>{d?.time ?? spell.time}</dd>
          <dt>Alcance</dt>
          <dd>{d?.range ?? '…'}</dd>
          <dt>Duración</dt>
          <dd>{d?.duration ?? '…'}</dd>
          <dt>Concentración</dt>
          <dd>{spell.concentration ? 'Sí' : 'No'}</dd>
          {resolution ? (
            <>
              <dt>Resolución</dt>
              <dd>{resolution}</dd>
            </>
          ) : null}
          {spell.damage ? (
            <>
              <dt>Daño</dt>
              <dd>
                <b>{spell.damage}</b> {t.damageType(spell.damageType ?? '')}
              </dd>
            </>
          ) : null}
        </dl>
        {d === null ? (
          <p role="status" className={styles.meta}>
            Cargando el detalle…
          </p>
        ) : (
          <div className={styles.prose}>
            {d.description.split('\n').map((p, i) => (
              <p key={i}>{p}</p>
            ))}
            {/* En el SRD la descripción ya termina con este texto. */}
            {d.scaling && !d.description.includes(d.scaling) ? (
              <p>
                <b>A nivel superior.</b> {d.scaling}
              </p>
            ) : null}
          </div>
        )}
        <p className={styles.meta}>{spell.source === 'srd' ? 'SRD 5.2.1' : 'Propio'}</p>

        {spell.level > 0 && levels.length > 1 ? (
          <div className={styles.levels} role="group" aria-label="Espacio de conjuro">
            {levels.map((l) => (
              <button
                key={l}
                type="button"
                className={ui.btn}
                aria-pressed={l === level}
                onClick={() => setChosen(l)}
              >
                Espacio de nivel {l}
              </button>
            ))}
          </div>
        ) : null}
        {noSlots ? (
          <p className={ui.error} role="status" style={{ marginTop: 12 }}>
            No te quedan espacios de nivel {spell.level} ni superior.
          </p>
        ) : null}
        {blocked ? (
          <p className={styles.block} role="status" style={{ marginTop: 12 }}>
            Antes de hacer otra cosa, tira tu salvación contra muerte.
          </p>
        ) : null}
        <div className={styles.acts}>
          <button
            type="button"
            className={`${ui.btn} ${ui.primary}`}
            disabled={busy || blocked || noSlots}
            onClick={() => void cast()}
          >
            Lanzar
            {spell.level > 0 && level !== undefined && level > spell.level
              ? ` (nivel ${level})`
              : ''}
          </button>
          <button ref={closeRef} type="button" className={ui.btn} onClick={onClose}>
            Cerrar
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
