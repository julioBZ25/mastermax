import { useId, useState } from 'react';
import { DAMAGE_TYPES, LIMITS, normalizeDamage } from '../../../rules/sheet';
import { useCharacterPhrases } from '../../../content/phrases/characters';
import { useTerms } from '../../../content/terms';
import { HelpLabels } from '../../../ui/Glossary';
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
  const p = useCharacterPhrases();

  const setRow = (key: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function submit() {
    const attacks = rows.map((r, i) => {
      const label = r.name.trim() || p.attackN(i + 1);
      if (r.name.trim() === '') throw new Error(p.missingName(label));
      if (normalizeDamage(r.damage) === null) {
        throw new Error(p.badDamage(label));
      }
      if (r.damageType.trim() === '') throw new Error(p.missingDamageType(label));
      return {
        name: r.name.trim(),
        bonus: toInt(r.bonus, p.attackBonusValue(label), p),
        damage: r.damage,
        damageType: r.damageType.trim(),
        note: r.note.trim() || undefined,
      };
    });
    await onSave(attacks);
  }

  return (
    <StepShell title={p.stepTitles[4]!} intro={p.attacksIntro} onSubmit={submit} onBack={onBack}>
      {rows.length === 0 ? <p className={ui.text}>{p.noAttacksYet}</p> : null}
      {rows.length > 0 ? (
        <HelpLabels
          items={[
            ['attackBonus', p.attackBonusField],
            ['damageDice', p.damageField],
          ]}
        />
      ) : null}
      <ul className={styles.rows}>
        {rows.map((r, i) => {
          const titleId = `${id}-${r.key}-titulo`;
          const bonusId = `${id}-${r.key}-bono`;
          const damageId = `${id}-${r.key}-dano`;
          return (
            <li key={r.key}>
              <div role="group" aria-labelledby={titleId} className={styles.item}>
                <h3 id={titleId} className={ui.text} style={{ margin: 0 }}>
                  {p.attackN(i + 1)}
                </h3>
                <div className={styles.fields}>
                  <label className={`${ui.field} ${styles.full}`}>
                    {p.name}
                    <input
                      className={ui.input}
                      value={r.name}
                      maxLength={LIMITS.textMax}
                      autoComplete="off"
                      onChange={(e) => setRow(r.key, { name: e.target.value })}
                    />
                  </label>
                  <div className={ui.field}>
                    <label htmlFor={bonusId}>{p.attackBonusField}</label>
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
                      {p.attackBonusHint}
                    </p>
                  </div>
                  <div className={ui.field}>
                    <label htmlFor={damageId}>{p.damageField}</label>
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
                      {p.damageHint}
                    </p>
                  </div>
                  <SelectOrOther
                    label={p.damageTypeField}
                    otherLabel={p.damageTypeOwn}
                    otherOptionLabel={p.otherDamageType}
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
                    {p.note}
                    <input
                      className={ui.input}
                      value={r.note}
                      maxLength={LIMITS.noteMax}
                      placeholder={p.notePlaceholder}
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
                  {p.removeAttack(i + 1)}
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
        <Icon name="plus" size={18} /> {p.addAttack}
      </button>
    </StepShell>
  );
}
