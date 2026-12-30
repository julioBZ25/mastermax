import { useState } from 'react';
import { useTerms } from '../../../content/terms';
import {
  ABILITY_KEYS,
  SKILLS,
  abilityMod,
  formatBonus,
  proficiencyBonus,
  type SkillRank,
} from '../../../rules/sheet';
import ui from '../../../ui/ui.module.css';
import styles from '../personajes.module.css';
import { StepShell, type CharacterDoc } from '../shared';

type Props = {
  character: CharacterDoc;
  onSave: (saveProfs: string[], skillProfs: Record<string, number>) => Promise<void>;
  onBack: () => void;
};

/** Paso 4: competencia en salvaciones; competencia o pericia en habilidades, con el bono calculado. */
export function Competencias({ character, onSave, onBack }: Props) {
  const [saves, setSaves] = useState<string[]>(character.saveProfs);
  const [skills, setSkills] = useState<Record<string, number>>(character.skillProfs);
  const pb = proficiencyBonus(character.level);
  const t = useTerms();

  async function submit() {
    await onSave(saves, skills);
  }

  return (
    <StepShell
      title="Salvaciones y habilidades"
      intro={
        t.lang === 'en'
          ? `Marca en lo que eres ${t.proficient}. ${t.proficiencyBonus}: ${formatBonus(pb)}. ${t.expertise} duplica el bono.`
          : `Marca en lo que eres competente. Bono de competencia: ${formatBonus(pb)}. La pericia duplica el bono.`
      }
      onSubmit={submit}
      onBack={onBack}
    >
      <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <legend className={ui.text} style={{ padding: 0, marginBottom: 'var(--space-2)' }}>
          Tiradas de salvación
        </legend>
        <ul className={styles.rows}>
          {ABILITY_KEYS.map((k) => {
            const label = t.ability(k);
            const on = saves.includes(k);
            const bonus = abilityMod(character.abilities[k]) + (on ? pb : 0);
            return (
              <li key={k} className={styles.profRow}>
                <label className={styles.check} style={{ gridArea: 'name' }}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) =>
                      setSaves((s) => (e.target.checked ? [...s, k] : s.filter((x) => x !== k)))
                    }
                  />
                  {label}
                </label>
                <span className={styles.bonus} aria-label={`Bono de salvación de ${label}`}>
                  {formatBonus(bonus)}
                </span>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <section className={ui.stack} aria-label="Habilidades">
        <h3 className={ui.text} style={{ margin: 0 }}>
          Habilidades
        </h3>
        <ul className={styles.rows}>
          {SKILLS.map((s) => {
            const rank = (skills[s.key] ?? 0) as SkillRank;
            const bonus = abilityMod(character.abilities[s.ability]) + pb * rank;
            const set = (r: SkillRank) =>
              setSkills((prev) => {
                const next = { ...prev };
                if (r === 0) delete next[s.key];
                else next[s.key] = r;
                return next;
              });
            return (
              <li key={s.key} className={styles.profRow}>
                <span className={styles.profName}>
                  {t.skill(s.key)}{' '}
                  <span className={styles.profMeta}>({t.abilityShort(s.ability)})</span>
                </span>
                <div className={styles.seg} role="radiogroup" aria-label={t.skill(s.key)}>
                  {(
                    [
                      [0, 'No'],
                      [1, t.proficientShort],
                      [2, t.expertise],
                    ] as const
                  ).map(([r, text]) => (
                    <label key={r}>
                      <input
                        type="radio"
                        name={`skill-${s.key}`}
                        checked={rank === r}
                        aria-label={`${t.skill(s.key)}: ${
                          r === 0
                            ? `sin ${t.lang === 'en' ? t.proficiency : 'competencia'}`
                            : r === 1
                              ? t.lang === 'en'
                                ? t.proficient
                                : 'competente'
                              : t.lang === 'en'
                                ? t.expertise
                                : 'pericia'
                        }`}
                        onChange={() => set(r)}
                      />
                      {text}
                    </label>
                  ))}
                </div>
                <span className={styles.bonus} aria-label={`Bono de ${t.skill(s.key)}`}>
                  {formatBonus(bonus)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </StepShell>
  );
}
