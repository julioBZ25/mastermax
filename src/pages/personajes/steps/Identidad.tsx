import { useState } from 'react';
import { useCharacterPhrases } from '../../../content/phrases/characters';
import { useTerms } from '../../../content/terms';
import { CLASS_SUGGESTIONS, LIMITS, SPECIES_SUGGESTIONS, totalLevel } from '../../../rules/sheet';
import { Icon } from '../../../ui/icons';
import { SelectOrOther } from '../../../ui/SelectOrOther';
import ui from '../../../ui/ui.module.css';
import { Token } from '../../../tokens/Token';
import { TokenPicker, type TokenSelection } from '../../../tokens/TokenPicker';
import { DEFAULT_HERO_TOKEN, type TokenView } from '../../../tokens/keys';
import styles from '../personajes.module.css';
import { StepShell, toInt, type CharacterDoc } from '../shared';

export type IdentityData = {
  name: string;
  species?: string;
  classes: { name: string; level: number }[];
};

type Props = {
  character: CharacterDoc | null;
  /** `token` solo viene si la persona lo cambió (o es un personaje nuevo). */
  onSave: (data: IdentityData, token: TokenSelection | null) => Promise<void>;
};

type Row = { key: number; name: string; level: string };

const CLASS_NAMES: readonly string[] = CLASS_SUGGESTIONS.map((c) => c.name);

/** Paso 1: nombre, especie, clases con nivel y token (solo héroes + subida). */
export function Identidad({ character, onSave }: Props) {
  const t = useTerms();
  const p = useCharacterPhrases();
  const [name, setName] = useState(character?.name ?? '');
  const [species, setSpecies] = useState(character?.species ?? '');
  const [rows, setRows] = useState<Row[]>(() =>
    character && character.classes.length > 0
      ? character.classes.map((c, i) => ({ key: i, name: c.name, level: String(c.level) }))
      : [{ key: 0, name: '', level: '1' }],
  );
  const [nextKey, setNextKey] = useState(rows.length);
  const [token, setToken] = useState<TokenSelection | null>(character ? null : DEFAULT_HERO_TOKEN);
  const [picking, setPicking] = useState(character === null);

  const total = rows.reduce((sum, r) => sum + (Number.parseInt(r.level, 10) || 0), 0);

  function setRow(key: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  async function submit() {
    const classes = rows.map((r) => ({
      name: r.name.trim(),
      level: toInt(r.level, p.levelValue, p),
    }));
    if (name.trim() === '') throw new Error(p.needsName);
    if (classes.some((c) => c.name === '')) throw new Error(p.classNeedsName);
    if (totalLevel(classes) > LIMITS.levelMax) {
      throw new Error(p.totalLevelMax(LIMITS.levelMax));
    }
    await onSave({ name: name.trim(), species: species.trim() || undefined, classes }, token);
  }

  const current: TokenView | null =
    token === null
      ? (character?.token ?? null)
      : token.kind === 'image'
        ? { kind: 'upload', url: token.previewUrl }
        : token;

  return (
    <StepShell title={p.stepTitles[0]!} intro={p.identityIntro} onSubmit={submit}>
      <label className={ui.field}>
        {p.name}
        <input
          className={ui.input}
          value={name}
          maxLength={LIMITS.nameMax}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <SelectOrOther
        label={p.speciesField}
        otherLabel={p.speciesOwn}
        emptyLabel={p.noSpecies}
        otherOptionLabel={p.otherSpecies}
        options={SPECIES_SUGGESTIONS}
        labelOf={t.species}
        value={species}
        maxLength={LIMITS.nameMax}
        onChange={setSpecies}
      />

      <fieldset className={ui.stack} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <legend className={ui.text} style={{ padding: 0, marginBottom: 'var(--space-2)' }}>
          {p.classesAndLevel}
        </legend>
        {rows.map((r, i) => (
          <div key={r.key} className={styles.classRow}>
            <SelectOrOther
              label={p.classN(i + 1)}
              otherLabel={p.classOwn(i + 1)}
              emptyLabel={p.chooseClass}
              otherOptionLabel={p.otherClass}
              options={CLASS_NAMES}
              labelOf={t.className}
              value={r.name}
              maxLength={LIMITS.nameMax}
              otherClassName={styles.classOther}
              onChange={(name) => setRow(r.key, { name })}
            />
            <label className={ui.field}>
              {p.levelN(i + 1)}
              <input
                className={ui.input}
                type="number"
                inputMode="numeric"
                min={1}
                max={LIMITS.levelMax}
                value={r.level}
                onChange={(e) => setRow(r.key, { level: e.target.value })}
              />
            </label>
            <button
              type="button"
              className={`${ui.btn} ${styles.iconBtn}`}
              aria-label={p.removeClass(i + 1)}
              disabled={rows.length === 1}
              onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
            >
              ×
            </button>
          </div>
        ))}
        <div className={ui.row}>
          <button
            type="button"
            className={ui.btn}
            disabled={rows.length >= LIMITS.maxClasses}
            onClick={() => {
              setRows((rs) => [...rs, { key: nextKey, name: '', level: '1' }]);
              setNextKey(nextKey + 1);
            }}
          >
            <Icon name="plus" size={18} /> {p.addClass}
          </button>
          <span className={ui.meta}>{p.totalLevel(total)}</span>
        </div>
      </fieldset>

      <div className={ui.stack}>
        <span className={ui.text}>Token</span>
        <div className={ui.row}>
          <Token token={current} size={72} label={p.currentToken} />
          {character !== null ? (
            <button type="button" className={ui.btn} onClick={() => setPicking((p) => !p)}>
              {picking ? p.close : p.changeToken}
            </button>
          ) : null}
        </div>
        {picking ? <TokenPicker allowed="heroes" value={token} onChange={setToken} /> : null}
      </div>
    </StepShell>
  );
}
