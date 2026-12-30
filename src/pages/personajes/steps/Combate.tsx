import { useState } from 'react';
import { useCharacterPhrases } from '../../../content/phrases/characters';
import { useTerms } from '../../../content/terms';
import { LIMITS, abilityMod, formatBonus, proficiencyBonus } from '../../../rules/sheet';
import ui from '../../../ui/ui.module.css';
import styles from '../personajes.module.css';
import { NumField, StepShell, toInt, toNum, type CharacterDoc } from '../shared';
import { feetFromMeters, metersFromFeet } from '../../../content/distance';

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
  const p = useCharacterPhrases();
  const dex = t.abilityShort('dex');
  // Si el paso 3 ya se guardó antes, se respeta el valor guardado; si no, se propone el mod. de DES.
  const alreadySaved = character.editorStep > 3;
  const [hpMax, setHpMax] = useState(String(character.hpMax));
  const [ac, setAc] = useState(String(character.ac));
  // Se escribe en pies y se guarda en metros; sin tocar el campo, el valor guardado no cambia.
  const savedFeet = String(feetFromMeters(character.speed));
  const [speed, setSpeed] = useState(savedFeet);
  const [init, setInit] = useState(String(alreadySaved ? character.initMod : dexMod));

  const maxFeet = Math.floor(feetFromMeters(LIMITS.speedMax) / 5) * 5;

  function speedMeters(): number {
    if (speed === savedFeet) return character.speed;
    const feet = toNum(speed, p.speedValue, p);
    if (feet < 0 || feet > maxFeet || feet % 5 !== 0) throw new Error(p.speedStep(maxFeet));
    return metersFromFeet(feet);
  }

  async function submit() {
    await onSave({
      hpMax: toInt(hpMax, p.maxHpValue, p),
      ac: toInt(ac, p.acValue, p),
      speed: speedMeters(),
      initMod: toInt(init, p.initValue, p),
    });
  }

  return (
    <StepShell title={p.stepTitles[2]!} intro={p.combatIntro} onSubmit={submit} onBack={onBack}>
      <div className={styles.fields}>
        <NumField label={p.maxHp} value={hpMax} onChange={setHpMax} min={1} max={LIMITS.hpMax} />
        <NumField
          label={p.armorClass}
          value={ac}
          onChange={setAc}
          min={LIMITS.acMin}
          max={LIMITS.acMax}
        />
        <NumField
          label={p.speedFeet}
          value={speed}
          onChange={setSpeed}
          min={0}
          max={maxFeet}
          step={5}
          hint={p.speedHint}
        />
        <NumField
          label={t.initiative}
          value={init}
          onChange={setInit}
          min={LIMITS.initMin}
          max={LIMITS.initMax}
          hint={
            <>
              {p.initDefault(dex, formatBonus(dexMod))}{' '}
              {init !== String(dexMod) ? (
                <button
                  type="button"
                  className={ui.link}
                  style={{ background: 'none', border: 0, padding: 0, font: 'inherit' }}
                  onClick={() => setInit(String(dexMod))}
                >
                  {p.useDexMod(dex)}
                </button>
              ) : null}
            </>
          }
        />
      </div>
      <div className={styles.stat}>
        <span>
          {t.proficiencyBonus} <span className={ui.meta}>{p.levelNote(character.level)}</span>
        </span>
        <b className={styles.num} aria-label={t.proficiencyBonus}>
          {formatBonus(proficiencyBonus(character.level))}
        </b>
      </div>
    </StepShell>
  );
}
