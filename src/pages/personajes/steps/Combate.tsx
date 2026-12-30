import { useState } from 'react';
import { useTerms } from '../../../content/terms';
import { LIMITS, abilityMod, formatBonus, proficiencyBonus } from '../../../rules/sheet';
import ui from '../../../ui/ui.module.css';
import styles from '../personajes.module.css';
import { NumField, StepShell, toInt, toNum, type CharacterDoc } from '../shared';

export type CombatData = { hpMax: number; ac: number; speed: number; initMod: number };

type Props = {
  character: CharacterDoc;
  onSave: (data: CombatData) => Promise<void>;
  onBack: () => void;
};

/** Paso 3: PV máximos, CA, velocidad, iniciativa (por defecto el mod. de DES) y competencia. */
export function Combate({ character, onSave, onBack }: Props) {
  const dexMod = abilityMod(character.abilities.dex);
  const t = useTerms();
  const dex = t.abilityShort('dex');
  // Si el paso 3 ya se guardó antes, se respeta el valor guardado; si no, se propone el mod. de DES.
  const alreadySaved = character.editorStep > 3;
  const [hpMax, setHpMax] = useState(String(character.hpMax));
  const [ac, setAc] = useState(String(character.ac));
  const [speed, setSpeed] = useState(String(character.speed).replace('.', ','));
  const [init, setInit] = useState(String(alreadySaved ? character.initMod : dexMod));

  async function submit() {
    await onSave({
      hpMax: toInt(hpMax, `Los ${t.hp} máximos`),
      ac: toInt(ac, `La ${t.ac}`),
      speed: toNum(speed, 'La velocidad'),
      initMod: toInt(init, 'La iniciativa'),
    });
  }

  return (
    <StepShell
      title="Combate"
      intro={`Los ${t.hp} actuales empiezan en el máximo.`}
      onSubmit={submit}
      onBack={onBack}
    >
      <div className={styles.fields}>
        <NumField
          label={`${t.hp} máximos`}
          value={hpMax}
          onChange={setHpMax}
          min={1}
          max={LIMITS.hpMax}
        />
        <NumField
          label={`${t.armorClass} (${t.ac})`}
          value={ac}
          onChange={setAc}
          min={LIMITS.acMin}
          max={LIMITS.acMax}
        />
        <NumField
          label="Velocidad (m)"
          value={speed}
          onChange={setSpeed}
          min={0}
          max={LIMITS.speedMax}
          step={0.5}
          hint="En metros, por ejemplo 9 o 7,5."
        />
        <NumField
          label="Iniciativa"
          value={init}
          onChange={setInit}
          min={LIMITS.initMin}
          max={LIMITS.initMax}
          hint={
            <>
              Por defecto, el mod. de {dex} ({formatBonus(dexMod)}).{' '}
              {init !== String(dexMod) ? (
                <button
                  type="button"
                  className={ui.link}
                  style={{ background: 'none', border: 0, padding: 0, font: 'inherit' }}
                  onClick={() => setInit(String(dexMod))}
                >
                  Usar el de {dex}
                </button>
              ) : null}
            </>
          }
        />
      </div>
      <div className={styles.stat}>
        <span>
          {t.proficiencyBonus} <span className={ui.meta}>(nivel {character.level})</span>
        </span>
        <b className={styles.num} aria-label={t.proficiencyBonus}>
          {formatBonus(proficiencyBonus(character.level))}
        </b>
      </div>
    </StepShell>
  );
}
