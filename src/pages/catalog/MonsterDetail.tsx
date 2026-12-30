import { useQuery } from 'convex/react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import { ABILITIES, SRD_LABEL, modifier, signed } from '../../content/catalog';
import { useTerms } from '../../content/terms';
import { Token } from '../../tokens/Token';
import ui from '../../ui/ui.module.css';
import styles from './catalog.module.css';
import { BackLink, Loading, Origin, Paragraphs } from './shared';

type Feature = { name: string; description: string };

function Features({
  title,
  items,
  intro,
}: {
  title: string;
  items: Feature[];
  intro?: string | null;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-label={title}>
      <h2 className={ui.sectionTitle}>{title}</h2>
      {intro ? <Paragraphs text={intro} /> : null}
      {items.map((f, i) => (
        <div key={`${f.name}-${i}`} className={styles.feature}>
          <h3 style={{ margin: 0, fontSize: 'var(--fs-body)' }}>{f.name}</h3>
          <Paragraphs text={f.description} />
        </div>
      ))}
    </section>
  );
}

function Line({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function MonsterDetail() {
  const { id } = useParams();
  const t = useTerms();
  const m = useQuery(api.catalog.getMonster, id ? { id } : 'skip');
  // Misma ficha para el catálogo (/catalogo/monstruos/:id) y para mi bestiario (/bestiario/:id).
  const inBestiary = useLocation().pathname.startsWith('/bestiario');
  const names = m ? t.monster(m.nameEs, m.nameEn, m.renamed) : null;
  const damageList = (list: string[]) => list.map(t.damageType).join(', ') || null;
  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        {inBestiary ? (
          <BackLink fallback="/bestiario" label="Bestiario" />
        ) : (
          <BackLink fallback="/catalogo?pestana=monstruos" />
        )}
        {m === undefined ? (
          <Loading />
        ) : m === null ? (
          <p role="alert" className={ui.error}>
            No encontramos este monstruo.
          </p>
        ) : (
          <article className={`${ui.frame} ${ui.stack}`}>
            <header className={styles.heading}>
              <div className={ui.row}>
                {m.mine ? (
                  <Token token={m.token} size={72} label={`Token de ${names!.primary}`} />
                ) : null}
                <h1 className={ui.title}>{names!.primary}</h1>
              </div>
              {names!.secondary === null ? null : <p className={ui.meta}>{names!.secondary}</p>}
              <p className={ui.text}>
                {[m.type, m.size, m.tags ? `(${m.tags})` : null].filter(Boolean).join(' ')}
                {m.alignment ? `, ${m.alignment}` : ''}
              </p>
              <ul className={styles.chips}>
                <li>
                  <Origin source={m.source} />
                </li>
                {m.basedOnSrd ? <li className={styles.chip}>Basado en {SRD_LABEL}</li> : null}
                {m.category === 'animal' ? <li className={styles.chip}>Animal</li> : null}
              </ul>
            </header>

            <div className={styles.bigStats}>
              <div className={styles.bigStat}>
                <small>{t.ac}</small>
                <span>{m.ac}</span>
              </div>
              <div className={styles.bigStat}>
                <small>{t.hp}</small>
                <span>{m.hp}</span>
                {m.hpFormula ? <small>({m.hpFormula})</small> : null}
              </div>
              {m.initiative !== null ? (
                <div className={styles.bigStat}>
                  <small>Iniciativa</small>
                  <span>{signed(m.initiative)}</span>
                </div>
              ) : null}
              <div className={styles.bigStat}>
                <small>{t.cr}</small>
                <span>{m.cr}</span>
                {m.xp !== null ? (
                  <small>
                    {m.xp.toLocaleString('es')} PX
                    {m.xpLair !== null ? ` (${m.xpLair.toLocaleString('es')} en la guarida)` : ''}
                  </small>
                ) : null}
              </div>
            </div>

            <dl className={styles.facts}>
              <Line label="Velocidad" value={m.speed} />
            </dl>

            <div className={styles.abilities} role="list" aria-label="Características">
              {ABILITIES.map((a) => {
                const score = m.abilities[a.key];
                const save = m.saves[a.key];
                return (
                  <div key={a.key} className={styles.ability} role="listitem">
                    <small>{t.abilityShort(a.key)}</small>
                    <strong>{score}</strong>
                    <span>{signed(modifier(score))}</span>
                    {save !== undefined ? <span>Salv. {signed(save)}</span> : null}
                  </div>
                );
              })}
            </div>

            <dl className={styles.facts}>
              <Line label="Habilidades" value={m.skills === null ? null : t.skillList(m.skills)} />
              <Line label="Resistencias" value={damageList(m.resist)} />
              <Line label="Vulnerabilidades" value={damageList(m.vuln)} />
              <Line label="Inmunidades al daño" value={damageList(m.immune)} />
              <Line
                label="Inmunidades a estados"
                value={m.condImmune.map(t.conditionByName).join(', ') || null}
              />
              <Line label="Equipo" value={m.gear} />
              <Line label="Sentidos" value={m.senses} />
              <Line label="Idiomas" value={m.languages} />
            </dl>

            <Features title="Rasgos" items={m.traits} />
            <Features title="Acciones" items={m.actions} />
            <Features title="Acciones adicionales" items={m.bonusActions} />
            <Features title="Reacciones" items={m.reactions} />
            <Features
              title="Acciones legendarias"
              items={m.legendaryActions}
              intro={m.legendaryIntro}
            />
            {m.mine ? (
              <div className={ui.row}>
                <Link to={`/bestiario/${m.id}/editar`} className={`${ui.btn} ${ui.primary}`}>
                  Editar
                </Link>
              </div>
            ) : null}
            {m.source === 'srd' || m.basedOnSrd ? (
              <p className={ui.meta}>Texto del SRD 5.2.1 (CC-BY-4.0).</p>
            ) : null}
          </article>
        )}
      </div>
    </main>
  );
}
