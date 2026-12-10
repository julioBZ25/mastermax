import { useSignInWithEmailMagicLink } from '@convex-dev/auth/methods/email-magic-link/react';
import { useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import styles from '../ui/ui.module.css';

function linkErrorMessage(error: string): string {
  switch (error) {
    case 'MISSING_SECRET':
      return 'Abre el enlace en el mismo navegador donde lo pediste.';
    case 'INVALID_CHALLENGE':
      return 'El enlace caducó o ya se usó. Pide uno nuevo.';
    case 'INCORRECT_CODE':
      return 'Este no es el enlace más reciente. Abre el último correo que te enviamos.';
    default:
      return 'No pudimos validar el enlace. Pide uno nuevo.';
  }
}

function Landing({ code }: { code: string }) {
  const state = useSignInWithEmailMagicLink(api.auth, { emailCode: code });
  const navigate = useNavigate();
  useEffect(() => {
    if (state.status === 'complete') void navigate('/', { replace: true });
  }, [state.status, navigate]);

  if (state.status === 'error') {
    return (
      <>
        <p role="alert" className={styles.error}>
          {linkErrorMessage(state.userError.error)}
        </p>
        <Link to="/acceso" className={`${styles.btn} ${styles.primary}`}>
          Pedir otro enlace
        </Link>
      </>
    );
  }
  return (
    <p role="status" className={styles.text}>
      Entrando…
    </p>
  );
}

/** Página a la que llega el enlace del correo (`/acceso/enlace?code=…`). */
export function EnlaceAcceso() {
  const [params] = useSearchParams();
  const code = params.get('code');
  return (
    <main className={styles.shell}>
      <div className={`${styles.column} ${styles.centered}`}>
        <h1 className={styles.title}>Entrando a MasterMax</h1>
        <section className={`${styles.frame} ${styles.stack}`}>
          {code === null || code === '' ? (
            <>
              <p role="alert" className={styles.error}>
                Falta el código del enlace. Pide uno nuevo.
              </p>
              <Link to="/acceso" className={`${styles.btn} ${styles.primary}`}>
                Pedir otro enlace
              </Link>
            </>
          ) : (
            <Landing code={code} />
          )}
        </section>
      </div>
    </main>
  );
}
