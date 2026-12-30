import { useCatalogPhrases } from '../content/phrases/catalog';
import { useTerms } from '../content/terms';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { SESSION_CODE_LENGTH, isSessionCode, normalizeCode } from '../../convex/rules/codes';
import { Token } from '../tokens/Token';
import ui from '../ui/ui.module.css';
import styles from './campanas/campanas.module.css';
import { errorMessage } from './personajes/shared';

/** /unirse (§4.4): código de sesión → (unirse a la campaña) → elegir personaje → lobby. */
export function Unirse() {
  const [params] = useSearchParams();
  const [raw, setRaw] = useState(params.get('codigo') ?? '');
  const code = normalizeCode(raw);
  const valid = isSessionCode(code);
  const preview = useQuery(api.sessions.previewByCode, valid ? { code } : 'skip');

  return (
    <main className={ui.shell}>
      <div className={ui.column}>
        <Link to="/" className={ui.back}>
          ← Inicio
        </Link>
        <h1 className={ui.title}>Unirse a una sesión</h1>
        <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="u-codigo">
          <h2 id="u-codigo" className={ui.sectionTitle}>
            Código de la sesión
          </h2>
          <label className={ui.field}>
            Escribe el código que te dio el Master
            <input
              className={`${ui.input} ${styles.codeInput}`}
              value={raw}
              maxLength={SESSION_CODE_LENGTH + 4}
              onChange={(e) => setRaw(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
              aria-describedby="u-ayuda"
              autoFocus
            />
          </label>
          <p id="u-ayuda" className={ui.meta}>
            {SESSION_CODE_LENGTH} caracteres. Da igual si usas mayúsculas, espacios o guiones.
          </p>
          {code.length >= SESSION_CODE_LENGTH && !valid ? (
            <p role="alert" className={ui.error}>
              Ese código no es válido. Revisa que tenga {SESSION_CODE_LENGTH} caracteres.
            </p>
          ) : null}
        </section>

        {valid ? <Result code={code} preview={preview} /> : null}
      </div>
    </main>
  );
}

type Preview = ReturnType<typeof useQuery<typeof api.sessions.previewByCode>>;

function Result({ code, preview }: { code: string; preview: Preview }) {
  if (preview === undefined) {
    return (
      <p role="status" className={ui.text}>
        Buscando la sesión…
      </p>
    );
  }
  if (preview === null) {
    return (
      <p role="alert" className={ui.error}>
        No encontramos una sesión abierta con ese código. Pídele al Master que lo revise.
      </p>
    );
  }
  if (preview.role === 'master') {
    return (
      <section className={`${ui.frame} ${ui.stack}`}>
        <p className={ui.text}>
          Eres el Master de «{preview.campaignName}»: no puedes entrar como jugador.
        </p>
        <Link to={`/sesion/${preview.sessionId}`} className={`${ui.btn} ${ui.primary}`}>
          Ir a la sesión
        </Link>
      </section>
    );
  }
  if (preview.role === null) return <JoinCampaign code={code} preview={preview} />;
  return <PickCharacter code={code} preview={preview} />;
}

type LoadedPreview = NonNullable<Preview>;

/** Aún no es miembro: confirmar que se une a la campaña. */
function JoinCampaign({ code, preview }: { code: string; preview: LoadedPreview }) {
  const joinCampaign = useMutation(api.sessions.joinCampaign);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onJoin() {
    setBusy(true);
    setError(null);
    try {
      await joinCampaign({ code });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="u-campana">
      <h2 id="u-campana" className={ui.sectionTitle}>
        Unirte a la campaña «{preview.campaignName}»
      </h2>
      {preview.full ? (
        <p role="alert" className={ui.error}>
          La campaña ya tiene el máximo de jugadores. Habla con el Master.
        </p>
      ) : (
        <>
          <p className={ui.text}>
            Para entrar a la sesión primero te unes a la campaña. Después eliges con qué personaje
            juegas.
          </p>
          <button
            type="button"
            className={`${ui.btn} ${ui.primary} ${ui.block}`}
            onClick={onJoin}
            disabled={busy}
          >
            {busy ? 'Uniéndote…' : 'Unirme a la campaña'}
          </button>
        </>
      )}
      {error ? (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      ) : null}
    </section>
  );
}

/** Ya es jugador de la campaña: elegir personaje (si no estaba vinculado, se vincula solo). */
function PickCharacter({ code, preview }: { code: string; preview: LoadedPreview }) {
  const t = useTerms();
  const p = useCatalogPhrases();
  const navigate = useNavigate();
  const characters = useQuery(api.characters.listMine);
  const join = useMutation(api.sessions.join);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const complete = (characters ?? []).filter((c) => c.status === 'complete');
  const linked = new Set<string>(preview.linkedCharacterIds);
  const taken = new Set<string>(preview.takenCharacterIds);
  const drafts = (characters ?? []).length - complete.length;

  async function choose(characterId: string) {
    setBusyId(characterId);
    setError(null);
    try {
      const sessionId = await join({ code, characterId: characterId as Id<'characters'> });
      navigate(`/sesion/${sessionId}`);
    } catch (e) {
      setError(errorMessage(e));
      setBusyId(null);
    }
  }

  return (
    <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="u-personaje">
      <h2 id="u-personaje" className={ui.sectionTitle}>
        ¿Con qué personaje juegas en «{preview.campaignName}»?
      </h2>
      {characters === undefined ? (
        <p role="status" className={ui.meta}>
          Cargando…
        </p>
      ) : complete.length === 0 ? (
        <>
          <p className={ui.text}>
            {drafts > 0
              ? 'Solo tienes borradores. Termina un personaje para poder jugar con él.'
              : 'Aún no tienes personajes. Crea uno para entrar.'}
          </p>
          <Link to="/personajes/nuevo" className={`${ui.btn} ${ui.primary}`}>
            Nuevo personaje
          </Link>
        </>
      ) : (
        <ul className={styles.items}>
          {complete.map((c) => {
            const isTaken = taken.has(c._id);
            const isCurrent = preview.myCharacterId === c._id;
            return (
              <li key={c._id}>
                <button
                  type="button"
                  className={`${styles.choice} ${isCurrent ? styles.choiceOn : ''}`}
                  disabled={isTaken || busyId !== null}
                  onClick={() => void choose(c._id)}
                >
                  <Token token={c.token} size={48} />
                  <span className={styles.personText}>
                    <span className={styles.personName}>{c.name}</span>
                    <span className={ui.meta}>
                      {[
                        c.species === null ? null : t.species(c.species),
                        c.classes.map((k) => t.className(k.name)).join(' / '),
                        p.level(c.level),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <span className={ui.meta}>
                      {isTaken
                        ? 'Otro jugador ya lo usa en esta sesión'
                        : isCurrent
                          ? 'Es tu personaje en esta sesión'
                          : linked.has(c._id)
                            ? 'Vinculado a la campaña'
                            : 'Se vinculará a la campaña al elegirlo'}
                    </span>
                  </span>
                  {busyId === c._id ? <span className={ui.meta}>Entrando…</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error ? (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
