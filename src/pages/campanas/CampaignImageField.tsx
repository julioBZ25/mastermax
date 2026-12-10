import { useEffect, useId, useRef, useState } from 'react';
import { checkFile, loadImage, renderResized } from '../../tokens/image';
import ui from '../../ui/ui.module.css';
import { Thumb } from './Thumb';
import styles from './campanas.module.css';

/** Imagen elegida: ya reducida a 1200 px de ancho, lista para subir. */
export type PickedImage = { blob: Blob; previewUrl: string };

type Props = {
  value: PickedImage | null;
  /** Imagen que la campaña ya tiene (para mostrarla mientras no se elija otra). */
  currentUrl?: string | null;
  onChange: (next: PickedImage | null) => void;
  /** Muestra "Quitar imagen" cuando hay una guardada. */
  onRemoveCurrent?: () => void;
  disabled?: boolean;
};

/** Campo de imagen de campaña: PNG, JPG o WEBP de hasta 5 MB; se reduce a 1200 px de ancho sin recortar. */
export function CampaignImageField({
  value,
  currentUrl,
  onChange,
  onRemoveCurrent,
  disabled,
}: Props) {
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Libera la URL de vista previa al sustituirla o desmontar.
  const lastPreview = useRef<string | null>(null);
  useEffect(() => {
    const url = value?.previewUrl ?? null;
    if (lastPreview.current && lastPreview.current !== url)
      URL.revokeObjectURL(lastPreview.current);
    lastPreview.current = url;
  }, [value]);
  useEffect(
    () => () => {
      if (lastPreview.current) URL.revokeObjectURL(lastPreview.current);
    },
    [],
  );

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    const bad = checkFile(file);
    if (bad) return setError(bad);
    setBusy(true);
    try {
      const blob = await renderResized(await loadImage(file));
      onChange({ blob, previewUrl: URL.createObjectURL(blob) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la imagen.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const shown = value?.previewUrl ?? currentUrl ?? null;
  return (
    <div className={ui.stack}>
      <span className={ui.text}>Imagen (opcional)</span>
      <div className={styles.imageField}>
        <Thumb url={shown} large />
        <input
          id={inputId}
          ref={fileRef}
          className={styles.fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={disabled || busy}
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <label
          htmlFor={inputId}
          className={ui.btn}
          aria-disabled={disabled || busy}
          style={{ cursor: 'pointer' }}
        >
          {busy ? 'Procesando…' : shown ? 'Cambiar imagen' : 'Subir imagen'}
        </label>
        {value ? (
          <button type="button" className={ui.btn} onClick={() => onChange(null)}>
            Descartar
          </button>
        ) : currentUrl && onRemoveCurrent ? (
          <button type="button" className={`${ui.btn} ${ui.danger}`} onClick={onRemoveCurrent}>
            Quitar imagen
          </button>
        ) : null}
      </div>
      <p className={ui.meta}>PNG, JPG o WEBP de hasta 5 MB.</p>
      {error ? (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
