import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { CAMPAIGN_NAME_MAX } from '../../../convex/lib/campaignName';
import { Token } from '../../tokens/Token';
import { uploadBlob } from '../../tokens/image';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import ui from '../../ui/ui.module.css';
import { useCatalogPhrases, type CatalogPhrases } from '../../content/phrases/catalog';
import { useTerms, type Terms } from '../../content/terms';
import { BestiarySection, EncountersSection } from '../encuentros/EncountersSection';
import { errorMessage } from '../personajes/shared';
import { CampaignImageField, type PickedImage } from './CampaignImageField';
import { Thumb } from './Thumb';
import styles from './campanas.module.css';

type CampaignDoc = NonNullable<FunctionReturnType<typeof api.campaigns.get>>;

const classLine = (
  c: { species: string | null; classes: { name: string }[]; level: number },
  t: Terms,
  p: CatalogPhrases,
) =>
  [
    c.species === null ? null : t.species(c.species),
    c.classes.length > 0 ? c.classes.map((k) => t.className(k.name)).join(' / ') : null,
    p.level(c.level),
  ]
    .filter(Boolean)
    .join(' · ');

/** /campanas/:id (§13.4): el Master administra; el jugador vincula sus personajes. */
export function Campana() {
  const { id = '' } = useParams();
  const campaign = useQuery(api.campaigns.get, { campaignId: id });

  if (campaign === undefined) {
    return (
      <main className={ui.shell}>
        <p role="status" className={ui.text}>
          Cargando…
        </p>
      </main>
    );
  }
  if (campaign === null) {
    return (
      <main className={ui.shell}>
        <div className={ui.column}>
          <p role="alert" className={ui.error}>
            No encontramos esta campaña.
          </p>
          <Link to="/" className={ui.btn}>
            Volver al inicio
          </Link>
        </div>
      </main>
    );
  }
  return (
    <main className={ui.shell}>
      <div className={`${ui.column} ${styles.wide}`}>
        <Link to="/" className={ui.back}>
          ← Inicio
        </Link>
        <header className={styles.hero}>
          <Thumb url={campaign.imageUrl} large />
          <div className={ui.stack} style={{ minWidth: 0, gap: 'var(--space-2)' }}>
            <h1 className={ui.title}>{campaign.name}</h1>
            <div className={ui.row}>
              <span className={ui.badge}>{campaign.role === 'master' ? 'Master' : 'Jugador'}</span>
              {campaign.openSession ? (
                <span className={`${ui.badge} ${ui.badgeLive}`}>Sesión abierta</span>
              ) : null}
            </div>
          </div>
        </header>
        {campaign.role === 'master' ? (
          <MasterView campaign={campaign} />
        ) : (
          <PlayerView campaign={campaign} />
        )}
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Master                                                              */
/* ------------------------------------------------------------------ */

function MasterView({ campaign }: { campaign: CampaignDoc }) {
  const navigate = useNavigate();
  const campaignId = campaign._id;
  const t = useTerms();
  const p = useCatalogPhrases();
  const openSession = useMutation(api.sessions.open);
  // Si hay un combate en curso, la campaña ofrece volver a él.
  const encounters = useQuery(api.encounters.listForCampaign, { campaignId });
  const activeFight = encounters?.find((e) => e.status === 'active');
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  async function onOpen() {
    setOpening(true);
    setError(null);
    try {
      const sessionId = await openSession({ campaignId });
      navigate(`/sesion/${sessionId}`);
    } catch (e) {
      setError(errorMessage(e));
      setOpening(false);
    }
  }

  const players = campaign.members.filter((m) => m.role === 'player');
  return (
    <>
      <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="c-sesion">
        <h2 id="c-sesion" className={ui.sectionTitle}>
          Sesión
        </h2>
        {campaign.openSession ? (
          <Link
            to={`/sesion/${campaign.openSession._id}`}
            className={`${ui.btn} ${ui.primary} ${ui.block}`}
          >
            Ir a la sesión
          </Link>
        ) : (
          <button
            type="button"
            className={`${ui.btn} ${ui.primary} ${ui.block}`}
            onClick={onOpen}
            disabled={opening}
          >
            {opening ? 'Abriendo…' : 'Abrir sesión'}
          </button>
        )}
        {activeFight ? (
          <Link
            to={`/campanas/${campaignId}/encuentros/${activeFight._id}/combate`}
            className={`${ui.btn} ${ui.primary} ${ui.block}`}
          >
            Ir al combate: {activeFight.name}
          </Link>
        ) : null}
        {error ? (
          <p role="alert" className={ui.error}>
            {error}
          </p>
        ) : null}
      </section>

      <div className={styles.grid}>
        <Invite campaign={campaign} />
        <Members campaign={campaign} />

        <section className={`${ui.frame} ${styles.span}`} aria-labelledby="c-pjs">
          <h2 id="c-pjs" className={ui.sectionTitle}>
            Personajes vinculados
          </h2>
          {campaign.characters.length === 0 ? (
            <p className={ui.text}>
              {players.length === 0
                ? 'Cuando invites a tus jugadores y vinculen sus personajes, aparecerán aquí.'
                : 'Ningún jugador ha vinculado un personaje todavía.'}
            </p>
          ) : (
            <ul className={styles.items}>
              {campaign.characters.map((c) => (
                <li key={c._id}>
                  <Link to={`/personajes/${c._id}`} className={styles.person}>
                    <Token token={c.token} size={48} />
                    <span className={styles.personText}>
                      <span className={styles.personName}>{c.name}</span>
                      <span className={ui.meta}>
                        {classLine(c, t, p)} · {p.ownedBy(c.ownerName)}
                      </span>
                    </span>
                    <span className={ui.meta}>Ver hoja</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <BestiarySection />
        <EncountersSection campaignId={campaignId} />

        <Settings campaign={campaign} />
      </div>
    </>
  );
}

function Invite({ campaign }: { campaign: CampaignDoc }) {
  const regenerate = useMutation(api.campaigns.regenerateInviteCode);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const code = campaign.inviteCode ?? '';
  const link = `${window.location.origin}/unirse/campana/${code}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('No pudimos copiar. Selecciona el enlace y cópialo a mano.');
    }
  }

  async function doRegenerate() {
    setError(null);
    try {
      await regenerate({ campaignId: campaign._id });
      setConfirming(false);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="c-invitar">
      <h2 id="c-invitar" className={ui.sectionTitle}>
        Invitar jugadores
      </h2>
      <p className={ui.text}>Comparte el enlace o el código con tus jugadores.</p>
      <p className={styles.codeBox} aria-label="Código de invitación">
        {code}
      </p>
      <p className={ui.meta}>{link}</p>
      <div className={ui.row}>
        <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={copy}>
          {copied ? 'Enlace copiado' : 'Copiar enlace'}
        </button>
        <button type="button" className={ui.btn} onClick={() => setConfirming(true)}>
          Generar código nuevo
        </button>
      </div>
      <p className={ui.meta} role="status">
        {copied ? 'Enlace copiado al portapapeles.' : ''}
      </p>
      {error && !confirming ? (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      ) : null}
      {confirming ? (
        <ConfirmDialog
          title="Generar código nuevo"
          text="El código y el enlace anteriores dejarán de funcionar. Quien ya está en la campaña sigue en ella."
          confirmLabel="Generar código"
          busyLabel="Generando…"
          error={error}
          onConfirm={doRegenerate}
          onCancel={() => {
            setConfirming(false);
            setError(null);
          }}
        />
      ) : null}
    </section>
  );
}

function Members({ campaign }: { campaign: CampaignDoc }) {
  const removeMember = useMutation(api.campaigns.removeMember);
  const [target, setTarget] = useState<{ userId: Id<'users'>; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const players = campaign.members.filter((m) => m.role === 'player');

  async function doRemove() {
    if (!target) return;
    setError(null);
    try {
      await removeMember({ campaignId: campaign._id, userId: target.userId });
      setTarget(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="c-miembros">
      <h2 id="c-miembros" className={ui.sectionTitle}>
        Jugadores ({players.length}/{campaign.maxPlayers})
      </h2>
      {players.length === 0 ? (
        <p className={ui.text}>Aún no se ha unido nadie.</p>
      ) : (
        <ul className={styles.items}>
          {players.map((m) => (
            <li key={m.userId} className={styles.person}>
              <span className={styles.personText}>
                <span className={styles.personName}>{m.name}</span>
              </span>
              <button
                type="button"
                className={`${ui.btn} ${ui.danger}`}
                onClick={() => setTarget({ userId: m.userId, name: m.name })}
                aria-label={`Quitar a ${m.name}`}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      {players.length >= campaign.maxPlayers ? (
        <p className={ui.hint}>La campaña está llena: el máximo es {campaign.maxPlayers}.</p>
      ) : null}
      {target ? (
        <ConfirmDialog
          title={`Quitar a ${target.name}`}
          text="Saldrá de la campaña, se desvincularán sus personajes y dejará las sesiones abiertas. Sus personajes no se borran."
          confirmLabel="Quitar jugador"
          busyLabel="Quitando…"
          error={error}
          onConfirm={doRemove}
          onCancel={() => {
            setTarget(null);
            setError(null);
          }}
        />
      ) : null}
    </section>
  );
}

function Settings({ campaign }: { campaign: CampaignDoc }) {
  const navigate = useNavigate();
  const rename = useMutation(api.campaigns.rename);
  const setImage = useMutation(api.campaigns.setImage);
  const generateUploadUrl = useMutation(api.campaigns.generateUploadUrl);
  const setShowMonsterAc = useMutation(api.campaigns.setShowMonsterAc);
  const remove = useMutation(api.campaigns.remove);
  const p = useCatalogPhrases();
  const [name, setName] = useState(campaign.name);
  const [image, setPicked] = useState<PickedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const trimmed = name.trim();
  const dirty = trimmed !== campaign.name || image !== null;

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (trimmed.length < 1 || trimmed.length > CAMPAIGN_NAME_MAX) {
      setError(`El nombre de la campaña debe tener entre 1 y ${CAMPAIGN_NAME_MAX} caracteres.`);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      if (trimmed !== campaign.name) await rename({ campaignId: campaign._id, name: trimmed });
      if (image) {
        const url = await generateUploadUrl({});
        const storageId = (await uploadBlob(url, image.blob)) as Id<'_storage'>;
        await setImage({ campaignId: campaign._id, image: storageId });
        setPicked(null);
      }
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onRemoveImage() {
    setError(null);
    try {
      await setImage({ campaignId: campaign._id, image: null });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function onToggleAc(value: boolean) {
    setError(null);
    try {
      await setShowMonsterAc({ campaignId: campaign._id, value });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function doDelete() {
    setDeleteError(null);
    try {
      await remove({ campaignId: campaign._id });
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteError(errorMessage(err));
    }
  }

  return (
    <section className={`${ui.frame} ${ui.stack} ${styles.span}`} aria-labelledby="c-ajustes">
      <h2 id="c-ajustes" className={ui.sectionTitle}>
        Ajustes de la campaña
      </h2>
      <form className={ui.stack} onSubmit={onSave} noValidate>
        <label className={ui.field}>
          Nombre
          <input
            className={ui.input}
            value={name}
            maxLength={CAMPAIGN_NAME_MAX}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
            disabled={busy}
          />
        </label>
        <CampaignImageField
          value={image}
          currentUrl={campaign.imageUrl}
          onChange={(v) => {
            setPicked(v);
            setSaved(false);
          }}
          onRemoveCurrent={onRemoveImage}
          disabled={busy}
        />
        <div className={ui.row}>
          <button type="submit" className={`${ui.btn} ${ui.primary}`} disabled={busy || !dirty}>
            {busy ? 'Guardando…' : 'Guardar cambios'}
          </button>
          {saved ? (
            <span className={ui.hint} role="status">
              Cambios guardados.
            </span>
          ) : null}
        </div>
      </form>
      <label className={ui.switchRow}>
        <span>
          {p.showMonsterAc}
          <span className={ui.meta} style={{ display: 'block' }}>
            {p.showMonsterAcHelp}
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className={ui.switch}
          checked={campaign.showMonsterAc}
          onChange={(e) => void onToggleAc(e.target.checked)}
        />
      </label>
      {error ? (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      ) : null}
      <hr style={{ width: '100%', border: 0, borderTop: '1px solid var(--edge)' }} />
      <button type="button" className={`${ui.btn} ${ui.danger}`} onClick={() => setDeleting(true)}>
        Borrar campaña
      </button>
      {deleting ? (
        <ConfirmDialog
          title={`Borrar «${campaign.name}»`}
          text="Se borrarán la campaña, sus sesiones, encuentros y vínculos. Los personajes de los jugadores no se borran. No se puede deshacer."
          confirmLabel="Borrar campaña"
          error={deleteError}
          onConfirm={doDelete}
          onCancel={() => {
            setDeleting(false);
            setDeleteError(null);
          }}
        />
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Jugador                                                             */
/* ------------------------------------------------------------------ */

function PlayerView({ campaign }: { campaign: CampaignDoc }) {
  const navigate = useNavigate();
  const mine = useQuery(api.characters.listMine);
  const t = useTerms();
  const p = useCatalogPhrases();
  const link = useMutation(api.campaigns.linkCharacter);
  const unlink = useMutation(api.campaigns.unlinkCharacter);
  const leave = useMutation(api.campaigns.leave);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  const linked = campaign.characters.filter((c) => c.isMine);
  const others = campaign.characters.filter((c) => !c.isMine);
  const linkedIds = new Set(linked.map((c) => c._id as string));
  const available = (mine ?? []).filter((c) => c.status === 'complete' && !linkedIds.has(c._id));
  const drafts = (mine ?? []).filter((c) => c.status === 'draft').length;

  async function act(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function doLeave() {
    setLeaveError(null);
    try {
      await leave({ campaignId: campaign._id });
      navigate('/', { replace: true });
    } catch (e) {
      setLeaveError(errorMessage(e));
    }
  }

  const session = campaign.openSession;
  return (
    <>
      {session ? (
        <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="c-sesion">
          <h2 id="c-sesion" className={ui.sectionTitle}>
            Hay una sesión en curso
          </h2>
          <Link
            to={session.joined ? `/sesion/${session._id}` : `/unirse?codigo=${session.code}`}
            className={`${ui.btn} ${ui.primary} ${ui.block}`}
          >
            Entrar a la sesión
          </Link>
        </section>
      ) : null}

      <div className={styles.grid}>
        <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="c-mios">
          <h2 id="c-mios" className={ui.sectionTitle}>
            Mis personajes en esta campaña
          </h2>
          {linked.length === 0 ? (
            <p className={ui.text}>Aún no has vinculado ningún personaje.</p>
          ) : (
            <ul className={styles.items}>
              {linked.map((c) => (
                <li key={c._id} className={styles.person}>
                  <Token token={c.token} size={48} />
                  <span className={styles.personText}>
                    <span className={styles.personName}>{c.name}</span>
                    <span className={ui.meta}>{classLine(c, t, p)}</span>
                  </span>
                  <button
                    type="button"
                    className={ui.btn}
                    aria-label={`Desvincular a ${c.name}`}
                    onClick={() =>
                      void act(() =>
                        unlink({
                          campaignId: campaign._id,
                          characterId: c._id as Id<'characters'>,
                        }),
                      )
                    }
                  >
                    Desvincular
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h3 className={ui.sectionTitle} style={{ fontSize: 18, marginTop: 'var(--space-3)' }}>
            Vincular un personaje
          </h3>
          {mine === undefined ? (
            <p className={ui.meta} role="status">
              Cargando…
            </p>
          ) : available.length === 0 ? (
            <p className={ui.text}>
              {mine.length === 0
                ? 'Aún no tienes personajes.'
                : 'No tienes más personajes completos para vincular.'}
            </p>
          ) : (
            <ul className={styles.items}>
              {available.map((c) => (
                <li key={c._id} className={styles.person}>
                  <Token token={c.token} size={48} />
                  <span className={styles.personText}>
                    <span className={styles.personName}>{c.name}</span>
                    <span className={ui.meta}>{classLine(c, t, p)}</span>
                  </span>
                  <button
                    type="button"
                    className={`${ui.btn} ${ui.primary}`}
                    aria-label={`Vincular a ${c.name}`}
                    onClick={() =>
                      void act(() =>
                        link({ campaignId: campaign._id, characterId: c._id as Id<'characters'> }),
                      )
                    }
                  >
                    Vincular
                  </button>
                </li>
              ))}
            </ul>
          )}
          {drafts > 0 ? (
            <p className={ui.meta}>
              Los borradores no se pueden vincular: termínalos primero en el editor.
            </p>
          ) : null}
          <Link to="/personajes/nuevo" className={ui.btn}>
            Nuevo personaje
          </Link>
          {error ? (
            <p role="alert" className={ui.error}>
              {error}
            </p>
          ) : null}
        </section>

        <section className={`${ui.frame} ${ui.stack}`} aria-labelledby="c-otros">
          <h2 id="c-otros" className={ui.sectionTitle}>
            Personajes de la mesa
          </h2>
          {others.length === 0 ? (
            <p className={ui.text}>Nadie más ha vinculado un personaje todavía.</p>
          ) : (
            <ul className={styles.items}>
              {others.map((c) => (
                <li key={c._id} className={styles.person}>
                  <Token token={c.token} size={48} />
                  <span className={styles.personText}>
                    <span className={styles.personName}>{c.name}</span>
                    <span className={ui.meta}>
                      {classLine(c, t, p)} · {p.ownedBy(c.ownerName)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${ui.frame} ${ui.stack} ${styles.span}`} aria-labelledby="c-salir">
          <h2 id="c-salir" className={ui.sectionTitle}>
            Salir
          </h2>
          <button
            type="button"
            className={`${ui.btn} ${ui.danger}`}
            onClick={() => setLeaving(true)}
          >
            Salir de la campaña
          </button>
        </section>
      </div>

      {leaving ? (
        <ConfirmDialog
          title={`Salir de «${campaign.name}»`}
          text="Se desvincularán tus personajes de esta campaña y dejarás las sesiones abiertas. Tus personajes no se borran. Para volver necesitarás una invitación."
          confirmLabel="Salir de la campaña"
          busyLabel="Saliendo…"
          error={leaveError}
          onConfirm={doLeave}
          onCancel={() => {
            setLeaving(false);
            setLeaveError(null);
          }}
        />
      ) : null}
    </>
  );
}
