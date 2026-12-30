import { useSendEmailMagicLink } from '@convex-dev/auth/methods/email-magic-link/react';
import { useSignInWithGoogle, useOauth } from '@convex-dev/auth/methods/google/react';
import { useQuery } from 'convex/react';
import { useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import { returnPath } from '../auth/returnPath';
import { hasBackend } from '../convex';
import { Credit } from '../ui/Credit';
import styles from '../ui/ui.module.css';

type SendError = { error: string; retryAfterMs?: number };

export function errorMessage(userError: SendError): string {
  switch (userError.error) {
    case 'INVALID_EMAIL':
      return 'Ese correo no parece válido. Revísalo e inténtalo de nuevo.';
    case 'RATE_LIMITED': {
      const minutes = Math.max(1, Math.ceil((userError.retryAfterMs ?? 0) / 60_000));
      return `Has pedido demasiados enlaces. Inténtalo de nuevo en ${minutes} min.`;
    }
    default:
      return 'No pudimos enviar el enlace. Inténtalo de nuevo en un momento.';
  }
}

const GOOGLE_FLOW_ERRORS: Record<string, string> = {
  ACCESS_DENIED: 'Cancelaste el acceso con Google.',
  EXPIRED: 'El acceso con Google caducó. Inténtalo de nuevo.',
  INVALID_FLOW: 'No pudimos completar el acceso con Google. Inténtalo de nuevo.',
  OTHER_ERROR: 'No pudimos entrar con Google. Inténtalo de nuevo.',
};

function EmailForm({ primary }: { primary: boolean }) {
  const { sendMagicLink, pending } = useSendEmailMagicLink(api.auth);
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const address = email.trim();
    if (address === '') {
      setError('Escribe tu correo.');
      return;
    }
    setError(null);
    const result = await sendMagicLink({ email: address });
    if (result.success) setSentTo(address);
    else setError(errorMessage(result.userError));
  }

  if (sentTo !== null) {
    return (
      <div className={styles.stack} role="status">
        <h2 className={styles.sectionTitle}>Revisa tu correo</h2>
        <p className={styles.text}>
          Te enviamos un enlace a <strong>{sentTo}</strong>. Ábrelo en este mismo navegador; caduca
          en 10 minutos.
        </p>
        {import.meta.env.DEV && (
          <p className={styles.hint}>En desarrollo, el enlace aparece en los logs de Convex.</p>
        )}
        <button
          type="button"
          className={styles.btn}
          onClick={() => {
            setSentTo(null);
            setError(null);
          }}
        >
          Usar otro correo
        </button>
      </div>
    );
  }

  return (
    <form className={styles.stack} onSubmit={onSubmit} noValidate>
      <label className={styles.field}>
        Correo electrónico
        <input
          className={styles.input}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder="tu@correo.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error !== null}
          aria-describedby={error !== null ? 'acceso-error' : undefined}
        />
      </label>
      {error !== null && (
        <p id="acceso-error" role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <button
        type="submit"
        className={primary ? `${styles.btn} ${styles.primary}` : styles.btn}
        disabled={pending}
      >
        {pending ? 'Enviando…' : 'Enviarme un enlace'}
      </button>
      {import.meta.env.DEV && (
        <p className={styles.hint}>En desarrollo, el enlace aparece en los logs de Convex.</p>
      )}
    </form>
  );
}

function GoogleButton() {
  const { signIn } = useSignInWithGoogle(api.auth);
  const { flowError } = useOauth();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onClick() {
    setError(null);
    setBusy(true);
    // Google vuelve a la página que se pidió (la invitación, p. ej.). El
    // servidor exige una URL absoluta y del mismo origen que SITE_URL.
    const path = returnPath(location.state) ?? '/acceso';
    const result = await signIn({ redirectTo: `${window.location.origin}${path}` });
    // Si todo va bien el navegador se va a Google y no llegamos aquí.
    if (result.status === 'error') setError(GOOGLE_FLOW_ERRORS.OTHER_ERROR ?? null);
    setBusy(false);
  }

  const message = error ?? (flowError ? (GOOGLE_FLOW_ERRORS[flowError.error] ?? null) : null);
  return (
    <div className={styles.stack}>
      <button
        type="button"
        className={`${styles.btn} ${styles.primary}`}
        onClick={onClick}
        disabled={busy}
      >
        Continuar con Google
      </button>
      {message !== null && (
        <p role="alert" className={styles.error}>
          {message}
        </p>
      )}
    </div>
  );
}

function Methods() {
  const providers = useQuery(api.auth.providers);
  if (providers === undefined) {
    return (
      <p role="status" className={styles.text}>
        Cargando…
      </p>
    );
  }
  const { google, magicLink } = providers;
  if (!google && !magicLink) {
    return (
      <p role="alert" className={styles.error}>
        El acceso no está configurado en este servidor.
      </p>
    );
  }
  return (
    <>
      {google && <GoogleButton />}
      {google && magicLink && (
        <p className={styles.meta} aria-hidden="true">
          o
        </p>
      )}
      {magicLink && <EmailForm primary={!google} />}
    </>
  );
}

export function Acceso() {
  return (
    <main className={styles.shell}>
      <div className={`${styles.column} ${styles.centered}`}>
        <header className={styles.stack}>
          <h1 className={styles.wordmark}>MasterMax</h1>
          <p className={styles.text}>Tu mesa de rol, sincronizada. Entra o crea tu cuenta.</p>
        </header>
        <section className={styles.frame} aria-labelledby="acceso-titulo">
          <h2 id="acceso-titulo" className={styles.sectionTitle}>
            Acceso
          </h2>
          {hasBackend ? (
            <div className={styles.stack}>
              <Methods />
            </div>
          ) : (
            <p className={styles.error} role="alert">
              No hay conexión con el servidor. Ejecuta <code>npx convex dev</code> y reinicia la
              app.
            </p>
          )}
        </section>
        <p className={styles.meta}>Compatible con la quinta edición</p>
        <Credit />
      </div>
    </main>
  );
}
