import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { imageErrorText, useTokenPhrases } from '../content/phrases/tokens';
import ui from '../ui/ui.module.css';
import {
  IMAGE_ERRORS,
  MAX_ZOOM,
  MIN_ZOOM,
  drawCrop,
  initialCrop,
  panCrop,
  renderToken,
  type Crop,
  type LoadedImage,
} from './image';
import styles from './tokens.module.css';

const VIEWPORT = 200;
const PREVIEW = 48;

type Props = {
  image: LoadedImage;
  onDone: (blob: Blob) => void;
  onCancel: () => void;
};

/** Recorte circular: arrastrar para mover, deslizador para el zoom (DISENO §15.4). */
export function ImageCropper({ image, onDone, onCancel }: Props) {
  const p = useTokenPhrases();
  const [crop, setCrop] = useState<Crop>(() => initialCrop(image.width, image.height));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mainRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    for (const [canvas, size] of [
      [mainRef.current, VIEWPORT],
      [previewRef.current, PREVIEW],
    ] as const) {
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) drawCrop(ctx, image.el, image.width, image.height, crop, size);
    }
  }, [crop, image]);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    drag.current = { x: e.clientX, y: e.clientY };
    setCrop((c) => panCrop(image.width, image.height, c, dx, dy, VIEWPORT));
  }
  const endDrag = () => {
    drag.current = null;
  };

  async function use() {
    setBusy(true);
    setError(null);
    try {
      onDone(await renderToken(image, crop));
    } catch (e) {
      setError(e instanceof Error ? e.message : IMAGE_ERRORS.decode);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.picker}>
      <div
        className={styles.crop}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        role="img"
        aria-label={p.dragToFrame}
      >
        <canvas ref={mainRef} width={VIEWPORT} height={VIEWPORT} />
      </div>
      <div className={styles.cropRow}>
        <label className={styles.zoom}>
          Zoom
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={crop.zoom}
            onChange={(e) => {
              const zoom = Number(e.target.value);
              setCrop((c) => panCrop(image.width, image.height, { ...c, zoom }, 0, 0, VIEWPORT));
            }}
          />
        </label>
        <canvas
          ref={previewRef}
          className={styles.thumb}
          width={PREVIEW}
          height={PREVIEW}
          aria-label={p.cropPreview}
        />
      </div>
      {error ? (
        <p role="alert" className={ui.error}>
          {imageErrorText(error, p)}
        </p>
      ) : null}
      <div className={ui.row}>
        <button type="button" className={ui.btn} onClick={onCancel} disabled={busy}>
          {p.chooseAnother}
        </button>
        <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={use} disabled={busy}>
          {busy ? p.preparing : p.useImage}
        </button>
      </div>
    </div>
  );
}
