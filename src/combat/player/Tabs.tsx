import { useMutation } from 'convex/react';
import { useState } from 'react';
import { api } from '../../../convex/_generated/api';
import { ABILITIES, levelLabel } from '../../content/catalog';
import { byPrimary, useTerms } from '../../content/terms';
import {
  SKILLS,
  abilityMod,
  formatBonus,
  isAbilityKey,
  normalizeDamage,
  saveBonus,
  skillBonus,
  skillRank,
  proficiencyBonus,
  spellAttackBonus,
  spellSaveDc,
} from '../../rules/sheet';
import { Token } from '../../tokens/Token';
import { Icon } from '../../ui/icons';
import ui from '../../ui/ui.module.css';
import { useToast } from '../../ui/Toast';
import type { DiceRequest } from '../DiceModal';
import { HpBar } from '../HpBar';
import { attackIcon } from '../model';
import { DualName } from '../../ui/DualName';
import { useGameAction } from '../useGameAction';
import {
  monsterStatus,
  spellIcon,
  type Me,
  type PlayerLogEntry,
  type PlayerView,
  type Sheet,
  type SheetSpell,
} from './model';
import { SpellSheet, spellIds } from './SpellSheet';
import styles from './player.module.css';

const SRD_SCALING_HEADING = /^Con un espacio de conjuro de nivel superior\.\s*/;

type TabProps = {
  me: Me;
  sheet: Sheet | undefined;
  /** Salvación contra muerte pendiente: todo lo demás queda deshabilitado. */
  blocked: boolean;
  openDice: (r: DiceRequest) => void;
};

const BLOCKED_TEXT = 'Antes de hacer otra cosa, tira tu salvación contra muerte.';

function Loading() {
  return (
    <p role="status" className={styles.meta}>
      Cargando tu hoja…
    </p>
  );
}

const Blocked = ({ blocked }: { blocked: boolean }) =>
  blocked ? (
    <p className={styles.block} role="status">
      {BLOCKED_TEXT}
    </p>
  ) : null;

/* Acciones ------------------------------------------------------------------ */

export function ActionsTab({ me, sheet, blocked, openDice }: TabProps) {
  if (sheet === undefined) return <Loading />;
  const withNotes = sheet.attacks.filter((a) => a.note);
  return (
    <div className={styles.stack}>
      <Blocked blocked={blocked} />
      {sheet.attacks.length === 0 ? (
        <p className={styles.meta}>Tu hoja no tiene ataques. Añádelos al editar tu personaje.</p>
      ) : (
        <div className={styles.tiles}>
          {sheet.attacks.map((a, i) => (
            <button
              key={`${a.name}-${i}`}
              type="button"
              className={styles.tile}
              disabled={blocked}
              onClick={() =>
                openDice({
                  type: 'attack',
                  actor: { id: me._id, name: me.name },
                  title: a.name,
                  bonus: a.bonus,
                  damage: a.damage,
                  damageType: a.damageType,
                  note: a.note,
                })
              }
            >
              <span className={styles.bn}>{formatBonus(a.bonus)}</span>
              <Icon name={attackIcon(a.name)} size={30} />
              <span>{a.name}</span>
              <span className={styles.td}>{normalizeDamage(a.damage) ?? a.damage}</span>
            </button>
          ))}
        </div>
      )}
      {withNotes.map((a, i) => (
        <p key={i} className={styles.note}>
          <b>{a.name}:</b> {a.note}
        </p>
      ))}
    </div>
  );
}

/* Hechizos ------------------------------------------------------------------ */

export function SpellsTab({ me, sheet, blocked, openDice }: TabProps) {
  const setSlotUsed = useMutation(api.combat.setSlotUsed);
  const castSpell = useMutation(api.combat.castSpell);
  const { run, dialog } = useGameAction();
  const toast = useToast();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const t = useTerms();
  if (sheet === undefined) return <Loading />;
  const spells = sheet.spells
    .map((s) => ({ ...s, names: t.spell(s) }))
    .sort((a, b) => a.level - b.level || byPrimary(a.names, b.names));

  const ability =
    sheet.spellAbility !== null && isAbilityKey(sheet.spellAbility) ? sheet.spellAbility : null;
  const atk = ability === null ? 0 : spellAttackBonus(sheet.abilities, ability, sheet.level);
  const dc = ability === null ? null : spellSaveDc(sheet.abilities, ability, sheet.level);
  const slots = Object.entries(sheet.slots)
    .filter(([, s]) => s.total > 0)
    .sort(([a], [b]) => Number(a) - Number(b));
  const keyOf = (s: SheetSpell) => `${s.source}:${s.id}`;
  const open = sheet.spells.find((s) => keyOf(s) === openKey);

  async function cast(spell: SheetSpell, castLevel: number | undefined) {
    const r = await run((o) =>
      castSpell({
        combatantId: me._id,
        ...spellIds(spell),
        castLevel,
        replaceConcentration: o.replaceConcentration,
      }),
    );
    if (r === undefined) return;
    setOpenKey(null);
    const upcast = castLevel !== undefined && castLevel > spell.level;
    // El servidor devuelve el nombre en español, que es el que queda en el registro.
    const shownName = t.spell(spell).primary;
    toast(`Lanzas ${shownName}${upcast ? ` con un espacio de nivel ${castLevel}` : ''}.`);
    const formula = r.spell.damage === undefined ? null : normalizeDamage(r.spell.damage);
    if (formula === null) return;
    const bits: string[] = [];
    if (r.spell.resolution === 'save') {
      const name = t.ability(r.spell.saveAbility ?? '') ?? 'la salvación';
      bits.push(
        `Los objetivos tiran salvación de ${name}${dc === null ? '' : ` contra tu ${t.dc} ${dc}`}.`,
      );
    }
    if (upcast && r.spell.scaling) {
      // El texto del SRD trae su propio encabezado; no lo repetimos.
      bits.push(`A nivel superior: ${r.spell.scaling.replace(SRD_SCALING_HEADING, '')}`);
    }
    openDice({
      type: 'attack',
      actor: { id: me._id, name: me.name },
      title: r.spell.name,
      displayTitle: shownName,
      bonus: atk,
      damage: formula,
      damageType: r.spell.damageType ?? null,
      note: bits.join(' ') || null,
      damageOnly: r.spell.resolution !== 'attack',
    });
  }

  return (
    <div className={styles.stack}>
      <Blocked blocked={blocked} />
      {ability !== null && sheet.spells.length > 0 ? (
        <p className={styles.meta}>
          Ataque de conjuro {formatBonus(atk)} · {t.dc} {dc}
        </p>
      ) : null}
      <div>
        {slots.map(([level, s]) => (
          <div key={level} className={styles.slotRow}>
            <span>Nv {level}</span>
            {Array.from({ length: s.total }, (_, k) => {
              const available = k < s.total - s.used;
              return (
                <button
                  key={k}
                  type="button"
                  className={`${styles.gem} ${available ? '' : styles.gemUsed}`}
                  aria-label={`Espacio de nivel ${level}: ${available ? 'disponible. Toca para gastarlo' : 'gastado. Toca para recuperarlo'}`}
                  onClick={() =>
                    void run(() =>
                      setSlotUsed({ combatantId: me._id, level: Number(level), used: available }),
                    )
                  }
                >
                  <i />
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {sheet.spells.length === 0 ? (
        <p className={styles.meta}>{me.name.split(' ')[0]} no conoce conjuros.</p>
      ) : (
        <div className={styles.spells}>
          {spells.map((s) => (
            <button
              key={keyOf(s)}
              type="button"
              className={styles.stile}
              aria-label={`${s.names.primary}, ${levelLabel(s.level)}`}
              onClick={() => setOpenKey(keyOf(s))}
            >
              <span className={styles.ic}>
                <Icon name={spellIcon(s)} size={26} />
              </span>
              <span
                className={`${styles.lvg} ${s.level === 0 ? styles.lvgT : ''}`}
                aria-hidden="true"
              >
                {s.level === 0 ? 'T' : s.level}
              </span>
              <DualName names={s.names} primaryClassName={styles.t} />
              <span className={styles.d}>
                {s.damage ? `${s.damage} ${t.damageType(s.damageType ?? '')}` : s.time}
              </span>
              <span className={styles.src}>{s.source === 'srd' ? 'SRD' : 'Propio'}</span>
            </button>
          ))}
        </div>
      )}
      {open !== undefined ? (
        <SpellSheet
          key={keyOf(open)}
          spell={open}
          sheet={sheet}
          blocked={blocked}
          onClose={() => setOpenKey(null)}
          onCast={cast}
        />
      ) : null}
      {dialog}
    </div>
  );
}

/* Mesa ---------------------------------------------------------------------- */

export function TableTab({
  view,
  log,
  meId,
  onUndo,
}: {
  view: PlayerView;
  log: PlayerLogEntry[] | undefined;
  meId: string | undefined;
  onUndo: () => void;
}) {
  const cur = view.encounter.currentCombatantId;
  const rows = view.combatants.filter((c) => !c.retired);
  return (
    <div>
      <ol className={styles.order} aria-label="Orden de iniciativa">
        {rows.map((c) => (
          <li
            key={c._id}
            className={`${styles.row} ${c._id === cur ? styles.rowOn : ''}`}
            aria-current={c._id === cur ? 'true' : undefined}
          >
            <Token
              token={c.portrait}
              size={32}
              current={c._id === cur}
              defeated={c.kind === 'monster' && c.defeated}
            />
            <span className={styles.nm}>
              {c.name}
              {c._id === meId ? ' (tú)' : ''}
            </span>
            <span className={styles.st}>
              {c.kind === 'monster' ? (
                <>
                  {monsterStatus(c)}
                  <HpBar hp={c.hpBarPct} hpMax={100} />
                </>
              ) : c.dead === true ? (
                'Muerto'
              ) : (
                <b>
                  {c.hp}/{c.hpMax}
                </b>
              )}
            </span>
          </li>
        ))}
      </ol>
      <h3 className={styles.h4}>Últimos sucesos</h3>
      {log === undefined ? (
        <p role="status" className={styles.meta}>
          Cargando…
        </p>
      ) : log.length === 0 ? (
        <p className={styles.meta}>Aún no ha pasado nada.</p>
      ) : (
        <ol className={styles.log} aria-label="Últimos sucesos">
          {log.slice(0, 6).map((e) => (
            <li key={e.version}>{e.text}</li>
          ))}
        </ol>
      )}
      {view.canUndo ? (
        <div style={{ marginTop: 12 }}>
          <button type="button" className={ui.btn} onClick={onUndo}>
            Deshacer mi último movimiento
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* Hoja ---------------------------------------------------------------------- */

export function SheetTab({ me, sheet, blocked, openDice }: TabProps) {
  const t = useTerms();
  if (sheet === undefined) return <Loading />;
  const actor = { id: me._id, name: me.name };
  const pb = proficiencyBonus(sheet.level);
  return (
    <div className={styles.stack}>
      <Blocked blocked={blocked} />
      <section aria-label="Características">
        <div className={styles.abilities}>
          {ABILITIES.map((a) => (
            <div key={a.key} className={styles.ab}>
              {t.abilityShort(a.key)}
              <b>{formatBonus(abilityMod(sheet.abilities[a.key]))}</b>
              {sheet.abilities[a.key]}
            </div>
          ))}
        </div>
        <p className={styles.meta} style={{ marginTop: 8 }}>
          {t.proficiency} {formatBonus(pb)}
        </p>
      </section>
      <section aria-labelledby="h-sal">
        <h3 id="h-sal" className={styles.h4}>
          Salvaciones
        </h3>
        <ul className={styles.lines}>
          {ABILITIES.map((a) => {
            const bonus = saveBonus(sheet.abilities, a.key, sheet.saveProfs, sheet.level);
            return (
              <li key={a.key}>
                <button
                  type="button"
                  className={styles.lineBtn}
                  disabled={blocked}
                  aria-label={`Salvación de ${t.ability(a.key)} ${formatBonus(bonus)}`}
                  onClick={() =>
                    openDice({
                      type: 'check',
                      actor,
                      title: `Salvación de ${a.label}`,
                      displayTitle: `Salvación de ${t.ability(a.key)}`,
                      rollKind: 'save',
                      bonus,
                    })
                  }
                >
                  <span>
                    <span className={styles.mark} aria-hidden="true">
                      {sheet.saveProfs.includes(a.key) ? '●' : ''}
                    </span>
                    {t.ability(a.key)}
                  </span>
                  <b>{formatBonus(bonus)}</b>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="h-hab">
        <h3 id="h-hab" className={styles.h4}>
          Habilidades
        </h3>
        <ul className={styles.lines}>
          {SKILLS.map((s) => {
            const rank = skillRank(sheet.skillProfs, s.key);
            const bonus = skillBonus(sheet.abilities, s.key, sheet.skillProfs, sheet.level);
            return (
              <li key={s.key}>
                <button
                  type="button"
                  className={styles.lineBtn}
                  disabled={blocked}
                  aria-label={`${t.skill(s.key)} ${formatBonus(bonus)}`}
                  onClick={() =>
                    openDice({
                      type: 'check',
                      actor,
                      title: s.label,
                      displayTitle: t.skill(s.key),
                      rollKind: 'check',
                      bonus,
                    })
                  }
                >
                  <span>
                    <span className={styles.mark} aria-hidden="true">
                      {rank === 2 ? '◆' : rank === 1 ? '●' : ''}
                    </span>
                    {t.skill(s.key)}
                  </span>
                  <b>{formatBonus(bonus)}</b>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="h-ras">
        <h3 id="h-ras" className={styles.h4}>
          Rasgos
        </h3>
        <p className={styles.prose2}>{sheet.features || 'Sin rasgos.'}</p>
      </section>
    </div>
  );
}
