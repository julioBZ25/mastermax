import { useQuery } from 'convex/react';
import { useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import { useTerms } from '../../content/terms';
import ui from '../../ui/ui.module.css';
import styles from './catalog.module.css';
import { BackLink, Loading, Origin, Paragraphs } from './shared';

export function ConditionDetail() {
  const { id } = useParams();
  const t = useTerms();
  const condition = useQuery(api.catalog.getCondition, id ? { id } : 'skip');
  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        <BackLink fallback="/catalogo?pestana=estados" />
        {condition === undefined ? (
          <Loading />
        ) : condition === null ? (
          <p role="alert" className={ui.error}>
            No encontramos este estado.
          </p>
        ) : (
          <article className={`${ui.frame} ${ui.stack}`}>
            <header className={styles.heading}>
              <h1 className={ui.title}>{t.spell(condition).primary}</h1>
              <p className={ui.meta}>{t.spell(condition).secondary}</p>
              <ul className={styles.chips}>
                <li>
                  <Origin source="srd" />
                </li>
                {condition.hasLevels ? <li className={styles.chip}>Con niveles</li> : null}
              </ul>
            </header>
            <Paragraphs text={condition.description} />
            <p className={ui.meta}>Texto del SRD 5.2.1 (CC-BY-4.0).</p>
          </article>
        )}
      </div>
    </main>
  );
}
