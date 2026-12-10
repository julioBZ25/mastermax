import { useState } from 'react';
import { CLASS_SUGGESTIONS, LIMITS, SPECIES_SUGGESTIONS, totalLevel } from '../../../rules/sheet';
import { Icon } from '../../../ui/icons';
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

/** Paso 1: nombre, especie, clases con nivel y token (solo héroes + subida). */
export function Identidad({ character, onSave }: Props) {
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
      level: toInt(r.level, 'El nivel'),
    }));
    if (name.trim() === '') throw new Error('El personaje necesita un nombre.');
    if (classes.some((c) => c.name === '')) throw new Error('Cada clase necesita un nombre.');
    if (totalLevel(classes) > LIMITS.levelMax) {
      throw new Error(`El nivel total no puede pasar de ${LIMITS.levelMax}.`);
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
    <StepShell
      title="Identidad"
      intro="Todo se puede cambiar después. Cada paso se guarda al seguir."
      onSubmit={submit}
    >
      <label className={ui.field}>
        Nombre
        <input
          className={ui.input}
          value={name}
          maxLength={LIMITS.nameMax}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <label className={ui.field}>
        Especie
        <input
          className={ui.input}
          value={species}
          maxLength={LIMITS.nameMax}
          list="especies-srd"
          autoComplete="off"
          placeholder="Elige una o escribe la tuya"
          onChange={(e) => setSpecies(e.target.value)}
        />
        <datalist id="especies-srd">
          {SPECIES_SUGGESTIONS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </label>

      <fieldset className={ui.stack} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <legend className={ui.text} style={{ padding: 0, marginBottom: 'var(--space-2)' }}>
          Clases y nivel
        </legend>
        {rows.map((r, i) => (
          <div key={r.key} className={styles.classRow}>
            <label className={ui.field}>
              {`Clase ${i + 1}`}
              <input
                className={ui.input}
                value={r.name}
                list="clases-srd"
                maxLength={LIMITS.nameMax}
                autoComplete="off"
                onChange={(e) => setRow(r.key, { name: e.target.value })}
              />
            </label>
            <label className={ui.field}>
              {`Nivel ${i + 1}`}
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
              aria-label={`Quitar clase ${i + 1}`}
              disabled={rows.length === 1}
              onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
            >
              ×
            </button>
          </div>
        ))}
        <datalist id="clases-srd">
          {CLASS_SUGGESTIONS.map((c) => (
            <option key={c.name} value={c.name} />
          ))}
        </datalist>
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
            <Icon name="plus" size={18} /> Añadir clase
          </button>
          <span className={ui.meta}>Nivel total: {total}</span>
        </div>
      </fieldset>

      <div className={ui.stack}>
        <span className={ui.text}>Token</span>
        <div className={ui.row}>
          <Token token={current} size={72} label="Token actual" />
          {character !== null ? (
            <button type="button" className={ui.btn} onClick={() => setPicking((p) => !p)}>
              {picking ? 'Cerrar' : 'Cambiar token'}
            </button>
          ) : null}
        </div>
        {picking ? <TokenPicker allowed="heroes" value={token} onChange={setToken} /> : null}
      </div>
    </StepShell>
  );
}
