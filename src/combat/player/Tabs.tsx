import { useMutation } from 'convex/react';
import { useCallback, useState } from 'react';
import { api } from '../../../convex/_generated/api';
import { ABILITIES, levelName } from '../../content/catalog';
import { castingTimeLabel } from '../../content/phrases/catalog';
import { damageTypeName, useCombatPhrases } from '../../content/phrases/combat';
import { useCounterPhrases } from '../../content/phrases/counters';
import { CounterList } from '../../counters/CounterList';
import { byPrimary, termsFor, useTerms } from '../../content/terms';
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
import type { AreaDraft } from '../area/contract';
import type { DiceRequest } from '../DiceModal';
import { HpBar } from '../HpBar';
import { attackIcon } from '../model';
import { HelpLabels, WithHelp } from '../../ui/Glossary';
import { DualName } from '../../ui/DualName';
import { combatantNames, inLang } from '../names';
import { errorText, useGameAction } from '../useGameAction';
import {
  monsterStatus,
  spellIcon,
  type Me,
  type PlayerLogEntry,
  type PlayerView,
  type Sheet,
  type SheetSpell,
} from './model';
import { reactionStateOf } from '../reaction';
import { SpellSheet, spellIds } from './SpellSheet';
import styles from './player.module.css';
import { toFeet, toFeetMaybe } from '../../content/distance';

const SRD_SCALING_HEADING =
  /^(?:Con un espacio de conjuro de nivel superior|Using a Higher-Level Spell Slot)\.\s*/;

type TabProps = {
  me: Me;
  sheet: Sheet | undefined;
  /** Salvación contra muerte pendiente: todo lo demás queda deshabilitado. */
  blocked: boolean;
  openDice: (r: DiceRequest) => void;
  /** Conjuro con salvación y daño: lo resuelve el diálogo de área (§6.12). */
  openArea: (draft: AreaDraft) => void;
  inRounds: boolean;
  isMine: boolean;
};

function Loading() {
  const p = useCombatPhrases();
  return (
    <p role="status" className={styles.meta}>
      {p.loadingSheet}
    </p>
  );
}

function Blocked({ blocked }: { blocked: boolean }) {
  const p = useCombatPhrases();
  return blocked ? (
    <p className={styles.block} role="status">
      {p.blocked}
    </p>
  ) : null;
}

/* Acciones ------------------------------------------------------------------ */

export function ActionsTab({ me, sheet, blocked, openDice }: TabProps) {
  const p = useCombatPhrases();
  const { lang } = useTerms();
  if (sheet === undefined) return <Loading />;
  const withNotes = sheet.attacks.filter((a) => a.note);
  return (
    <div className={styles.stack}>
      <Blocked blocked={blocked} />
      {sheet.attacks.length === 0 ? (
        <p className={styles.meta}>{p.noAttacks}</p>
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
          <b>{a.name}:</b> {toFeetMaybe(a.note, lang)}
        </p>
      ))}
    </div>
  );
}

/* Hechizos ------------------------------------------------------------------ */

export function SpellsTab(props: TabProps) {
  const { me, sheet, blocked, openDice, openArea, inRounds, isMine } = props;
  const setSlotUsed = useMutation(api.combat.setSlotUsed);
  const castSpell = useMutation(api.combat.castSpell);
  const { run, dialog } = useGameAction();
  const toast = useToast();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const t = useTerms();
  const p = useCombatPhrases();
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

  async function cast(
    spell: SheetSpell,
    castLevel: number | undefined,
    scalingEn: string | null | undefined,
    useReaction: boolean | undefined,
  ) {
    // Los textos que responde el servidor están en español: en inglés se arman aquí.
    const shownName = t.spell(spell).primary;
    const r = await run(
      (o) =>
        castSpell({
          combatantId: me._id,
          ...spellIds(spell),
          castLevel,
          replaceConcentration: o.replaceConcentration,
          useReaction,
        }),
      t.lang === 'en'
        ? {
            confirmText: (currentEn) =>
              p.replaceConcentration(me.name, currentEn ?? '…', shownName),
          }
        : {},
    );
    if (r === undefined) return;
    setOpenKey(null);
    const upcast = castLevel !== undefined && castLevel > spell.level;
    toast(p.youCast(shownName, upcast ? castLevel : undefined));
    if (r.spell.damage === undefined) return;
    // Los dados ya sumados (§6.12) valen para ataques y salvaciones.
    const summed = r.spell.resolution === 'attack' || r.area ? r.damageFormula : null;
    const formula = normalizeDamage(summed ?? r.spell.damage);
    if (formula === null) return;
    // El texto del SRD trae su propio encabezado; no lo repetimos.
    const scaling = r.spell.scaling
      ? (scalingEn ?? r.spell.scaling).replace(SRD_SCALING_HEADING, '')
      : null;
    // `null`: el texto de nivel superior no se entendió.
    const notUnderstood = (r.damageScaled ?? null) === null;
    if (r.area && r.area.dc !== null) {
      openArea({
        casterId: me._id,
        casterName: me.name,
        name: r.spell.name,
        nameEn: r.spell.nameEn ?? spell.nameEn ?? undefined,
        displayName: shownName,
        saveAbility: r.area.saveAbility,
        dc: r.area.dc,
        formula,
        scaled: r.damageScaled ?? null,
        scalingNote:
          scaling !== null && (upcast || notUnderstood) ? p.atHigherLevels(scaling) : null,
        damageType: r.spell.damageType,
        onSave: r.area.onSave,
      });
      return;
    }
    const bits: string[] = [];
    // Sin CD (la hoja no dice con qué lanza) no hay área: queda el diálogo de daño.
    if (r.area) bits.push(p.noSpellAbility);
    if (r.spell.resolution === 'save') {
      bits.push(p.targetsSave(t.ability(r.spell.saveAbility ?? ''), dc));
    }
    const explain =
      r.spell.resolution === 'attack' ? notUnderstood && (upcast || spell.level === 0) : upcast;
    if (explain && scaling !== null) bits.push(p.atHigherLevels(scaling));
    openDice({
      type: 'attack',
      actor: { id: me._id, name: me.name },
      title: r.spell.name,
      titleEn: r.spell.nameEn ?? spell.nameEn ?? undefined,
      displayTitle: shownName,
      bonus: atk,
      damage: formula,
      damageType: r.spell.damageType ?? null,
      note: bits.join(' ') || null,
      damageOnly: r.spell.resolution !== 'attack',
      fromSpell: true,
    });
  }

  return (
    <div className={styles.stack}>
      <Blocked blocked={blocked} />
      {ability !== null && sheet.spells.length > 0 ? (
        <p className={styles.meta}>{p.spellStats(formatBonus(atk), dc)}</p>
      ) : null}
      <div>
        {slots.length > 0 ? <HelpLabels items={[['spellSlot', t.spellSlots]]} /> : null}
        {slots.map(([level, s]) => (
          <div key={level} className={styles.slotRow}>
            <span>{p.slotShort(level)}</span>
            {Array.from({ length: s.total }, (_, k) => {
              const available = k < s.total - s.used;
              return (
                <button
                  key={k}
                  type="button"
                  className={`${styles.gem} ${available ? '' : styles.gemUsed}`}
                  aria-label={p.slotAria(level, available)}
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
        <p className={styles.meta}>{p.noSpells(me.name.split(' ')[0]!)}</p>
      ) : (
        <div className={styles.spells}>
          {spells.map((s) => (
            <button
              key={keyOf(s)}
              type="button"
              className={styles.stile}
              aria-label={`${s.names.primary}, ${levelName(s.level, t)}`}
              onClick={() => setOpenKey(keyOf(s))}
            >
              <span className={styles.ic}>
                <Icon name={spellIcon(s)} size={26} />
              </span>
              <span
                className={`${styles.lvg} ${s.level === 0 ? styles.lvgT : ''}`}
                aria-hidden="true"
              >
                {s.level === 0 ? p.cantripShort : s.level}
              </span>
              <DualName names={s.names} primaryClassName={styles.t} />
              <span className={styles.d}>
                {s.damage
                  ? `${s.damage} ${damageTypeName(t, s.damageType ?? '')}`
                  : castingTimeLabel(s.time, t.lang)}
              </span>
              <span className={styles.src}>{s.source === 'srd' ? 'SRD' : p.own}</span>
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
          reaction={inRounds ? reactionStateOf(me) : undefined}
          offTurn={!isMine}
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
  const t = useTerms();
  const p = useCombatPhrases();
  const rows = view.combatants.filter((c) => !c.retired);
  return (
    <div>
      <ol className={styles.order} aria-label={p.initiativeOrder}>
        {rows.map((c) => {
          const names = combatantNames(t, c);
          return (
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
                <DualName
                  names={
                    c._id === meId ? { ...names, primary: `${names.primary} ${p.you}` } : names
                  }
                />
              </span>
              <span className={styles.st}>
                {c.kind === 'monster' ? (
                  <>
                    {monsterStatus(c, t)}
                    <HpBar hp={c.hpBarPct} hpMax={100} />
                  </>
                ) : c.dead === true ? (
                  p.dead
                ) : (
                  <b>
                    {c.hp}/{c.hpMax}
                  </b>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <h3 className={styles.h4}>{p.latestEvents}</h3>
      {log === undefined ? (
        <p role="status" className={styles.meta}>
          {p.loading}
        </p>
      ) : log.length === 0 ? (
        <p className={styles.meta}>{p.nothingYet}</p>
      ) : (
        <ol className={styles.log} aria-label={p.latestEvents}>
          {log.slice(0, 6).map((e) => (
            <li key={e.version}>{inLang(t, e.text, e.textEn)}</li>
          ))}
        </ol>
      )}
      {view.canUndo ? (
        <div style={{ marginTop: 12 }}>
          <button type="button" className={ui.btn} onClick={onUndo}>
            {p.undoMyLast}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* Hoja ---------------------------------------------------------------------- */

export function SheetTab({ me, sheet, blocked, openDice }: TabProps) {
  const t = useTerms();
  const p = useCombatPhrases();
  const counterP = useCounterPhrases();
  const changeCounter = useMutation(api.combat.changeCounter);
  const toast = useToast();
  const onCounterError = useCallback((e: unknown) => toast(errorText(e, p)), [toast, p]);
  if (sheet === undefined) return <Loading />;
  const actor = { id: me._id, name: me.name };
  const counters = sheet.counters ?? [];
  const pb = proficiencyBonus(sheet.level);
  return (
    <div className={styles.stack}>
      <Blocked blocked={blocked} />
      {counters.length > 0 ? (
        <section aria-labelledby="h-usos">
          <h3 id="h-usos" className={styles.h4}>
            {counterP.title}
          </h3>
          <CounterList
            counters={counters}
            classes={sheet.classes}
            disabled={blocked}
            onError={onCounterError}
            onChange={(counterId, delta) =>
              changeCounter({ combatantId: me._id, counterId, delta })
            }
          />
        </section>
      ) : null}
      <section aria-label={p.abilities}>
        <HelpLabels items={[['modifier', p.abilities]]} />
        <div className={styles.abilities}>
          {ABILITIES.map((a) => (
            <div key={a.key} className={styles.ab}>
              {t.abilityShort(a.key)}
              <b>{formatBonus(abilityMod(sheet.abilities[a.key]))}</b>
              {sheet.abilities[a.key]}
            </div>
          ))}
        </div>
        <WithHelp term="proficiency">
          <p className={styles.meta} style={{ marginTop: 8 }}>
            {t.proficiency} {formatBonus(pb)}
          </p>
        </WithHelp>
      </section>
      <section aria-labelledby="h-sal">
        <WithHelp term="savingThrow">
          <h3 id="h-sal" className={styles.h4}>
            {p.saves}
          </h3>
        </WithHelp>
        <ul className={styles.lines}>
          {ABILITIES.map((a) => {
            const bonus = saveBonus(sheet.abilities, a.key, sheet.saveProfs, sheet.level);
            return (
              <li key={a.key}>
                <button
                  type="button"
                  className={styles.lineBtn}
                  disabled={blocked}
                  aria-label={`${p.abilitySave(t.ability(a.key)!)} ${formatBonus(bonus)}`}
                  onClick={() =>
                    openDice({
                      type: 'check',
                      actor,
                      title: `Salvación de ${a.label}`,
                      titleEn: `${termsFor('en').ability(a.key)} Saving Throw`,
                      displayTitle: p.abilitySave(t.ability(a.key)!),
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
        <WithHelp term="skillCheck">
          <h3 id="h-hab" className={styles.h4}>
            {p.skills}
          </h3>
        </WithHelp>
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
                      titleEn: termsFor('en').skill(s.key),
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
          {p.features}
        </h3>
        <p className={styles.prose2}>{toFeet(sheet.features, t.lang) || p.noFeatures}</p>
      </section>
    </div>
  );
}
