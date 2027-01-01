import { useAreaPhrases } from '../../content/phrases/area';
import { useTerms } from '../../content/terms';
import { WithHelp } from '../../ui/Glossary';
import ui from '../../ui/ui.module.css';
import styles from './area.module.css';
import type { AreaSaveCardProps } from './contract';
import { effectName } from './names';

/** Salvación que le toca tirar a un personaje propio (§6.12). */
export function AreaSaveCard({ effect, characterName, onRoll }: AreaSaveCardProps) {
  const p = useAreaPhrases();
  const t = useTerms();
  const title = p.saveCardTitle(t.ability(effect.saveAbility) ?? '');
  const detail = [
    characterName,
    effectName(effect, t.lang),
    effect.dc === null ? null : `${t.dc} ${effect.dc}`,
  ]
    .filter((x) => x !== null)
    .join(' · ');
  return (
    <section className={styles.saveCard} aria-label={`${title} · ${characterName}`}>
      <WithHelp term="savingThrow">
        <h2 className={styles.cardTitle}>{title}</h2>
      </WithHelp>
      <p className={styles.cardText}>{detail}</p>
      <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onRoll}>
        {p.rollSave}
      </button>
    </section>
  );
}
