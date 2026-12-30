import { useQuery } from 'convex/react';
import { useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import { useCatalogPhrases } from '../../content/phrases/catalog';
import { useTerms } from '../../content/terms';
import ui from '../../ui/ui.module.css';
import styles from './catalog.module.css';
import { BackLink, Loading, Origin, Paragraphs } from './shared';

export function ConditionDetail() {
  const { id } = useParams();
  const t = useTerms();
  const condition = useQuery(api.catalog.getCondition, id ? { id } : 'skip');
  const p = useCatalogPhrases();
  const wantsEn = t.lang === 'en' && !!condition;
  const textEn = useQuery(
    api.catalog.conditionTextEn,
    wantsEn ? { srdKey: condition.srdKey } : 'skip',
  );
  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        <BackLink fallback="/catalogo?pestana=estados" />
        {condition === undefined || (wantsEn && textEn === undefined) ? (
          <Loading />
        ) : condition === null ? (
          <p role="alert" className={ui.error}>
            {p.conditionNotFound}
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
                {condition.hasLevels ? <li className={styles.chip}>{p.hasLevels}</li> : null}
              </ul>
            </header>
            <Paragraphs text={textEn?.description ?? condition.description} />
            <p className={ui.meta}>{p.srdText}</p>
          </article>
        )}
      </div>
    </main>
  );
}
