import { useState } from 'react';
import { useCharacterPhrases } from '../../../content/phrases/characters';
import { LIMITS } from '../../../rules/sheet';
import ui from '../../../ui/ui.module.css';
import styles from '../personajes.module.css';
import { StepShell, type CharacterDoc } from '../shared';
import { Contadores } from './Contadores';

type Props = {
  character: CharacterDoc;
  onSave: (features: string) => Promise<void>;
  onBack: () => void;
};

/** Paso 7: rasgos, en texto libre. */
export function Rasgos({ character, onSave, onBack }: Props) {
  const [text, setText] = useState(character.features);
  const p = useCharacterPhrases();
  return (
    <StepShell
      title={p.stepTitles[6]!}
      intro={p.traitsIntro}
      onSubmit={() => onSave(text)}
      onBack={onBack}
    >
      <label className={ui.field}>
        {p.traitsAndNotes}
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
      <Contadores character={character} />
    </StepShell>
  );
}
