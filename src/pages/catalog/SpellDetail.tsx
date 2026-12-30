import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import { levelName, resolutionText, sourceFromUrl } from '../../content/catalog';
import {
  castingTimeLabel,
  spellValueLabel,
  useCatalogPhrases,
} from '../../content/phrases/catalog';
import { useTerms } from '../../content/terms';
import ui from '../../ui/ui.module.css';
import styles from './catalog.module.css';
import { BackLink, Loading, Origin, Paragraphs, errorText } from './shared';
import { toFeet } from '../../content/distance';

export function SpellDetail() {
  const { source: sourceParam, id } = useParams();
  const source = sourceFromUrl(sourceParam);
  const spell = useQuery(api.catalog.getSpell, source && id ? { source, id } : 'skip');
  const remove = useMutation(api.spells.deleteCustom);
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useTerms();
  const p = useCatalogPhrases();
  // El texto oficial en inglés solo se pide al abrir un conjuro del SRD (§9.3).
  const wantsEn = t.lang === 'en' && spell?.source === 'srd';
  const textEn = useQuery(api.catalog.spellTextEn, wantsEn ? { id: spell.id } : 'skip');
  const names = spell ? t.spell(spell) : null;
  const resolution = spell ? resolutionText(spell.resolution, spell.saveAbility, t) : null;

  async function onDelete() {
    if (!spell) return;
    setError(null);
    try {
      await remove({ spellId: spell.id as never });
      navigate('/catalogo?pestana=conjuros', { replace: true });
    } catch (e) {
      setError(errorText(e, p.deleteSpellError));
    }
  }

  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        <BackLink />
        {spell === undefined || source === null || (wantsEn && textEn === undefined) ? (
          source === null ? (
            <p role="alert" className={ui.error}>
              {p.spellNotFound}
            </p>
          ) : (
            <Loading />
          )
        ) : spell === null ? (
          <p role="alert" className={ui.error}>
            {p.spellNotFound}
          </p>
        ) : (
          <article className={`${ui.frame} ${ui.stack}`}>
            <header className={styles.heading}>
              <h1 className={ui.title}>{names!.primary}</h1>
              {names!.secondary === null ? null : <p className={ui.meta}>{names!.secondary}</p>}
              <p className={ui.text}>
                {levelName(spell.level, t)} · {t.school(spell.school)}
              </p>
              <ul className={styles.chips}>
                <li>
                  <Origin source={spell.source} />
                </li>
                {spell.concentration ? (
                  <li className={`${styles.chip} ${styles.chipMana}`}>{t.concentration}</li>
                ) : null}
                {spell.ritual ? <li className={styles.chip}>{t.ritual}</li> : null}
                {resolution ? <li className={styles.chip}>{resolution}</li> : null}
                {spell.damage ? (
                  <li className={styles.chip}>
                    {t.damage} {spell.damage}
                    {spell.damageType ? ` ${t.damageType(spell.damageType)}` : ''}
                  </li>
                ) : null}
              </ul>
            </header>
            <dl className={styles.facts}>
              <div className={styles.fact}>
                <dt>{t.castingTime}</dt>
                <dd>{toFeet(textEn?.time ?? castingTimeLabel(spell.time, t.lang), t.lang)}</dd>
              </div>
              <div className={styles.fact}>
                <dt>{t.range}</dt>
                <dd>{toFeet(textEn?.range ?? spellValueLabel(spell.range, t.lang), t.lang)}</dd>
              </div>
              <div className={styles.fact}>
                <dt>{t.components}</dt>
                <dd>{toFeet(textEn?.components ?? spell.components, t.lang)}</dd>
              </div>
              <div className={styles.fact}>
                <dt>{t.duration}</dt>
                <dd>
                  {toFeet(textEn?.duration ?? spellValueLabel(spell.duration, t.lang), t.lang)}
                </dd>
              </div>
              {spell.classes.length > 0 ? (
                <div className={styles.fact}>
                  <dt>{p.classesLabel}</dt>
                  <dd>{spell.classes.map(t.className).join(', ')}</dd>
                </div>
              ) : null}
            </dl>
            {spell.description ? (
              <Paragraphs text={textEn?.description ?? spell.description} />
            ) : null}
            {/* El escalado en inglés puede venir aparte del texto. */}
            {textEn?.scaling && !textEn.description.includes(textEn.scaling) ? (
              <Paragraphs text={textEn.scaling} />
            ) : null}
            {/* En el SRD el escalado ya forma parte del texto; en los propios es un campo aparte. */}
            {spell.source === 'custom' && spell.scaling ? (
              <section aria-label={p.higherLevels}>
                <h2 className={ui.sectionTitle}>{p.higherLevels}</h2>
                <Paragraphs text={spell.scaling} />
              </section>
            ) : null}
            {spell.mine ? (
              <div className={styles.actions}>
                <Link to={`/catalogo/conjuros/propio/${spell.id}/editar`} className={ui.btn}>
                  {p.edit}
                </Link>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.danger}`}
                  onClick={() => setConfirming(true)}
                >
                  {p.delete}
                </button>
              </div>
            ) : (
              <p className={ui.meta}>{p.srdText}</p>
            )}
            {error ? (
              <p role="alert" className={ui.error}>
                {error}
              </p>
            ) : null}
          </article>
        )}
      </div>
      {confirming && spell ? (
        <div className={ui.backdrop}>
          <div
            className={`${ui.frame} ${ui.dialog}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="borrar-titulo"
          >
            <div className={ui.dialogInner}>
              <h2 id="borrar-titulo" className={ui.sectionTitle}>
                {p.deleteSpell}
              </h2>
              <p className={ui.text}>{p.deleteSpellText(names!.primary)}</p>
              <div className={ui.row}>
                <button type="button" className={ui.btn} onClick={() => setConfirming(false)}>
                  {p.cancel}
                </button>
                <button type="button" className={`${ui.btn} ${ui.danger}`} onClick={onDelete}>
                  {p.deleteSpell}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
