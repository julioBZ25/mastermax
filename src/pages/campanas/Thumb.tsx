import { Icon } from '../../ui/icons';
import styles from './campanas.module.css';

/** Miniatura de campaña: la imagen o un marcador con un escudo. */
export function Thumb({ url, large = false }: { url: string | null; large?: boolean }) {
  return (
    <span
      className={`${styles.thumb} ${large ? styles.thumbLarge : ''}`}
      style={url ? { backgroundImage: `url("${url}")` } : undefined}
      aria-hidden="true"
    >
      {url ? null : <Icon name="shield" size={large ? 32 : 26} />}
    </span>
  );
}
