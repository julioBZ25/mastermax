import { useAuthActions } from '@convex-dev/auth/react';
import { useMutation, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import { CC_URL, SRD_ATTRIBUTION_PARTS, SRD_URL } from '../content/attribution';
import { SRD_ATTRIBUTION_EN } from '../content/catalog';
import { useSettingsStore } from '../store/settings';
import { GlossarySheet } from '../ui/Glossary';
import { ConfirmDelete } from '../ui/ConfirmDelete';
import { Credit } from '../ui/Credit';
import styles from '../ui/ui.module.css';

function errorText(e: unknown, fallback: string): string {
  return e instanceof ConvexError && typeof e.data === 'string' ? e.data : fallback;
}

function ProfileSection() {
  const me = useQuery(api.profiles.me);
  const setDisplayName = useMutation(api.profiles.setDisplayName);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const value = draft ?? me?.displayName ?? '';
  const trimmed = value.trim();
  const valid = trimmed.length >= 1 && trimmed.length <= 40;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!valid) {
      setError('El nombre visible debe tener entre 1 y 40 caracteres.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const name = await setDisplayName({ displayName: trimmed });
      setDraft(name);
      setSaved(true);
    } catch (err) {
      setSaved(false);
      setError(errorText(err, 'No pudimos guardar el nombre. Inténtalo de nuevo.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.frame} aria-labelledby="ajustes-perfil">
      <h2 id="ajustes-perfil" className={styles.sectionTitle}>
        Perfil
      </h2>
      <form className={styles.stack} onSubmit={onSubmit} noValidate>
        <label className={styles.field}>
          Nombre visible
          <input
            className={styles.input}
            value={value}
            maxLength={40}
            onChange={(e) => {
              setDraft(e.target.value);
              setSaved(false);
            }}
            disabled={me === undefined}
          />
        </label>
        {me?.email ? <p className={styles.meta}>Correo: {me.email}</p> : null}
        {error ? (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        ) : null}
        {saved ? (
          <p role="status" className={styles.meta}>
            Nombre guardado.
          </p>
        ) : null}
        <button
          type="submit"
          className={`${styles.btn} ${styles.primary}`}
          disabled={busy || me === undefined}
        >
          Guardar nombre
        </button>
      </form>
    </section>
  );
}

function DeviceSection() {
  const vibration = useSettingsStore((s) => s.vibration);
  const sound = useSettingsStore((s) => s.sound);
  const terms = useSettingsStore((s) => s.terms);
  const guide = useSettingsStore((s) => s.guide);
  const setGuide = useSettingsStore((s) => s.setGuide);
  const [glossary, setGlossary] = useState<HTMLElement | null>(null);
  const setTerms = useSettingsStore((s) => s.setTerms);
  const setVibration = useSettingsStore((s) => s.setVibration);
  const setSound = useSettingsStore((s) => s.setSound);
  return (
    <section className={styles.frame} aria-labelledby="ajustes-dispositivo">
      <h2 id="ajustes-dispositivo" className={styles.sectionTitle}>
        Este dispositivo
      </h2>
      <div className={styles.stack}>
        <div className={styles.field}>
          <label htmlFor="ajustes-terminos">Términos del juego</label>
          <select
            id="ajustes-terminos"
            className={styles.input}
            aria-describedby="ajustes-terminos-ayuda"
            value={terms}
            onChange={(e) => setTerms(e.target.value === 'en' ? 'en' : 'es')}
          >
            <option value="es">Español</option>
            <option value="en">Inglés</option>
          </select>
          <p id="ajustes-terminos-ayuda" className={styles.meta}>
            Para quien tiene el manual en inglés. Cambia al inglés la hoja, el combate, el catálogo,
            el bestiario y los encuentros; el resto de la app sigue en español.
          </p>
        </div>
        <div className={styles.field}>
          <label className={styles.switchRow}>
            Modo guía
            <input
              type="checkbox"
              role="switch"
              className={styles.switch}
              aria-describedby="ajustes-guia-ayuda"
              checked={guide}
              onChange={(e) => setGuide(e.target.checked)}
            />
          </label>
          <p id="ajustes-guia-ayuda" className={styles.meta}>
            Explica en el combate qué puedes hacer y qué significa cada término.
          </p>
        </div>
        <button type="button" className={styles.btn} onClick={(e) => setGlossary(e.currentTarget)}>
          Ver glosario
        </button>
        {glossary ? <GlossarySheet opener={glossary} onClose={() => setGlossary(null)} /> : null}
        <label className={styles.switchRow}>
          Vibración
          <input
            type="checkbox"
            role="switch"
            className={styles.switch}
            checked={vibration}
            onChange={(e) => setVibration(e.target.checked)}
          />
        </label>
        <label className={styles.switchRow}>
          Sonido
          <input
            type="checkbox"
            role="switch"
            className={styles.switch}
            checked={sound}
            onChange={(e) => setSound(e.target.checked)}
          />
        </label>
      </div>
    </section>
  );
}

/** Parte la atribución en inglés por sus dos enlaces, conservándolos. */
const LINKS =
  /(https:\/\/www\.dndbeyond\.com\/srd|https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/legalcode)/;

function AboutSection() {
  const [, srdUrl, , ccUrl] = SRD_ATTRIBUTION_PARTS;
  return (
    <section className={styles.frame} aria-labelledby="ajustes-acerca">
      <h2 id="ajustes-acerca" className={styles.sectionTitle}>
        Acerca de
      </h2>
      <div className={styles.stack}>
        <p className={styles.text}>
          <strong>MasterMax</strong> · Compatible con la quinta edición
        </p>
        <p className={styles.text} data-testid="srd-attribution">
          {SRD_ATTRIBUTION_PARTS[0]}
          <a className={styles.link} href={SRD_URL} target="_blank" rel="noopener noreferrer">
            {srdUrl}
          </a>
          {SRD_ATTRIBUTION_PARTS[2]}
          <a className={styles.link} href={CC_URL} target="_blank" rel="noopener noreferrer">
            {ccUrl}
          </a>
          {SRD_ATTRIBUTION_PARTS[4]}
        </p>
        <p className={styles.text}>
          Las distancias del texto en español se han convertido de metros a pies.
        </p>
        <p className={styles.text} lang="en" data-testid="srd-attribution-en">
          {SRD_ATTRIBUTION_EN.split(LINKS).map((part) =>
            part === SRD_URL || part === CC_URL ? (
              <a
                key={part}
                className={styles.link}
                href={part}
                target="_blank"
                rel="noopener noreferrer"
              >
                {part}
              </a>
            ) : (
              part
            ),
          )}
        </p>
        <Credit />
        <p className={styles.text}>
          Los derechos son sobre la app. El contenido del SRD 5.2.1 conserva su propia licencia,
          indicada aquí.
        </p>
      </div>
    </section>
  );
}

function AccountSection() {
  const { signOut } = useAuthActions();
  const deleteMyAccount = useMutation(api.account.deleteMyAccount);
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onDelete() {
    setError(null);
    try {
      await deleteMyAccount({ confirmation: 'BORRAR' });
    } catch (err) {
      setError(errorText(err, 'No pudimos borrar la cuenta. Inténtalo de nuevo.'));
      return;
    }
    // El servidor ya cerró las sesiones; esto limpia el estado local.
    try {
      await signOut();
    } catch {
      /* la sesión ya no existe */
    }
    void navigate('/acceso', { replace: true });
  }

  return (
    <section className={styles.frame} aria-labelledby="ajustes-cuenta">
      <h2 id="ajustes-cuenta" className={styles.sectionTitle}>
        Cuenta
      </h2>
      <div className={styles.stack}>
        <button
          type="button"
          className={styles.btn}
          onClick={() => {
            void signOut().then(() => navigate('/acceso', { replace: true }));
          }}
        >
          Cerrar sesión
        </button>
        <button
          type="button"
          className={`${styles.btn} ${styles.danger}`}
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
        >
          Borrar mi cuenta
        </button>
      </div>
      {confirming ? (
        <ConfirmDelete onConfirm={onDelete} onCancel={() => setConfirming(false)} error={error} />
      ) : null}
    </section>
  );
}

export function Ajustes() {
  return (
    <main className={styles.shell}>
      <div className={styles.column}>
        <header className={`${styles.row} ${styles.spread}`}>
          <h1 className={styles.title}>Ajustes</h1>
          <Link to="/" className={styles.btn}>
            Inicio
          </Link>
        </header>
        <ProfileSection />
        <DeviceSection />
        <AboutSection />
        <AccountSection />
      </div>
    </main>
  );
}
