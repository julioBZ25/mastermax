import { Link } from 'react-router-dom';
import styles from '../ui/ui.module.css';

/** Marcador de posición: unirse con código o QR llega con el lobby de sesión. */
export function Unirse() {
  return (
    <main className={styles.shell}>
      <div className={`${styles.column} ${styles.centered}`}>
        <h1 className={styles.title}>Unirse a una sesión</h1>
        <section className={`${styles.frame} ${styles.stack}`}>
          <p className={styles.text}>Disponible pronto</p>
          <Link to="/" className={`${styles.btn} ${styles.primary}`}>
            Volver al inicio
          </Link>
        </section>
      </div>
    </main>
  );
}
