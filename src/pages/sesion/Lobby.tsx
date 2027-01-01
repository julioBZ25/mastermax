import { useMutation, useQuery } from 'convex/react';
import { lazy, Suspense, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import { isConnected } from '../../../convex/rules/codes';
import { useMarkGameScreen } from '../../content/gameScreen';
import { useHeartbeat } from '../../lobby/useHeartbeat';
import { useNow } from '../../lobby/useNow';
import { MasterRest } from '../../rest/MasterRest';
import { PlayerRest } from '../../rest/PlayerRest';
import { RestResult } from '../../rest/RestResult';
import { RestSection } from '../../rest/RestSection';
import { useRestDismissed } from '../../rest/useRestDismissed';
import { Token } from '../../tokens/Token';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { QrCode } from '../../ui/QrCode';
import ui from '../../ui/ui.module.css';
import { Thumb } from '../campanas/Thumb';
import styles from '../campanas/campanas.module.css';
import { errorMessage } from '../personajes/shared';

// La vista de combate del jugador (T11) se carga solo cuando hay un combate.
const PlayerCombat = lazy(async () => ({
  default: (await import('../../combat/player/PlayerCombat')).PlayerCombat,
}));

function Dot({ on, name }: { on: boolean; name: string }) {
  return (
    <span
      className={`${styles.dot} ${on ? styles.dotOn : ''}`}
      role="img"
      aria-label={`${name}: ${on ? 'conectado' : 'sin conexión'}`}
    />
  );
}

/** /sesion/:id (§13.5): código, QR y quién está conectado. */
export function Lobby() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const session = useQuery(api.sessions.get, { sessionId: id });
  const close = useMutation(api.sessions.close);
  const leave = useMutation(api.sessions.leave);
  const now = useNow();
  const campaignId = session?.campaignId;
  const isMasterView = session?.role === 'master';
  // "Ir al combate": solo el Master ve los encuentros de la campaña.
  const encounters = useQuery(
    api.encounters.listForCampaign,
    isMasterView && campaignId !== undefined ? { campaignId } : 'skip',
  );
  const activeFight = encounters?.find((e) => e.status === 'active');
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // El jugador pasa solo del lobby al combate y vuelve al terminar (T11). El Master navega.
  const asPlayer =
    session != null &&
    session.status === 'open' &&
    session.role === 'player' &&
    session.viewerInSession;
  const fight = useQuery(
    api.combat.activeForSession,
    asPlayer ? { sessionId: session._id } : 'skip',
  );
  const fightId = fight?.encounterId ?? null;
  const [seenFight, setSeenFight] = useState<string | null>(null);
  const [fightEnded, setFightEnded] = useState(false);
  if (asPlayer && fight !== undefined && fightId !== seenFight) {
    // Entre dos lecturas: si había combate y ya no, avisa; si hay uno nuevo, quita el aviso.
    setSeenFight(fightId);
    setFightEnded(fightId === null);
  }

  const live = session != null && session.status === 'open' && session.viewerInSession;
  useHeartbeat(session?._id ?? null, live);
  // Con combate, esta ruta es una pantalla del juego (§9.3). Las del descanso se marcan solas.
  useMarkGameScreen(asPlayer && fightId !== null);

  // Descanso (§6.13): una sola consulta, así del abierto al resultado no asoma el lobby.
  const rests = useQuery(api.rests.current, live ? { sessionId: session._id } : 'skip');
  // El combate manda sobre el descanso.
  const combatOn =
    fightId !== null ||
    (rests?.role === 'master' && (rests.combatActive || activeFight !== undefined));
  const restView = live && !combatOn ? rests : undefined;
  const { dismissed, dismiss } = useRestDismissed(restView?.last?.restId ?? null);
  const openRest = restView?.open ?? null;
  const result =
    openRest === null && !dismissed && (restView?.last?.results.length ?? 0) > 0
      ? (restView?.last ?? null)
      : null;

  if (session === undefined) {
    return (
      <main className={ui.shell}>
        <p role="status" className={ui.text}>
          Cargando…
        </p>
      </main>
    );
  }
  if (session === null) {
    return (
      <main className={ui.shell}>
        <div className={ui.column}>
          <p role="alert" className={ui.error}>
            No encontramos esta sesión.
          </p>
          <Link to="/" className={ui.btn}>
            Volver al inicio
          </Link>
        </div>
      </main>
    );
  }

  const isMaster = session.role === 'master';
  const campaignPath = `/campanas/${session.campaignId}`;
  const back = (
    <Link to={campaignPath} className={ui.back}>
      ← {session.campaignName}
    </Link>
  );

  if (session.status === 'closed') {
    return (
      <main className={ui.shell}>
        <div className={`${ui.column} ${ui.centered}`}>
          <h1 className={ui.title}>La sesión terminó</h1>
          <section className={`${ui.frame} ${ui.stack}`}>
            <p className={ui.text}>
              {isMaster
                ? 'Cerraste la sesión. Puedes abrir una nueva desde la campaña.'
                : 'El Master cerró la sesión. Gracias por jugar.'}
            </p>
            <Link to={campaignPath} className={`${ui.btn} ${ui.primary}`}>
              Volver a la campaña
            </Link>
          </section>
        </div>
      </main>
    );
  }

  if (!session.viewerInSession) {
    return (
      <main className={ui.shell}>
        <div className={`${ui.column} ${ui.centered}`}>
          <h1 className={ui.title}>No estás en esta sesión</h1>
          <section className={`${ui.frame} ${ui.stack}`}>
            <p className={ui.text}>Saliste de la sesión o el Master te quitó de la campaña.</p>
            <Link to={campaignPath} className={`${ui.btn} ${ui.primary}`}>
              Volver a la campaña
            </Link>
          </section>
        </div>
      </main>
    );
  }

  if (!isMaster && fightId !== null) {
    return (
      <Suspense
        fallback={
          <main className={ui.shell}>
            <p role="status" className={ui.text}>
              Cargando el combate…
            </p>
          </main>
        }
      >
        <PlayerCombat encounterId={fightId} />
      </Suspense>
    );
  }

  // Sin saber si hay descanso no se pinta el lobby: al recargar asomaría un instante.
  if (rests === undefined) {
    return (
      <main className={ui.shell}>
        <p role="status" className={ui.text}>
          Cargando…
        </p>
      </main>
    );
  }

  if (restView?.role === 'master' && restView.open !== null) {
    return <MasterRest key={restView.open.restId} rest={restView.open} code={session.code ?? ''} />;
  }
  if (restView?.role === 'player' && restView.open !== null) {
    return <PlayerRest key={restView.open.restId} rest={restView.open} />;
  }
  if (result !== null) {
    return (
      <RestResult
        kind={result.kind}
        rows={result.results}
        onContinue={dismiss}
        thirdPerson={isMaster}
      />
    );
  }

  async function doClose() {
    setError(null);
    try {
      await close({ sessionId: session!._id });
      setClosing(false);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function doLeave() {
    setError(null);
    try {
      await leave({ sessionId: session!._id });
      navigate(campaignPath, { replace: true });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const code = session.code ?? '';
  const joinUrl = `${window.location.origin}/unirse?codigo=${code}`;
  const masterOn = isMaster || isConnected(session.masterLastSeen, now);

  return (
    <main className={ui.shell}>
      <div className={`${ui.column} ${styles.wide}`}>
        {back}
        <h1 className={ui.title}>Sesión de «{session.campaignName}»</h1>
        {fightEnded ? (
          <section className={ui.frame} role="status">
            <p className={ui.text}>El combate ha terminado.</p>
          </section>
        ) : null}

        {isMaster ? (
          <section
            className={`${ui.frame} ${styles.lobbyTop}`}
            aria-labelledby="l-codigo"
            style={{ gap: 'var(--space-5)' }}
          >
            <div className={ui.stack} style={{ alignItems: 'center', minWidth: 0 }}>
              <h2 id="l-codigo" className={ui.sectionTitle} style={{ margin: 0 }}>
                Código de la sesión
              </h2>
              <p className={styles.bigCode} aria-label={`Código ${code.split('').join(' ')}`}>
                {code}
              </p>
              <p className={ui.meta}>Tus jugadores lo escriben en «Unirse a una sesión».</p>
            </div>
            <div className={ui.stack} style={{ alignItems: 'center' }}>
              <QrCode text={joinUrl} label={`Código QR para unirse a la sesión ${code}`} />
              <p className={ui.meta}>O escanean el QR.</p>
            </div>
          </section>
        ) : (
          <section className={`${ui.frame} ${ui.stack}`} aria-live="polite">
            <p className={styles.waiting}>Esperando al Master…</p>
            <p className={ui.meta} style={{ textAlign: 'center' }}>
              {masterOn
                ? 'El Master está conectado. El combate empezará aquí.'
                : 'El Master aún no está conectado.'}
            </p>
          </section>
        )}

        <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="l-mesa">
          <h2 id="l-mesa" className={ui.sectionTitle}>
            En la mesa
          </h2>
          <ul className={styles.items}>
            <li className={styles.person}>
              <Dot on={masterOn} name={session.masterName} />
              <Thumb url={null} />
              <span className={styles.personText}>
                <span className={styles.personName}>{session.masterName}</span>
                <span className={ui.meta}>Master</span>
              </span>
            </li>
            {session.players.map((p) => (
              <li key={p.userId} className={styles.person}>
                <Dot on={isConnected(p.lastSeen, now)} name={p.playerName} />
                <Token token={p.token} size={48} />
                <span className={styles.personText}>
                  <span className={styles.personName}>{p.characterName}</span>
                  <span className={ui.meta}>
                    {p.playerName}
                    {p.isMe ? ' (tú)' : ''}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {session.players.length === 0 ? (
            <p className={ui.text}>
              {isMaster ? 'Aún no ha entrado ningún jugador.' : 'Eres el primero en llegar.'}
            </p>
          ) : null}
        </section>

        {isMaster && rests?.role === 'master' && !combatOn ? (
          <RestSection sessionId={session._id} view={rests} />
        ) : null}

        {isMaster && activeFight ? (
          <Link
            to={`${campaignPath}/encuentros/${activeFight._id}/combate`}
            className={`${ui.btn} ${ui.primary} ${ui.block}`}
          >
            Ir al combate: {activeFight.name}
          </Link>
        ) : null}
        {error && !closing ? (
          <p role="alert" className={ui.error}>
            {error}
          </p>
        ) : null}
        {isMaster ? (
          <button
            type="button"
            className={`${ui.btn} ${ui.danger} ${ui.block}`}
            onClick={() => setClosing(true)}
          >
            Cerrar sesión
          </button>
        ) : (
          <button type="button" className={`${ui.btn} ${ui.block}`} onClick={() => void doLeave()}>
            Salir de la sesión
          </button>
        )}
      </div>

      {closing ? (
        <ConfirmDialog
          title="Cerrar la sesión"
          text="Los jugadores verán que la sesión terminó. El código dejará de funcionar. Podrás abrir una sesión nueva cuando quieras."
          confirmLabel="Cerrar sesión"
          busyLabel="Cerrando…"
          error={error}
          onConfirm={doClose}
          onCancel={() => {
            setClosing(false);
            setError(null);
          }}
        />
      ) : null}
    </main>
  );
}
