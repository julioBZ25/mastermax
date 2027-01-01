import { useAreaPhrases } from '../../content/phrases/area';
import { useTerms } from '../../content/terms';
import ui from '../../ui/ui.module.css';
import styles from './area.module.css';
import type { AreaCardProps } from './contract';
import { effectName } from './names';

/** Efecto abierto, para quien lanzó y para el Master (§6.12). */
export function AreaCard({ effect, onOpen }: AreaCardProps) {
  const p = useAreaPhrases();
  const { lang } = useTerms();
  const pending = effect.targets.filter((t) => t.status === 'pending').length;
  const text = p.cardPending(effectName(effect, lang) ?? p.areaEffect, pending);
  return (
    <section className={styles.card} aria-label={text}>
      <p className={styles.cardTitle} role="status">
        {text}
      </p>
      <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onOpen}>
        {p.view}
      </button>
    </section>
  );
}
