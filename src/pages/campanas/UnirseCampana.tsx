import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import ui from '../../ui/ui.module.css';
import { errorMessage } from '../personajes/shared';

/** /unirse/campana/:codigo: el enlace de invitación de la campaña. */
export function UnirseCampana() {
  const { codigo = '' } = useParams();
  const navigate = useNavigate();
  const preview = useQuery(api.campaigns.previewInvite, { code: codigo });
  const join = useMutation(api.campaigns.joinByInvite);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onJoin() {
    setBusy(true);
    setError(null);
    try {
      const campaignId = await join({ code: codigo });
      navigate(`/campanas/${campaignId}`, { replace: true });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <main className={ui.shell}>
      <div className={`${ui.column} ${ui.centered}`}>
        <h1 className={ui.title}>Invitación a una campaña</h1>
        <section className={`${ui.frame} ${ui.stack}`}>
          {preview === undefined ? (
            <p role="status" className={ui.text}>
              Cargando…
            </p>
          ) : preview === null ? (
            <>
              <p role="alert" className={ui.error}>
                Esta invitación no existe o ya no sirve. Pídele al Master un enlace nuevo.
              </p>
              <Link to="/" className={ui.btn}>
                Volver al inicio
              </Link>
            </>
          ) : preview.state === 'master' || preview.state === 'member' ? (
            <>
              <p className={ui.text}>
                {preview.state === 'master'
                  ? `Eres el Master de «${preview.name}».`
                  : `Ya estás en la campaña «${preview.name}».`}
              </p>
              <Link to={`/campanas/${preview.campaignId}`} className={`${ui.btn} ${ui.primary}`}>
                Ir a la campaña
              </Link>
            </>
          ) : preview.state === 'full' ? (
            <>
              <h2 className={ui.sectionTitle}>«{preview.name}»</h2>
              <p role="alert" className={ui.error}>
                La campaña ya tiene el máximo de jugadores. Habla con el Master.
              </p>
              <Link to="/" className={ui.btn}>
                Volver al inicio
              </Link>
            </>
          ) : (
            <>
              <h2 className={ui.sectionTitle}>Unirte a la campaña «{preview.name}»</h2>
              <p className={ui.text}>
                Serás jugador de esta campaña. Después podrás vincular tus personajes.
              </p>
              <button
                type="button"
                className={`${ui.btn} ${ui.primary} ${ui.block}`}
                onClick={onJoin}
                disabled={busy}
              >
                {busy ? 'Uniéndote…' : 'Unirme a la campaña'}
              </button>
              <Link to="/" className={ui.btn}>
                Ahora no
              </Link>
            </>
          )}
          {error ? (
            <p role="alert" className={ui.error}>
              {error}
            </p>
          ) : null}
        </section>
      </div>
    </main>
  );
}
