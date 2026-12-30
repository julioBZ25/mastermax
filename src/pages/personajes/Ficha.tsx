import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { levelLabel } from '../../content/catalog';
import { byPrimary, useTerms } from '../../content/terms';
import {
  ABILITY_KEYS,
  SKILLS,
  abilityMod,
  formatBonus,
  isAbilityKey,
  passivePerception,
  proficiencyBonus,
  saveBonus,
  skillBonus,
  skillRank,
  spellAttackBonus,
  spellSaveDc,
} from '../../rules/sheet';
import { Token } from '../../tokens/Token';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { DualName } from '../../ui/DualName';
import { HpOrb } from '../../ui/HpOrb';
import { Icon } from '../../ui/icons';
import ui from '../../ui/ui.module.css';
import styles from './personajes.module.css';
import { errorMessage } from './shared';

/** /personajes/:id: hoja de solo lectura (§5, DISENO §8). */
export function Ficha() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const c = useQuery(api.characters.get, { characterId: id });
  const remove = useMutation(api.characters.remove);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useTerms();

  if (c === undefined) {
    return (
      <main className={ui.shell}>
        <p role="status" className={ui.text}>
          Cargando…
        </p>
      </main>
    );
  }
  if (c === null) {
    return (
      <main className={ui.shell}>
        <div className={ui.column}>
          <p role="alert" className={ui.error}>
            No encontramos este personaje.
          </p>
          <Link to="/" className={ui.btn}>
            Volver al inicio
          </Link>
        </div>
      </main>
    );
  }

  const pb = proficiencyBonus(c.level);
  const ability = c.spellAbility && isAbilityKey(c.spellAbility) ? c.spellAbility : null;
  const slotLevels = Object.entries(c.slots).sort(([a], [b]) => Number(a) - Number(b));
  const spells = c.spells
    .map((s) => ({ ...s, names: t.spell(s) }))
    .sort((a, b) => a.level - b.level || byPrimary(a.names, b.names));
  const spellLevels = [...new Set(spells.map((s) => s.level))];
  const classLine = c.classes.map((k) => `${t.className(k.name)} ${k.level}`).join(' / ');
  const hitDice = Object.entries(c.hitDice).map(
    ([die, d]) => `${d.total - d.used}/${d.total} ${die}`,
  );

  async function doDelete() {
    setError(null);
    try {
      await remove({ characterId: c!._id as Id<'characters'> });
      navigate('/', { replace: true });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <main className={ui.shell}>
      <div className={`${ui.column} ${styles.wide}`}>
        {c.isOwner ? (
          <Link to="/" className={styles.back}>
            ← Inicio
          </Link>
        ) : (
          <button type="button" className={`${ui.btn} ${styles.back}`} onClick={() => navigate(-1)}>
            ← Volver
          </button>
        )}

        <section className={ui.frame} aria-label="Resumen">
          <div className={styles.hero}>
            <div className={styles.heroLeft}>
              <Token token={c.token} size={92} label={`Token de ${c.name}`} />
              <h1 className={styles.name}>{c.name}</h1>
              <p className={ui.meta}>
                {[c.species === null ? null : t.species(c.species), classLine]
                  .filter(Boolean)
                  .join(' · ')}
                {c.classes.length > 0 ? ` · Nivel ${c.level}` : ''}
              </p>
              {c.status === 'draft' ? <span className={styles.badge}>Borrador</span> : null}
            </div>
            <HpOrb hp={c.hp} hpMax={c.hpMax} hpTemp={c.hpTemp} />
          </div>
          <div className={styles.statRow}>
            <div className={styles.statBox}>
              <span>
                <Icon name="shield" /> <b>{c.ac}</b>
              </span>
              <small>{t.ac}</small>
            </div>
            <div className={styles.statBox}>
              <span>
                <Icon name="hourglass" /> <b>{formatBonus(c.initMod)}</b>
              </span>
              <small>Iniciativa</small>
            </div>
            {ability ? (
              <div className={styles.statBox}>
                <span style={{ color: 'var(--mana)' }}>
                  <Icon name="star4" /> <b>{spellSaveDc(c.abilities, ability, c.level)}</b>
                </span>
                <small>{t.dc} de conjuros</small>
              </div>
            ) : null}
            <div className={styles.statBox}>
              <span>
                <b>{String(c.speed).replace('.', ',')} m</b>
              </span>
              <small>Velocidad</small>
            </div>
          </div>
          {c.isOwner ? (
            <div className={`${ui.row} ${styles.actions}`} style={{ marginTop: 'var(--space-4)' }}>
              <Link to={`/personajes/${c._id}/editar`} className={`${ui.btn} ${ui.primary}`}>
                <Icon name="pencil" size={18} />{' '}
                {c.status === 'draft' ? 'Seguir editando' : 'Editar'}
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
            <p className={ui.meta} style={{ marginTop: 'var(--space-4)' }}>
              Solo lectura: esta hoja es de otro jugador de tu campaña.
            </p>
          )}
        </section>

        <div className={styles.sheetGrid}>
          <section className={ui.frame} aria-labelledby="f-car">
            <h2 id="f-car" className={ui.sectionTitle}>
              Características
            </h2>
            <div className={styles.tiles}>
              {ABILITY_KEYS.map((k) => (
                <div key={k} className={styles.tile}>
                  {t.abilityShort(k)}
                  <b>{formatBonus(abilityMod(c.abilities[k]))}</b>
                  {c.abilities[k]}
                </div>
              ))}
            </div>
            <p className={ui.meta} style={{ marginTop: 'var(--space-3)' }}>
              {t.proficiency} {formatBonus(pb)} · {t.passivePerception}{' '}
              {passivePerception(c.abilities, c.skillProfs, c.level)}
            </p>
          </section>

          <section className={ui.frame} aria-labelledby="f-sal">
            <h2 id="f-sal" className={ui.sectionTitle}>
              Salvaciones
            </h2>
            {ABILITY_KEYS.map((k) => (
              <div key={k} className={styles.line}>
                <span>
                  <span className={styles.mark}>{c.saveProfs.includes(k) ? '●' : ''}</span>
                  {t.ability(k)}
                </span>
                <b className={styles.bonus}>
                  {formatBonus(saveBonus(c.abilities, k, c.saveProfs, c.level))}
                </b>
              </div>
            ))}
          </section>

          <section className={ui.frame} aria-labelledby="f-hab">
            <h2 id="f-hab" className={ui.sectionTitle}>
              Habilidades
            </h2>
            {SKILLS.map((s) => {
              const rank = skillRank(c.skillProfs, s.key);
              return (
                <div key={s.key} className={styles.line}>
                  <span>
                    <span
                      className={styles.mark}
                      title={rank === 2 ? t.expertise : rank === 1 ? t.proficient : undefined}
                    >
                      {rank === 2 ? '◆' : rank === 1 ? '●' : ''}
                    </span>
                    {t.skill(s.key)}
                  </span>
                  <b className={styles.bonus}>
                    {formatBonus(skillBonus(c.abilities, s.key, c.skillProfs, c.level))}
                  </b>
                </div>
              );
            })}
          </section>

          <section className={ui.frame} aria-labelledby="f-ata">
            <h2 id="f-ata" className={ui.sectionTitle}>
              Ataques
            </h2>
            {c.attacks.length === 0 ? <p className={ui.text}>Sin ataques.</p> : null}
            {c.attacks.map((a, i) => (
              <div key={i} className={styles.line} style={{ flexWrap: 'wrap' }}>
                <span>
                  {a.name}
                  {a.note ? <span className={ui.meta}> · {a.note}</span> : null}
                </span>
                <span>
                  <b className={styles.bonus}>{formatBonus(a.bonus)}</b>{' '}
                  <span className={ui.text}>
                    {a.damage} {t.damageType(a.damageType)}
                  </span>
                </span>
              </div>
            ))}
          </section>

          {ability || c.spells.length > 0 ? (
            <section className={ui.frame} aria-labelledby="f-con">
              <h2 id="f-con" className={ui.sectionTitle}>
                Conjuros
              </h2>
              {ability ? (
                <p className={ui.text}>
                  {t.ability(ability)} · Ataque{' '}
                  {formatBonus(spellAttackBonus(c.abilities, ability, c.level))} · {t.dc}{' '}
                  {spellSaveDc(c.abilities, ability, c.level)}
                </p>
              ) : null}
              {slotLevels.length > 0 ? (
                <p className={ui.meta}>
                  Espacios:{' '}
                  {slotLevels
                    .map(([l, s]) => `Nv ${l}: ${s.total - s.used}/${s.total}`)
                    .join(' · ')}
                </p>
              ) : null}
              {spellLevels.map((level) => (
                <div key={level}>
                  <h3 className={styles.levelTitle}>{levelLabel(level)}</h3>
                  {spells
                    .filter((s) => s.level === level)
                    .map((s) => (
                      <div key={`${s.source}:${s.id}`} className={styles.line}>
                        <span>
                          <span
                            className={styles.mark}
                            title={s.prepared ? 'Preparado' : undefined}
                          >
                            {s.prepared ? '●' : ''}
                          </span>
                          <DualName names={s.names} />
                        </span>
                        <span className={ui.meta}>{s.damage ?? ''}</span>
                      </div>
                    ))}
                </div>
              ))}
            </section>
          ) : null}

          <section className={ui.frame} aria-labelledby="f-ras">
            <h2 id="f-ras" className={ui.sectionTitle}>
              Rasgos
            </h2>
            <p className={styles.prose}>{c.features || 'Sin rasgos.'}</p>
            {hitDice.length > 0 ? (
              <p className={ui.meta} style={{ marginTop: 'var(--space-3)' }}>
                Dados de golpe: {hitDice.join(' · ')}
              </p>
            ) : null}
          </section>
        </div>
      </div>

      {confirming ? (
        <ConfirmDialog
          title={`Borrar a ${c.name}`}
          text="Se borrarán el personaje, sus ataques, sus conjuros y su token. No se puede deshacer."
          confirmLabel="Borrar personaje"
          error={error}
          onConfirm={doDelete}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </main>
  );
}
