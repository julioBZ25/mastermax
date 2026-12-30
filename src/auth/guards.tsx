import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { returnState } from './returnPath';
import { useAuthStatus } from './status';
import styles from '../ui/ui.module.css';

function Loading() {
  return (
    <main className={styles.shell}>
      <p role="status" className={styles.text}>
        Cargando…
      </p>
    </main>
  );
}

/** Rutas privadas: sin sesión se va a /acceso, recordando a dónde se iba. */
export function RequireAuth() {
  const { isLoading, isAuthenticated } = useAuthStatus();
  const location = useLocation();
  if (isLoading) return <Loading />;
  if (!isAuthenticated) {
    return <Navigate to="/acceso" replace state={returnState(location)} />;
  }
  return <Outlet />;
}

/** Rutas de acceso: con sesión se va a /. */
export function PublicOnly() {
  const { isLoading, isAuthenticated } = useAuthStatus();
  if (isLoading) return <Loading />;
  if (isAuthenticated) return <Navigate to="/" replace />;
  return <Outlet />;
}
