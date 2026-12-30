import { useEffect, useId, useRef, useState } from 'react';
import { imageErrorText, useTokenPhrases } from '../content/phrases/tokens';
import ui from '../ui/ui.module.css';
import { ImageCropper } from './ImageCropper';
import { Token } from './Token';
import { IMAGE_ERRORS, checkFile, loadImage, type LoadedImage } from './image';
import {
  HERO_KEYS,
  MONSTER_KEYS,
  SWATCHES,
  SWATCH_KEYS,
  type PoolSelection,
  type PortraitKey,
  type SwatchKey,
} from './keys';
import styles from './tokens.module.css';

/** Lo elegido: un retrato con color, o una imagen ya recortada a 512×512 pendiente de subir. */
export type TokenSelection = PoolSelection | { kind: 'image'; blob: Blob; previewUrl: string };

type Props = {
  /** `heroes`: jugadores (12 héroes). `all`: Master, monstruos primero y luego héroes (DISENO §15.6). */
  allowed: 'heroes' | 'all';
  value: TokenSelection | null;
  onChange: (next: TokenSelection) => void;
  /** Color por defecto al elegir un retrato sin color previo. */
  defaultColor?: SwatchKey;
};

/** Selector de token: galería con colores y subida de imagen con recorte (DISENO §15.4). */
export function TokenPicker({ allowed, value, onChange, defaultColor = 'azul' }: Props) {
  const [tab, setTab] = useState<'gallery' | 'upload'>(
    value?.kind === 'image' ? 'upload' : 'gallery',
  );
  const [color, setColor] = useState<SwatchKey>(
    value?.kind === 'pool' ? value.color : defaultColor,
  );
  const [loaded, setLoaded] = useState<LoadedImage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const p = useTokenPhrases();

  // Libera la URL de vista previa de la imagen cuando se sustituye o se desmonta.
  const lastPreview = useRef<string | null>(null);
  useEffect(() => {
    const url = value?.kind === 'image' ? value.previewUrl : null;
    if (lastPreview.current && lastPreview.current !== url)
      URL.revokeObjectURL(lastPreview.current);
    lastPreview.current = url;
  }, [value]);

  const selectedKey = value?.kind === 'pool' ? value.key : null;

  function pick(key: PortraitKey) {
    onChange({ kind: 'pool', key, color });
  }
  function pickColor(next: SwatchKey) {
    setColor(next);
    if (value?.kind === 'pool') onChange({ ...value, color: next });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    const bad = checkFile(file);
    if (bad) return setError(bad);
    try {
      setLoaded(await loadImage(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : IMAGE_ERRORS.decode);
    }
  }

  function renderGrid(keys: readonly PortraitKey[], title?: string) {
    return (
      <>
        {title ? <p className={styles.groupTitle}>{title}</p> : null}
        <div className={styles.grid}>
          {keys.map((key) => (
            <button
              key={key}
              type="button"
              className={`${styles.pick} ${selectedKey === key ? styles.pickOn : ''}`}
              aria-label={p.portraits[key]}
              aria-pressed={selectedKey === key}
              onClick={() => pick(key)}
            >
              <Token token={{ kind: 'pool', key, color }} size={64} />
              {selectedKey === key ? (
                <span className={styles.check} aria-hidden="true">
                  ✓
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </>
    );
  }

  const previewToken =
    value?.kind === 'image'
      ? ({ kind: 'upload', url: value.previewUrl } as const)
      : value?.kind === 'pool'
        ? value
        : null;

  return (
    <div className={styles.picker}>
      <div className={styles.preview}>
        <Token token={previewToken} size={96} label={p.preview} />
      </div>
      <div className={styles.tabs} role="tablist" aria-label={p.source}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'gallery'}
          className={`${styles.tab} ${tab === 'gallery' ? styles.tabOn : ''}`}
          onClick={() => setTab('gallery')}
        >
          {p.gallery}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'upload'}
          className={`${styles.tab} ${tab === 'upload' ? styles.tabOn : ''}`}
          onClick={() => setTab('upload')}
        >
          {p.upload}
        </button>
      </div>

      {tab === 'gallery' ? (
        <>
          {allowed === 'all' ? (
            <>
              {renderGrid(MONSTER_KEYS, p.monsters)}
              {renderGrid(HERO_KEYS, p.heroes)}
            </>
          ) : (
            renderGrid(HERO_KEYS)
          )}
          <div className={styles.swatches} role="group" aria-label={p.background}>
            {SWATCH_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                className={`${styles.swatchBtn} ${color === k ? styles.swatchOn : ''}`}
                aria-label={p.swatches[k]}
                aria-pressed={color === k}
                onClick={() => pickColor(k)}
              >
                <span
                  className={styles.swatch}
                  style={{
                    background: `radial-gradient(circle at 50% 35%, ${SWATCHES[k][0]}, ${SWATCHES[k][1]})`,
                  }}
                />
              </button>
            ))}
          </div>
        </>
      ) : loaded ? (
        <ImageCropper
          image={loaded}
          onCancel={() => setLoaded(null)}
          onDone={(blob) => {
            onChange({ kind: 'image', blob, previewUrl: URL.createObjectURL(blob) });
            setLoaded(null);
          }}
        />
      ) : (
        <div className={styles.drop}>
          <input
            id={inputId}
            ref={fileRef}
            className={styles.fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label={p.chooseImage}
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button type="button" className={ui.btn} onClick={() => fileRef.current?.click()}>
            {p.chooseImage}
          </button>
          <p className={ui.meta}>{p.formats}</p>
          {error ? (
            <p role="alert" className={ui.error}>
              {imageErrorText(error, p)}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
