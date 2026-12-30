import { useId, useState } from 'react';
import { DAMAGE_TYPES, LIMITS, normalizeDamage } from '../../../rules/sheet';
import { useTerms } from '../../../content/terms';
import { Icon } from '../../../ui/icons';
import { SelectOrOther } from '../../../ui/SelectOrOther';
import ui from '../../../ui/ui.module.css';
import styles from '../personajes.module.css';
import { StepShell, toInt, type CharacterDoc } from '../shared';

export type AttackData = {
  name: string;
  bonus: number;
  damage: string;
  damageType: string;
  note?: string;
};

type Row = {
  key: number;
  name: string;
  bonus: string;
  damage: string;
  damageType: string;
  note: string;
};

type Props = {
  character: CharacterDoc;
  onSave: (attacks: AttackData[]) => Promise<void>;
  onBack: () => void;
};

const blank = (key: number): Row => ({
  key,
  name: '',
  bonus: '0',
  damage: '1d8',
  damageType: 'cortante',
  note: '',
});

/** Paso 5: lista de ataques (nombre, bono, dados de daño, tipo y nota). */
export function Ataques({ character, onSave, onBack }: Props) {
  const [rows, setRows] = useState<Row[]>(() =>
    character.attacks.map((a, i) => ({
      key: i,
      name: a.name,
      bonus: String(a.bonus),
      damage: a.damage,
      damageType: a.damageType,
      note: a.note ?? '',
    })),
  );
  const [nextKey, setNextKey] = useState(rows.length);
  const id = useId();
  const t = useTerms();

  const setRow = (key: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function submit() {
    const attacks = rows.map((r, i) => {
      const label = r.name.trim() || `Ataque ${i + 1}`;
      if (r.name.trim() === '') throw new Error(`${label}: falta el nombre.`);
      if (normalizeDamage(r.damage) === null) {
        throw new Error(`${label}: el daño debe ser como 1d8+3 o 2d6.`);
      }
      if (r.damageType.trim() === '') throw new Error(`${label}: escribe el tipo de daño.`);
      return {
        name: r.name.trim(),
        bonus: toInt(r.bonus, `${label}, bono`),
        damage: r.damage,
        damageType: r.damageType.trim(),
        note: r.note.trim() || undefined,
      };
    });
    await onSave(attacks);
  }

  return (
    <StepShell
      title="Ataques"
      intro="Armas y ataques que usarás en combate. Puedes dejarlo vacío y volver luego."
      onSubmit={submit}
      onBack={onBack}
    >
      {rows.length === 0 ? <p className={ui.text}>Aún no hay ataques.</p> : null}
      <ul className={styles.rows}>
        {rows.map((r, i) => {
          const titleId = `${id}-${r.key}-titulo`;
          const bonusId = `${id}-${r.key}-bono`;
          const damageId = `${id}-${r.key}-dano`;
          return (
            <li key={r.key}>
              <div role="group" aria-labelledby={titleId} className={styles.item}>
                <h3 id={titleId} className={ui.text} style={{ margin: 0 }}>
                  Ataque {i + 1}
                </h3>
                <div className={styles.fields}>
                  <label className={`${ui.field} ${styles.full}`}>
                    Nombre
                    <input
                      className={ui.input}
                      value={r.name}
                      maxLength={LIMITS.textMax}
                      autoComplete="off"
                      onChange={(e) => setRow(r.key, { name: e.target.value })}
                    />
                  </label>
                  <div className={ui.field}>
                    <label htmlFor={bonusId}>Bono de ataque</label>
                    <input
                      id={bonusId}
                      aria-describedby={`${bonusId}-ayuda`}
                      className={ui.input}
                      type="number"
                      inputMode="numeric"
                      value={r.bonus}
                      onChange={(e) => setRow(r.key, { bonus: e.target.value })}
                    />
                    <p id={`${bonusId}-ayuda`} className={ui.meta}>
                      Lo que sumas al d20 para acertar: característica +{' '}
                      {t.lang === 'en' ? t.proficiencyBonus : 'competencia'}.
                    </p>
                  </div>
                  <div className={ui.field}>
                    <label htmlFor={damageId}>Daño</label>
                    <input
                      id={damageId}
                      aria-describedby={`${damageId}-ayuda`}
                      className={ui.input}
                      value={r.damage}
                      placeholder="1d8+3"
                      autoCapitalize="none"
                      autoComplete="off"
                      spellCheck={false}
                      aria-invalid={normalizeDamage(r.damage) === null}
                      onChange={(e) => setRow(r.key, { damage: e.target.value })}
                    />
                    <p id={`${damageId}-ayuda`} className={ui.meta}>
                      Dados + característica, sin{' '}
                      {t.lang === 'en' ? `el ${t.proficiencyBonus}` : 'la competencia'}. Ej.: 1d8+3.
                    </p>
                  </div>
                  <SelectOrOther
                    label="Tipo de daño"
                    otherLabel="Escribe el tipo de daño"
                    otherOptionLabel="Otro…"
                    ignoreCase
                    options={DAMAGE_TYPES}
                    labelOf={t.damageType}
                    value={r.damageType}
                    maxLength={LIMITS.textMax}
                    className={styles.full}
                    otherClassName={styles.full}
                    onChange={(damageType) => setRow(r.key, { damageType })}
                  />
                  <label className={`${ui.field} ${styles.full}`}>
                    Nota
                    <input
                      className={ui.input}
                      value={r.note}
                      maxLength={LIMITS.noteMax}
                      placeholder="Opcional: ataque furtivo, alcance…"
                      autoComplete="off"
                      onChange={(e) => setRow(r.key, { note: e.target.value })}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.danger}`}
                  onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                >
                  Quitar ataque {i + 1}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className={ui.btn}
        disabled={rows.length >= LIMITS.maxAttacks}
        onClick={() => {
          setRows((rs) => [...rs, blank(nextKey)]);
          setNextKey(nextKey + 1);
        }}
      >
        <Icon name="plus" size={18} /> Añadir ataque
      </button>
    </StepShell>
  );
}
