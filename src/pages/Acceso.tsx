import { Link } from 'react-router-dom';
import styles from './Page.module.css';

export function Acceso() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Acceso</h1>
      <p className={styles.subtitle}>Aquí podrás entrar a tu cuenta. Próximamente.</p>
      <Link to="/" className={styles.button}>
        Volver al inicio
      </Link>
    </main>
  );
}
