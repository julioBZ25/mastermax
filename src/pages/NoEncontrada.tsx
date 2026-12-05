import { Link } from 'react-router-dom';
import styles from './Page.module.css';

export function NoEncontrada() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Página no encontrada</h1>
      <p className={styles.subtitle}>El camino que buscas no existe en este mapa.</p>
      <Link to="/" className={styles.button}>
        Volver al inicio
      </Link>
    </main>
  );
}
