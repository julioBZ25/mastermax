import { useMutation, useQuery } from 'convex/react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import ui from '../../ui/ui.module.css';
import styles from '../campanas/campanas.module.css';
import { errorMessage } from '../personajes/shared';

/** Bestiario del Master (acceso y cuenta) para la página de la campaña (§13 4). */
export function BestiarySection() {
  const count = useQuery(api.bestiary.count);
  return (
    <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="c-bestiario">
      <h2 id="c-bestiario" className={ui.sectionTitle} style={{ margin: 0 }}>
        Bestiario
      </h2>
      <p className={ui.text}>
        {count === undefined
          ? 'Cargando…'
          : `${count.total} de ${count.max} monstruos. Sirve en todas tus campañas.`}
      </p>
      <Link to="/bestiario" className={`${ui.btn} ${ui.block}`}>
        Abrir el bestiario
      </Link>
    </section>
  );
}

/** Encuentros preparados de la campaña, con "Nuevo encuentro". */
export function EncountersSection({ campaignId }: { campaignId: Id<'campaigns'> }) {
  const navigate = useNavigate();
  const list = useQuery(api.encounters.listForCampaign, { campaignId });
  const create = useMutation(api.encounters.create);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const id = await create({ campaignId, name });
      navigate(`/campanas/${campaignId}/encuentros/${id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="c-encuentros">
      <h2 id="c-encuentros" className={ui.sectionTitle} style={{ margin: 0 }}>
        Encuentros
      </h2>
      {list === undefined ? (
        <p className={ui.meta} role="status">
          Cargando…
        </p>
      ) : list.length === 0 ? (
        <p className={ui.text}>Aún no has preparado ningún encuentro.</p>
      ) : (
        <ul className={styles.items}>
          {list.map((e) => (
            <li key={e._id}>
              <Link to={`/campanas/${campaignId}/encuentros/${e._id}`} className={styles.person}>
                <span className={styles.personText}>
                  <span className={styles.personName}>{e.name}</span>
                  <span className={ui.meta}>
                    {e.monsterCount} {e.monsterCount === 1 ? 'monstruo' : 'monstruos'} ·{' '}
                    {e.hiddenCount} {e.hiddenCount === 1 ? 'oculto' : 'ocultos'}
                  </span>
                </span>
                <span className={`${ui.badge} ${e.status === 'active' ? ui.badgeLive : ''}`}>
                  {e.status === 'prepared'
                    ? 'Preparado'
                    : e.status === 'active'
                      ? 'En combate'
                      : 'Terminado'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {creating ? (
        <form className={ui.stack} onSubmit={onCreate} noValidate>
          <label className={ui.field}>
            Nombre del encuentro
            <input
              className={ui.input}
              value={name}
              maxLength={60}
              autoFocus
              placeholder="Emboscada en la mina"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {error ? (
            <p role="alert" className={ui.error}>
              {error}
            </p>
          ) : null}
          <div className={ui.row}>
            <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy}>
              {busy ? 'Creando…' : 'Crear encuentro'}
            </button>
            <button type="button" className={ui.btn} onClick={() => setCreating(false)}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className={`${ui.btn} ${ui.primary}`}
          onClick={() => setCreating(true)}
        >
          Nuevo encuentro
        </button>
      )}
    </section>
  );
}
