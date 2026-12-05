import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useUiStore } from '../store/ui';
import styles from './Page.module.css';

export function Inicio() {
  const registerVisit = useUiStore((s) => s.registerVisit);
  useEffect(() => {
    registerVisit();
  }, [registerVisit]);

  return (
    <main className={styles.page}>
      <h1 className={styles.wordmark}>MasterMax</h1>
      <p className={styles.subtitle}>Tu mesa de rol, sincronizada.</p>
      <div className={styles.actions}>
        <Link to="/acceso" className={styles.button}>
          Acceder
        </Link>
      </div>
      <p className={styles.footer}>Compatible con la quinta edición</p>
    </main>
  );
}
