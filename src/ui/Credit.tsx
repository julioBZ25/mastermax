import styles from './credit.module.css';

/** Marca del autor de la app. El año es el de publicación, fijo. */
export function Credit() {
  return (
    <p className={styles.credit} data-testid="credit">
      © 2026{' '}
      <a className={styles.name} href="https://hyus.dev" target="_blank" rel="noopener noreferrer">
        Hyus
      </a>
      . Todos los derechos reservados.
    </p>
  );
}
