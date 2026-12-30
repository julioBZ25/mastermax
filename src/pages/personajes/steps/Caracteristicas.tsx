import { useState } from 'react';
import { ABILITIES } from '../../../content/catalog';
import { useTerms } from '../../../content/terms';
import { LIMITS, abilityMod, formatBonus, type Abilities } from '../../../rules/sheet';
import ui from '../../../ui/ui.module.css';
import styles from '../personajes.module.css';
import { StepShell, toInt, type CharacterDoc } from '../shared';

type Props = {
  character: CharacterDoc;
  onSave: (abilities: Abilities) => Promise<void>;
  onBack: () => void;
};

/** Paso 2: las seis características con su modificador. */
export function Caracteristicas({ character, onSave, onBack }: Props) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(ABILITIES.map((a) => [a.key, String(character.abilities[a.key])])),
  );

  const t = useTerms();

  async function submit() {
    const out = {} as Abilities;
    for (const a of ABILITIES) {
      const n = toInt(values[a.key] ?? '', t.ability(a.key)!);
      if (n < LIMITS.abilityMin || n > LIMITS.abilityMax) {
        throw new Error(`${t.ability(a.key)}: de ${LIMITS.abilityMin} a ${LIMITS.abilityMax}.`);
      }
      out[a.key] = n;
    }
    await onSave(out);
  }

  return (
    <StepShell
      title="Características"
      intro="Escribe tus valores. El modificador se calcula solo."
      onSubmit={submit}
      onBack={onBack}
    >
      <div className={styles.abilities}>
        {ABILITIES.map((a) => {
          const n = Number(values[a.key]);
          const valid = Number.isInteger(n) && n >= LIMITS.abilityMin && n <= LIMITS.abilityMax;
          return (
            <label key={a.key} className={styles.ability}>
              <span className={styles.abilityTop}>
                <span>{t.ability(a.key)}</span>
                <output className={styles.mod} aria-label={`Modificador de ${t.ability(a.key)}`}>
                  {valid ? formatBonus(abilityMod(n)) : '–'}
                </output>
              </span>
              <input
                className={ui.input}
                type="number"
                inputMode="numeric"
                min={LIMITS.abilityMin}
                max={LIMITS.abilityMax}
                value={values[a.key]}
                aria-label={t.ability(a.key)!}
                onChange={(e) => setValues((v) => ({ ...v, [a.key]: e.target.value }))}
              />
            </label>
          );
        })}
      </div>
    </StepShell>
  );
}
