import { useQuery } from 'convex/react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import { ABILITIES, modifier, signed } from '../../content/catalog';
import {
  monsterSizeLabel,
  monsterTypeLabel,
  useCatalogPhrases,
} from '../../content/phrases/catalog';
import { useTerms } from '../../content/terms';
import { Token } from '../../tokens/Token';
import ui from '../../ui/ui.module.css';
import styles from './catalog.module.css';
import { BackLink, Loading, Origin, Paragraphs } from './shared';
import { toFeet } from '../../content/distance';

type Feature = { name: string; description: string };

/** Sustituye por el texto en inglés solo los rasgos que lo tienen (misma posición). */
const withEn = (items: Feature[], en: ({ name: string; text: string } | null)[] | undefined) =>
  items.map((f, i) => {
    const hit = en?.[i];
    return hit ? { name: hit.name, description: hit.text } : f;
  });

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
  const { lang } = useTerms();
  if (!value) return null;
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{toFeet(value, lang)}</dd>
    </div>
  );
}

export function MonsterDetail() {
  const { id } = useParams();
  const t = useTerms();
  const p = useCatalogPhrases();
  const m = useQuery(api.catalog.getMonster, id ? { id } : 'skip');
  const wantsEn = t.lang === 'en' && !!m;
  const textEn = useQuery(api.catalog.monsterTextEn, wantsEn ? { id: m.id } : 'skip');
  // Misma ficha para el catálogo (/catalogo/monstruos/:id) y para mi bestiario (/bestiario/:id).
  const inBestiary = useLocation().pathname.startsWith('/bestiario');
  const names = m ? t.monster(m.nameEs, m.nameEn, m.renamed) : null;
  const list = (en: string[] | null | undefined, es: string[], label: (v: string) => string) =>
    (en ?? es.map(label)).join(', ') || null;
  const type = m ? (textEn?.type ?? monsterTypeLabel(m.type, t.lang)) : '';
  const size = m?.size ? (textEn?.size ?? monsterSizeLabel(m.size, t.lang)) : null;
  const tags = m?.tags ? (textEn?.tags ?? m.tags) : null;
  const alignment = m?.alignment ? (textEn?.alignment ?? m.alignment) : null;
  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        {inBestiary ? (
          <BackLink fallback="/bestiario" label={p.bestiary} />
        ) : (
          <BackLink fallback="/catalogo?pestana=monstruos" />
        )}
        {m === undefined || (wantsEn && textEn === undefined) ? (
          <Loading />
        ) : m === null ? (
          <p role="alert" className={ui.error}>
            {p.monsterNotFound}
          </p>
        ) : (
          <article className={`${ui.frame} ${ui.stack}`}>
            <header className={styles.heading}>
              <div className={ui.row}>
                {m.mine ? (
                  <Token token={m.token} size={72} label={p.tokenOf(names!.primary)} />
                ) : null}
                <h1 className={ui.title}>{names!.primary}</h1>
              </div>
              {names!.secondary === null ? null : <p className={ui.meta}>{names!.secondary}</p>}
              <p className={ui.text}>
                {[p.typeSize(type, size), tags ? `(${tags})` : null].filter(Boolean).join(' ')}
                {alignment ? `, ${alignment}` : ''}
              </p>
              <ul className={styles.chips}>
                <li>
                  <Origin source={m.source} />
                </li>
                {m.basedOnSrd ? <li className={styles.chip}>{p.basedOnSrd}</li> : null}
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
                  <small>{t.initiative}</small>
                  <span>{signed(m.initiative)}</span>
                </div>
              ) : null}
              <div className={styles.bigStat}>
                <small>{t.cr}</small>
                <span>{m.cr}</span>
                {m.xp !== null ? (
                  <small>
                    {p.xp(
                      m.xp.toLocaleString(t.lang),
                      m.xpLair === null ? null : m.xpLair.toLocaleString(t.lang),
                    )}
                  </small>
                ) : null}
              </div>
            </div>

            <dl className={styles.facts}>
              <Line label={t.speed} value={textEn?.speed ?? m.speed} />
            </dl>

            <div className={styles.abilities} role="list" aria-label={t.abilitiesTitle}>
              {ABILITIES.map((a) => {
                const score = m.abilities[a.key];
                const save = m.saves[a.key];
                return (
                  <div key={a.key} className={styles.ability} role="listitem">
                    <small>{t.abilityShort(a.key)}</small>
                    <strong>{score}</strong>
                    <span>{signed(modifier(score))}</span>
                    {save !== undefined ? <span>{p.saveShort(signed(save))}</span> : null}
                  </div>
                );
              })}
            </div>

            <dl className={styles.facts}>
              <Line
                label={t.skillsTitle}
                value={m.skills === null ? null : (textEn?.skills ?? t.skillList(m.skills))}
              />
              <Line label={t.resistances} value={list(textEn?.resist, m.resist, t.damageType)} />
              <Line label={t.vulnerabilities} value={list(textEn?.vuln, m.vuln, t.damageType)} />
              <Line
                label={p.damageImmunities}
                value={list(textEn?.immune, m.immune, t.damageType)}
              />
              <Line
                label={p.conditionImmunities}
                value={list(textEn?.condImmune, m.condImmune, t.conditionByName)}
              />
              <Line label={t.gear} value={m.gear && (textEn?.gear ?? m.gear)} />
              <Line label={t.senses} value={m.senses && (textEn?.senses ?? m.senses)} />
              <Line label={t.languages} value={m.languages && (textEn?.languages ?? m.languages)} />
            </dl>

            <Features title={t.traitsTitle} items={withEn(m.traits, textEn?.traits)} />
            <Features title={t.actionsTitle} items={withEn(m.actions, textEn?.actions)} />
            <Features
              title={t.bonusActionsTitle}
              items={withEn(m.bonusActions, textEn?.bonusActions)}
            />
            <Features title={t.reactionsTitle} items={withEn(m.reactions, textEn?.reactions)} />
            <Features
              title={t.legendaryActionsTitle}
              items={withEn(m.legendaryActions, textEn?.legendaryActions)}
              intro={m.legendaryIntro && (textEn?.legendaryIntro ?? m.legendaryIntro)}
            />
            {m.mine ? (
              <div className={ui.row}>
                <Link to={`/bestiario/${m.id}/editar`} className={`${ui.btn} ${ui.primary}`}>
                  {p.edit}
                </Link>
              </div>
            ) : null}
            {m.source === 'srd' || m.basedOnSrd ? <p className={ui.meta}>{p.srdText}</p> : null}
          </article>
        )}
      </div>
    </main>
  );
}
