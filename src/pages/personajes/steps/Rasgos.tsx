import { useState } from 'react';
import { LIMITS } from '../../../rules/sheet';
import ui from '../../../ui/ui.module.css';
import styles from '../personajes.module.css';
import { StepShell, type CharacterDoc } from '../shared';

type Props = {
  character: CharacterDoc;
  onSave: (features: string) => Promise<void>;
  onBack: () => void;
};

/** Paso 7: rasgos, en texto libre. */
export function Rasgos({ character, onSave, onBack }: Props) {
  const [text, setText] = useState(character.features);
  return (
    <StepShell
      title="Rasgos"
      intro="Rasgos de clase y de especie, dotes, equipo, notas: lo que quieras tener a mano."
      onSubmit={() => onSave(text)}
      onBack={onBack}
    >
      <label className={ui.field}>
        Rasgos y notas
        <textarea
          className={`${ui.input} ${styles.textarea}`}
          value={text}
          maxLength={LIMITS.featuresMax}
          onChange={(e) => setText(e.target.value)}
        />
        <span className={ui.meta}>
          {text.length} / {LIMITS.featuresMax}
        </span>
      </label>
    </StepShell>
  );
}
