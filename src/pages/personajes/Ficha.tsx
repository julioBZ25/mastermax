import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { useCharacterPhrases } from '../../content/phrases/characters';
import { SheetCounters } from '../../counters/SheetCounters';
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
import { toFeet } from '../../content/distance';

/** /personajes/:id: hoja de solo lectura (§5, DISENO §8). */
export function Ficha() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const c = useQuery(api.characters.get, { characterId: id });
  const remove = useMutation(api.characters.remove);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useTerms();
  const p = useCharacterPhrases();

  if (c === undefined) {
    return (
      <main className={ui.shell}>
        <p role="status" className={ui.text}>
          {p.loading}
        </p>
      </main>
    );
  }
  if (c === null) {
    return (
      <main className={ui.shell}>
        <div className={ui.column}>
          <p role="alert" className={ui.error}>
            {p.notFound}
          </p>
          <Link to="/" className={ui.btn}>
            {p.backToStart}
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
      setError(errorMessage(e, p));
    }
  }

  return (
    <main className={ui.shell}>
      <div className={`${ui.column} ${styles.wide}`}>
        {c.isOwner ? (
          <Link to="/" className={styles.back}>
            ← {p.home}
          </Link>
        ) : (
          <button type="button" className={`${ui.btn} ${styles.back}`} onClick={() => navigate(-1)}>
            {p.back}
          </button>
        )}

        <section className={ui.frame} aria-label={p.summary}>
          <div className={styles.hero}>
            <div className={styles.heroLeft}>
              <Token token={c.token} size={92} label={p.tokenOf(c.name)} />
              <h1 className={styles.name}>{c.name}</h1>
              <p className={ui.meta}>
                {[c.species === null ? null : t.species(c.species), classLine]
                  .filter(Boolean)
                  .join(' · ')}
                {c.classes.length > 0 ? ` · ${t.level} ${c.level}` : ''}
              </p>
              {c.status === 'draft' ? <span className={styles.badge}>{p.draft}</span> : null}
            </div>
            <div className={ui.stack} style={{ alignItems: 'center' }}>
              <HpOrb hp={c.hp} hpMax={c.hpMax} hpTemp={c.hpTemp} />
              {c.exhaustion ? (
                <span className={styles.badge}>{p.exhaustionLine(c.exhaustion)}</span>
              ) : null}
            </div>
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
              <small>{t.initiative}</small>
            </div>
            {ability ? (
              <div className={styles.statBox}>
                <span style={{ color: 'var(--mana)' }}>
                  <Icon name="star4" /> <b>{spellSaveDc(c.abilities, ability, c.level)}</b>
                </span>
                <small>{t.spellSaveDc}</small>
              </div>
            ) : null}
            <div className={styles.statBox}>
              <span>
                <b>{toFeet(`${c.speed} m`, t.lang)}</b>
              </span>
              <small>{t.speed}</small>
            </div>
          </div>
          {c.isOwner ? (
            <div className={`${ui.row} ${styles.actions}`} style={{ marginTop: 'var(--space-4)' }}>
              <Link to={`/personajes/${c._id}/editar`} className={`${ui.btn} ${ui.primary}`}>
                <Icon name="pencil" size={18} /> {c.status === 'draft' ? p.keepEditing : p.edit}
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
            <p className={ui.meta} style={{ marginTop: 'var(--space-4)' }}>
              {p.readOnly}
            </p>
          )}
        </section>

        <div className={styles.sheetGrid}>
          <section className={ui.frame} aria-labelledby="f-car">
            <h2 id="f-car" className={ui.sectionTitle}>
              {t.abilitiesTitle}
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
              {t.savesTitle}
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
              {t.skillsTitle}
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
              {t.attacksTitle}
            </h2>
            {c.attacks.length === 0 ? <p className={ui.text}>{p.noAttacks}</p> : null}
            {c.attacks.map((a, i) => (
              <div key={i} className={styles.line} style={{ flexWrap: 'wrap' }}>
                <span>
                  {a.name}
                  {a.note ? <span className={ui.meta}> · {toFeet(a.note, t.lang)}</span> : null}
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
                {t.spellsTitle}
              </h2>
              {ability ? (
                <p className={ui.text}>
                  {p.spellLine(
                    t.ability(ability)!,
                    formatBonus(spellAttackBonus(c.abilities, ability, c.level)),
                    spellSaveDc(c.abilities, ability, c.level),
                  )}
                </p>
              ) : null}
              {slotLevels.length > 0 ? (
                <p className={ui.meta}>
                  {p.slotsLine(
                    slotLevels
                      .map(([l, s]) => `${p.slotShort(l)}: ${s.total - s.used}/${s.total}`)
                      .join(' · '),
                  )}
                </p>
              ) : null}
              {spellLevels.map((level) => (
                <div key={level}>
                  <h3 className={styles.levelTitle}>{p.spellLevel(level)}</h3>
                  {spells
                    .filter((s) => s.level === level)
                    .map((s) => (
                      <div key={`${s.source}:${s.id}`} className={styles.line}>
                        <span>
                          <span className={styles.mark} title={s.prepared ? p.prepared : undefined}>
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
              {t.traitsTitle}
            </h2>
            <SheetCounters character={c} />
            <p className={styles.prose}>{toFeet(c.features, t.lang) || p.noTraits}</p>
            {hitDice.length > 0 ? (
              <p className={ui.meta} style={{ marginTop: 'var(--space-3)' }}>
                {p.hitDiceLine(hitDice.join(' · '))}
              </p>
            ) : null}
          </section>
        </div>
      </div>

      {confirming ? (
        <ConfirmDialog
          title={p.deleteTitle(c.name)}
          text={p.deleteText}
          confirmLabel={p.deleteConfirm}
          busyLabel={p.deleting}
          cancelLabel={p.cancel}
          error={error}
          onConfirm={doDelete}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </main>
  );
}
