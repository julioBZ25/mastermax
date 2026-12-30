import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import { levelLabel, resolutionText, sourceFromUrl } from '../../content/catalog';
import { useTerms } from '../../content/terms';
import ui from '../../ui/ui.module.css';
import styles from './catalog.module.css';
import { BackLink, Loading, Origin, Paragraphs, errorText } from './shared';

export function SpellDetail() {
  const { source: sourceParam, id } = useParams();
  const source = sourceFromUrl(sourceParam);
  const spell = useQuery(api.catalog.getSpell, source && id ? { source, id } : 'skip');
  const remove = useMutation(api.spells.deleteCustom);
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useTerms();
  const names = spell ? t.spell(spell) : null;
  const resolution = spell ? resolutionText(spell.resolution, spell.saveAbility, t) : null;

  async function onDelete() {
    if (!spell) return;
    setError(null);
    try {
      await remove({ spellId: spell.id as never });
      navigate('/catalogo?pestana=conjuros', { replace: true });
    } catch (e) {
      setError(errorText(e, 'No pudimos borrar el conjuro.'));
    }
  }

  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        <BackLink />
        {spell === undefined || source === null ? (
          source === null ? (
            <p role="alert" className={ui.error}>
              No encontramos este conjuro.
            </p>
          ) : (
            <Loading />
          )
        ) : spell === null ? (
          <p role="alert" className={ui.error}>
            No encontramos este conjuro.
          </p>
        ) : (
          <article className={`${ui.frame} ${ui.stack}`}>
            <header className={styles.heading}>
              <h1 className={ui.title}>{names!.primary}</h1>
              {names!.secondary === null ? null : <p className={ui.meta}>{names!.secondary}</p>}
              <p className={ui.text}>
                {levelLabel(spell.level)} · {t.school(spell.school)}
              </p>
              <ul className={styles.chips}>
                <li>
                  <Origin source={spell.source} />
                </li>
                {spell.concentration ? (
                  <li className={`${styles.chip} ${styles.chipMana}`}>Concentración</li>
                ) : null}
                {spell.ritual ? <li className={styles.chip}>Ritual</li> : null}
                {resolution ? <li className={styles.chip}>{resolution}</li> : null}
                {spell.damage ? (
                  <li className={styles.chip}>
                    Daño {spell.damage}
                    {spell.damageType ? ` ${t.damageType(spell.damageType)}` : ''}
                  </li>
                ) : null}
              </ul>
            </header>
            <dl className={styles.facts}>
              <div className={styles.fact}>
                <dt>Tiempo de lanzamiento</dt>
                <dd>{spell.time}</dd>
              </div>
              <div className={styles.fact}>
                <dt>Alcance</dt>
                <dd>{spell.range}</dd>
              </div>
              <div className={styles.fact}>
                <dt>Componentes</dt>
                <dd>{spell.components}</dd>
              </div>
              <div className={styles.fact}>
                <dt>Duración</dt>
                <dd>{spell.duration}</dd>
              </div>
              {spell.classes.length > 0 ? (
                <div className={styles.fact}>
                  <dt>Clases</dt>
                  <dd>{spell.classes.map(t.className).join(', ')}</dd>
                </div>
              ) : null}
            </dl>
            {spell.description ? <Paragraphs text={spell.description} /> : null}
            {/* En el SRD el escalado ya forma parte del texto; en los propios es un campo aparte. */}
            {spell.source === 'custom' && spell.scaling ? (
              <section aria-label="Escalado">
                <h2 className={ui.sectionTitle}>Con niveles superiores</h2>
                <Paragraphs text={spell.scaling} />
              </section>
            ) : null}
            {spell.mine ? (
              <div className={styles.actions}>
                <Link to={`/catalogo/conjuros/propio/${spell.id}/editar`} className={ui.btn}>
                  Editar
                </Link>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.danger}`}
                  onClick={() => setConfirming(true)}
                >
                  Borrar
                </button>
              </div>
            ) : (
              <p className={ui.meta}>Texto del SRD 5.2.1 (CC-BY-4.0).</p>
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
                Borrar conjuro
              </h2>
              <p className={ui.text}>
                ¿Borrar “{names!.primary}”? Los personajes que lo tengan lo perderán. No se puede
                deshacer.
              </p>
              <div className={ui.row}>
                <button type="button" className={ui.btn} onClick={() => setConfirming(false)}>
                  Cancelar
                </button>
                <button type="button" className={`${ui.btn} ${ui.danger}`} onClick={onDelete}>
                  Borrar conjuro
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
