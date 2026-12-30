import { useQuery } from 'convex/react';
import { useEffect, useState } from 'react';
import { api } from '../../../../convex/_generated/api';
import { OWN_LABEL, SRD_LABEL, levelLabel } from '../../../content/catalog';
import { byPrimary, useTerms } from '../../../content/terms';
import { DualName } from '../../../ui/DualName';
import {
  ABILITY_KEYS,
  LIMITS,
  formatBonus,
  isAbilityKey,
  spellAttackBonus,
  spellSaveDc,
} from '../../../rules/sheet';
import { Icon } from '../../../ui/icons';
import ui from '../../../ui/ui.module.css';
import styles from '../personajes.module.css';
import { StepShell, toInt, type CharacterDoc } from '../shared';

export type SpellRef = { source: 'srd' | 'custom'; id: string; prepared: boolean };

type Chosen = SpellRef & { nameEs: string; nameEn: string | null; level: number };

type Props = {
  character: CharacterDoc;
  onSave: (data: {
    spellAbility?: string;
    slots: Record<string, number>;
    spells: SpellRef[];
  }) => Promise<void>;
  onBack: () => void;
};

function SpellSearch({
  chosen,
  onAdd,
}: {
  chosen: Chosen[];
  onAdd: (s: Omit<Chosen, 'prepared'>) => void;
}) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [level, setLevel] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(text), 200);
    return () => clearTimeout(t);
  }, [text]);
  const t = useTerms();
  const res = useQuery(api.catalog.listSpells, {
    // Solo se envía en inglés: el servidor ordena por ese nombre antes de recortar.
    ...(t.lang === 'en' ? { lang: t.lang } : {}),
    search: q || undefined,
    level: level === '' ? undefined : Number(level),
    limit: 30,
  });
  const has = (source: string, id: string) =>
    chosen.some((c) => c.source === source && c.id === id);

  return (
    <div className={styles.item}>
      <div className={styles.fields}>
        <label className={`${ui.field} ${styles.full}`}>
          Buscar conjuro
          <input
            type="search"
            className={ui.input}
            value={text}
            placeholder="Nombre en español o en inglés"
            autoComplete="off"
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <label className={ui.field}>
          Nivel
          <select className={ui.input} value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="">Todos</option>
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i} value={i}>
                {levelLabel(i)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {res === undefined ? (
        <p role="status" className={ui.meta}>
          Cargando…
        </p>
      ) : res.items.length === 0 ? (
        <p role="status" className={ui.text}>
          Sin resultados.
        </p>
      ) : (
        <ul className={styles.rows} aria-label="Resultados">
          {res.items.map((s) => (
            <li key={`${s.source}:${s.id}`} className={styles.found}>
              <span className={styles.spellName}>
                <DualName names={t.spell(s)} />{' '}
                <span className={ui.meta}>
                  {levelLabel(s.level)} · {s.source === 'srd' ? SRD_LABEL : OWN_LABEL}
                </span>
              </span>
              <button
                type="button"
                className={ui.btn}
                disabled={has(s.source, s.id)}
                aria-label={`Añadir ${t.spell(s).primary}`}
                onClick={() =>
                  onAdd({
                    source: s.source,
                    id: s.id,
                    nameEs: s.nameEs,
                    nameEn: s.nameEn,
                    level: s.level,
                  })
                }
              >
                {has(s.source, s.id) ? 'Añadido' : 'Añadir'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {res && res.total > res.items.length ? (
        <p className={ui.meta}>
          Mostrando {res.items.length} de {res.total}. Afina la búsqueda.
        </p>
      ) : null}
    </div>
  );
}

/** Paso 6 (opcional): característica de lanzamiento, espacios por nivel y conjuros del catálogo. */
export function Conjuros({ character, onSave, onBack }: Props) {
  const [ability, setAbility] = useState(character.spellAbility ?? '');
  const [slots, setSlots] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Array.from({ length: 9 }, (_, i) => [
        String(i + 1),
        String(character.slots[String(i + 1)]?.total ?? 0),
      ]),
    ),
  );
  const [chosen, setChosen] = useState<Chosen[]>(() =>
    character.spells.map((s) => ({
      source: s.source,
      id: s.id,
      nameEs: s.nameEs,
      nameEn: s.nameEn,
      level: s.level,
      prepared: s.prepared,
    })),
  );
  const [adding, setAdding] = useState(false);

  async function submit() {
    const totals: Record<string, number> = {};
    for (const [level, text] of Object.entries(slots)) {
      const n = toInt(text, `Espacios de nivel ${level}`);
      if (n < 0 || n > LIMITS.slotMax) {
        throw new Error(`Espacios de nivel ${level}: de 0 a ${LIMITS.slotMax}.`);
      }
      totals[level] = n;
    }
    await onSave({
      spellAbility: ability === '' ? undefined : ability,
      slots: totals,
      spells: chosen.map(({ source, id, prepared }) => ({ source, id, prepared })),
    });
  }

  const t = useTerms();
  const sorted = chosen
    .map((s) => ({ ...s, names: t.spell(s) }))
    .sort((a, b) => a.level - b.level || byPrimary(a.names, b.names));

  return (
    <StepShell
      title="Conjuros"
      intro="Opcional. Si tu personaje no lanza conjuros, sigue adelante."
      onSubmit={submit}
      onBack={onBack}
    >
      <label className={ui.field}>
        Característica de lanzamiento
        <select className={ui.input} value={ability} onChange={(e) => setAbility(e.target.value)}>
          <option value="">Ninguna</option>
          {ABILITY_KEYS.map((k) => (
            <option key={k} value={k}>
              {t.ability(k)}
            </option>
          ))}
        </select>
      </label>
      {isAbilityKey(ability) ? (
        <div className={styles.fields}>
          <div className={styles.stat}>
            <span>Bono de ataque</span>
            <b className={styles.num} aria-label="Bono de ataque de conjuros">
              {formatBonus(spellAttackBonus(character.abilities, ability, character.level))}
            </b>
          </div>
          <div className={styles.stat}>
            <span>{t.dc} de salvación</span>
            <b className={styles.num} aria-label={`${t.dc} de conjuros`}>
              {spellSaveDc(character.abilities, ability, character.level)}
            </b>
          </div>
        </div>
      ) : null}

      <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <legend className={ui.text} style={{ padding: 0, marginBottom: 'var(--space-2)' }}>
          Espacios de conjuro por nivel
        </legend>
        <div className={styles.slots}>
          {Object.entries(slots).map(([level, value]) => (
            <label key={level} className={ui.field}>
              {`Nivel ${level}`}
              <input
                className={ui.input}
                type="number"
                inputMode="numeric"
                min={0}
                max={LIMITS.slotMax}
                value={value}
                onChange={(e) => setSlots((s) => ({ ...s, [level]: e.target.value }))}
              />
            </label>
          ))}
        </div>
      </fieldset>

      <section className={ui.stack} aria-label="Conjuros del personaje">
        <h3 className={ui.text} style={{ margin: 0 }}>
          Conjuros ({chosen.length})
        </h3>
        {sorted.length === 0 ? <p className={ui.meta}>Aún no has añadido conjuros.</p> : null}
        <ul className={styles.rows}>
          {sorted.map((s) => (
            <li key={`${s.source}:${s.id}`} className={styles.found}>
              <span className={styles.spellName}>
                <DualName names={s.names} /> <span className={ui.meta}>{levelLabel(s.level)}</span>
              </span>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={s.prepared}
                  aria-label={`${s.names.primary}: preparado`}
                  onChange={(e) =>
                    setChosen((cs) =>
                      cs.map((c) =>
                        c.source === s.source && c.id === s.id
                          ? { ...c, prepared: e.target.checked }
                          : c,
                      ),
                    )
                  }
                />
                Preparado
              </label>
              <button
                type="button"
                className={`${ui.btn} ${ui.danger}`}
                aria-label={`Quitar ${s.names.primary}`}
                onClick={() =>
                  setChosen((cs) => cs.filter((c) => !(c.source === s.source && c.id === s.id)))
                }
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
        {adding ? (
          <>
            <SpellSearch
              chosen={chosen}
              onAdd={(s) => setChosen((cs) => [...cs, { ...s, prepared: s.level === 0 }])}
            />
            <button type="button" className={ui.btn} onClick={() => setAdding(false)}>
              Cerrar el buscador
            </button>
          </>
        ) : (
          <button
            type="button"
            className={ui.btn}
            disabled={chosen.length >= LIMITS.maxSpells}
            onClick={() => setAdding(true)}
          >
            <Icon name="plus" size={18} /> Añadir conjuro
          </button>
        )}
      </section>
    </StepShell>
  );
}
