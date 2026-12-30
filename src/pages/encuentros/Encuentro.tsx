import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { SRD_LABEL } from '../../content/catalog';
import { useTerms } from '../../content/terms';
import { Token } from '../../tokens/Token';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Icon } from '../../ui/icons';
import ui from '../../ui/ui.module.css';
import styles from '../bestiario/bestiario.module.css';
import { errorMessage } from '../personajes/shared';

type EncounterData = NonNullable<FunctionReturnType<typeof api.encounters.get>>;
type Instance = EncounterData['combatants'][number];

/** Cuántos monstruos dejan sitio para los 6 personajes (25 combatientes, §15). */
export const MONSTER_WARNING_FROM = 19;

const PICKER_EMPTY_LIMIT = 6;
const PICKER_PAGE = 12;

/** Nombre del grupo: el de la primera instancia sin su letra final ("Goblin A" -> "Goblin"). */
export const groupName = (instanceName: string) => instanceName.replace(/ [A-Z]{1,3}$/, '');

/** /campanas/:id/encuentros/:encId: constructor de un encuentro preparado (§4.5). */
export function Encuentro() {
  const { id = '', encId = '' } = useParams();
  const data = useQuery(api.encounters.get, { encounterId: encId as Id<'encounters'> });

  if (data === undefined) {
    return (
      <main className={ui.shell}>
        <p role="status" className={ui.text}>
          Cargando…
        </p>
      </main>
    );
  }
  if (data === null) {
    return (
      <main className={ui.shell}>
        <div className={ui.column}>
          <p role="alert" className={ui.error}>
            No encontramos este encuentro.
          </p>
          <Link to={`/campanas/${id}`} className={ui.btn}>
            Volver a la campaña
          </Link>
        </div>
      </main>
    );
  }
  if (data.encounter.status !== 'prepared') return <Played data={data} />;
  return <Builder data={data} />;
}

/** Un encuentro que ya empezó o terminó: no se edita; se vuelve al combate o a la campaña. */
function Played({ data }: { data: EncounterData }) {
  const t = useTerms();
  const { encounter, campaign, combatants } = data;
  const active = encounter.status === 'active';
  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        <Link to={`/campanas/${campaign._id}`} className={styles.back}>
          ← {campaign.name}
        </Link>
        <h1 className={ui.title}>{encounter.name}</h1>
        <section className={`${ui.frame} ${ui.stack}`} aria-label="Estado del combate">
          <div className={ui.row}>
            <span className={`${ui.badge} ${active ? ui.badgeLive : ''}`}>
              {active ? 'En combate' : 'Terminado'}
            </span>
            <span className={ui.meta}>{combatants.length} combatientes</span>
          </div>
          {active ? (
            <>
              <p className={ui.text}>
                {encounter.round === 0
                  ? 'El combate está en la fase de iniciativa.'
                  : `El combate sigue en la ronda ${encounter.round}.`}
              </p>
              <Link
                to={`/campanas/${campaign._id}/encuentros/${encounter._id}/combate`}
                className={`${ui.btn} ${ui.primary} ${ui.block}`}
              >
                Ir al combate
              </Link>
            </>
          ) : (
            <>
              <p className={ui.text}>
                El combate terminó
                {encounter.round > 0 ? ` en la ronda ${encounter.round}` : ''}. Los personajes
                conservan los {t.hp} con los que acabaron.
              </p>
              <Link to={`/campanas/${campaign._id}`} className={`${ui.btn} ${ui.block}`}>
                Volver a la campaña
              </Link>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

function Builder({ data }: { data: EncounterData }) {
  const navigate = useNavigate();
  const { encounter, campaign, combatants, max, openSession } = data;
  const encounterId = encounter._id;
  const startCombat = useMutation(api.combat.startCombat);
  const [groupMonsters, setGroupMonsters] = useState(false);
  const [starting, setStarting] = useState(false);
  const rename = useMutation(api.encounters.rename);
  const duplicate = useMutation(api.encounters.duplicate);
  const remove = useMutation(api.encounters.remove);
  const rollHp = useMutation(api.encounters.rollHp);
  const t = useTerms();
  const [name, setName] = useState(encounter.name);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function onStart() {
    setStarting(true);
    setError(null);
    try {
      await startCombat({ encounterId, groupMonsters });
      navigate(`/campanas/${campaign._id}/encuentros/${encounterId}/combate`);
    } catch (e) {
      setError(errorMessage(e));
      setStarting(false);
    }
  }

  const monsters = combatants.filter((c) => c.kind === 'monster');
  const hidden = monsters.filter((c) => c.hidden).length;

  async function act(fn: () => Promise<unknown>, done?: string) {
    setError(null);
    setStatus(null);
    try {
      await fn();
      if (done) setStatus(done);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  function onRename(e: FormEvent) {
    e.preventDefault();
    void act(() => rename({ encounterId, name }), 'Nombre guardado.');
  }

  // Agrupa las instancias por monstruo (las que perdieron su ficha, por su nombre base).
  const groups: {
    key: string;
    title: string;
    monsterId: Id<'monsters'> | null;
    items: Instance[];
  }[] = [];
  for (const c of monsters) {
    const key = c.monsterId ?? `x:${groupName(c.name)}`;
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, title: groupName(c.name), monsterId: c.monsterId, items: [] };
      groups.push(g);
    }
    g.items.push(c);
  }

  return (
    <main className={ui.shell}>
      <div className={styles.wide}>
        <Link to={`/campanas/${campaign._id}`} className={styles.back}>
          ← {campaign.name}
        </Link>
        <header className={ui.stack} style={{ gap: 'var(--space-2)' }}>
          <h1 className={ui.title}>{encounter.name}</h1>
          <div className={ui.row}>
            <span className={ui.badge}>Preparado</span>
            <span className={ui.meta}>
              {combatants.length} de {max} combatientes · {hidden}{' '}
              {hidden === 1 ? 'oculto' : 'ocultos'}
            </span>
          </div>
        </header>

        {monsters.length > MONSTER_WARNING_FROM ? (
          <p className={styles.warn} role="status">
            Deja sitio para hasta 6 personajes: el combate admite {max} combatientes.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className={ui.error}>
            {error}
          </p>
        ) : null}
        {status ? (
          <p role="status" className={ui.hint}>
            {status}
          </p>
        ) : null}

        <section className={`${ui.frame} ${ui.stack}`} aria-label="Monstruos del encuentro">
          <h2 className={ui.sectionTitle} style={{ margin: 0 }}>
            Monstruos del encuentro
          </h2>
          {groups.length === 0 ? (
            <p className={ui.text}>Añade monstruos con el buscador de abajo.</p>
          ) : (
            groups.map((g) => (
              <div key={g.key} className={styles.group} role="group" aria-label={g.title}>
                <div className={styles.groupHead}>
                  <h3 className={styles.groupTitle}>
                    {g.title} <span className={ui.meta}>×{g.items.length}</span>
                  </h3>
                  {g.items.some((i) => i.hpFormula) ? (
                    <button
                      type="button"
                      className={ui.btn}
                      aria-label={`Tirar ${t.hp} de todos: ${g.title}`}
                      onClick={() =>
                        void act(
                          () =>
                            g.monsterId
                              ? rollHp({ encounterId, monsterId: g.monsterId })
                              : Promise.resolve(),
                          `${t.hp} tirados.`,
                        )
                      }
                    >
                      <Icon name="dice" size={18} /> Tirar {t.hp} (todos)
                    </button>
                  ) : null}
                </div>
                <ul className={styles.rows}>
                  {g.items.map((c) => (
                    <li key={`${c._id}-${c.name}-${c.hp}`}>
                      <InstanceRow combatant={c} encounterId={encounterId} act={act} />
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>

        <AddMonsters
          encounterId={encounterId}
          onError={setError}
          full={combatants.length >= max}
          room={max - combatants.length}
        />

        <section className={`${ui.frame} ${ui.stack}`} aria-label="Datos del encuentro">
          <form className={ui.stack} onSubmit={onRename} noValidate>
            <label className={ui.field}>
              Nombre del encuentro
              <input
                className={ui.input}
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <div className={ui.row}>
              <button
                type="submit"
                className={ui.btn}
                disabled={name.trim() === encounter.name || name.trim() === ''}
              >
                Guardar nombre
              </button>
              <button
                type="button"
                className={ui.btn}
                onClick={() =>
                  void act(async () => {
                    const copyId = await duplicate({ encounterId });
                    navigate(`/campanas/${campaign._id}/encuentros/${copyId}`);
                  })
                }
              >
                <Icon name="copy" size={18} /> Duplicar
              </button>
              <button
                type="button"
                className={`${ui.btn} ${ui.danger}`}
                onClick={() => setDeleting(true)}
              >
                <Icon name="trash" size={18} /> Borrar
              </button>
            </div>
          </form>
          <div className={ui.stack}>
            <label className={ui.switchRow}>
              <span>Agrupar monstruos en una tirada</span>
              <input
                type="checkbox"
                role="switch"
                className={ui.switch}
                checked={groupMonsters}
                onChange={(e) => setGroupMonsters(e.target.checked)}
              />
            </label>
            <button
              type="button"
              className={`${ui.btn} ${ui.primary} ${ui.block}`}
              disabled={openSession === null || combatants.length === 0 || starting}
              aria-describedby="iniciar-motivo"
              onClick={() => void onStart()}
            >
              {starting ? 'Iniciando…' : 'Iniciar combate'}
            </button>
            <p id="iniciar-motivo" className={ui.meta}>
              {openSession === null ? (
                <>
                  Para iniciar el combate hay que abrir una sesión.{' '}
                  <Link to={`/campanas/${campaign._id}`} className={ui.link}>
                    Abrir sesión en la campaña
                  </Link>
                </>
              ) : combatants.length === 0 ? (
                'Añade al menos un monstruo.'
              ) : (
                'Entran los personajes conectados a la sesión. Tirarán su iniciativa desde el celular.'
              )}
            </p>
          </div>
        </section>

        {deleting ? (
          <ConfirmDialog
            title={`Borrar «${encounter.name}»`}
            text="Se borra el encuentro con todos sus monstruos. Tu bestiario no cambia. No se puede deshacer."
            confirmLabel="Borrar encuentro"
            error={deleteError}
            onConfirm={async () => {
              setDeleteError(null);
              try {
                await remove({ encounterId });
                navigate(`/campanas/${campaign._id}`, { replace: true });
              } catch (e) {
                setDeleteError(errorMessage(e));
              }
            }}
            onCancel={() => {
              setDeleting(false);
              setDeleteError(null);
            }}
          />
        ) : null}
      </div>
    </main>
  );
}

function InstanceRow({
  combatant: c,
  encounterId,
  act,
}: {
  combatant: Instance;
  encounterId: Id<'encounters'>;
  act: (fn: () => Promise<unknown>, done?: string) => Promise<void>;
}) {
  const update = useMutation(api.encounters.updateCombatant);
  const setHidden = useMutation(api.encounters.setHidden);
  const revealAc = useMutation(api.encounters.revealAc);
  const rollHp = useMutation(api.encounters.rollHp);
  const t = useTerms();
  const removeCombatant = useMutation(api.encounters.removeCombatant);
  const [name, setName] = useState(c.name);
  const [hp, setHp] = useState(String(c.hp));

  function saveName() {
    if (name.trim() !== c.name) void act(() => update({ combatantId: c._id, name }));
  }
  function saveHp() {
    const n = Number(hp);
    if (hp.trim() !== '' && n !== c.hp) void act(() => update({ combatantId: c._id, hp: n }));
  }

  return (
    <div className={`${styles.inst} ${c.hidden ? styles.instHidden : ''}`}>
      <Token token={c.token} size={48} hidden={c.hidden} />
      <div className={styles.instFields}>
        <input
          className={ui.input}
          aria-label={`Nombre de ${c.name}`}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <input
          className={ui.input}
          type="number"
          inputMode="numeric"
          min={1}
          max={999}
          aria-label={`${t.hp} de ${c.name}`}
          value={hp}
          onChange={(e) => setHp(e.target.value)}
          onBlur={saveHp}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <span className={ui.meta}>
          {t.ac} {c.ac}
        </span>
      </div>
      <div className={styles.instTools}>
        <button
          type="button"
          className={`${ui.btn} ${styles.iconBtn} ${c.hidden ? styles.on : ''}`}
          aria-pressed={c.hidden}
          aria-label={`Oculto: ${c.name}`}
          onClick={() => void act(() => setHidden({ combatantId: c._id, hidden: !c.hidden }))}
        >
          <Icon name={c.hidden ? 'eyeOff' : 'eye'} size={18} /> {c.hidden ? 'Oculto' : 'Visible'}
        </button>
        <button
          type="button"
          className={`${ui.btn} ${styles.iconBtn} ${c.acRevealed ? styles.on : ''}`}
          aria-pressed={c.acRevealed}
          aria-label={`${t.ac} revelada: ${c.name}`}
          onClick={() => void act(() => revealAc({ combatantId: c._id, revealed: !c.acRevealed }))}
        >
          <Icon name="shield" size={18} /> {c.acRevealed ? `${t.ac} revelada` : `Revelar ${t.ac}`}
        </button>
        {c.hpFormula ? (
          <button
            type="button"
            className={`${ui.btn} ${styles.iconBtn}`}
            aria-label={`Tirar ${t.hp} de ${c.name}`}
            onClick={() => void act(() => rollHp({ encounterId, combatantId: c._id }))}
          >
            <Icon name="dice" size={18} /> Tirar {t.hp}
          </button>
        ) : null}
        <button
          type="button"
          className={`${ui.btn} ${ui.danger} ${styles.iconBtn}`}
          aria-label={`Quitar ${c.name}`}
          onClick={() => void act(() => removeCombatant({ combatantId: c._id }))}
        >
          <Icon name="trash" size={18} /> Quitar
        </button>
      </div>
    </div>
  );
}

/** Buscador de monstruos (mi bestiario y el SRD juntos) con cantidad. */
function AddMonsters({
  encounterId,
  onError,
  full,
  room,
}: {
  encounterId: Id<'encounters'>;
  onError: (message: string | null) => void;
  full: boolean;
  room: number;
}) {
  const [search, setSearch] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [asHidden, setAsHidden] = useState(false);
  const term = search.trim();
  const [shown, setShown] = useState(PICKER_PAGE);
  const t = useTerms();
  const sort = t.lang === 'en' ? { lang: t.lang } : {};
  // Sin búsqueda: solo mi bestiario (6). Con búsqueda: bestiario y SRD juntos (12, con "Mostrar más").
  const res = useQuery(
    api.bestiary.picker,
    term === ''
      ? { ...sort, ownOnly: true, limit: PICKER_EMPTY_LIMIT }
      : { ...sort, search: term, limit: shown },
  );
  const addMonsters = useMutation(api.encounters.addMonsters);
  const [note, setNote] = useState<string | null>(null);

  async function add(monsterId: string, label: string) {
    onError(null);
    setNote(null);
    const qty = Number(quantity);
    try {
      const r = await addMonsters({
        encounterId,
        monsterId: monsterId as Id<'monsters'>,
        quantity: qty,
        hidden: asHidden,
      });
      setNote(
        `${qty} × ${label} añadido${qty === 1 ? '' : 's'}${r.imported ? ' (importado a tu bestiario)' : ''}.`,
      );
    } catch (e) {
      onError(errorMessage(e));
    }
  }

  return (
    <section className={`${ui.frame} ${ui.stack}`} aria-label="Añadir monstruos">
      <h2 className={ui.sectionTitle} style={{ margin: 0 }}>
        Añadir monstruos
      </h2>
      <div className={styles.filters}>
        <label className={ui.field}>
          Buscar
          <input
            className={ui.input}
            type="search"
            value={search}
            placeholder="En tu bestiario y en el SRD"
            onChange={(e) => {
              setSearch(e.target.value);
              setShown(PICKER_PAGE);
            }}
          />
        </label>
        <label className={ui.field}>
          Cantidad
          <input
            className={`${ui.input} ${styles.qty}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={25}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </label>
      </div>
      <label className={ui.switchRow}>
        <span>Añadir como ocultos</span>
        <input
          type="checkbox"
          role="switch"
          className={ui.switch}
          checked={asHidden}
          onChange={(e) => setAsHidden(e.target.checked)}
        />
      </label>
      {full ? (
        <p className={ui.hint}>El encuentro está lleno (25 combatientes).</p>
      ) : (
        <p className={ui.meta}>Caben {room} más.</p>
      )}
      {note ? (
        <p role="status" className={ui.hint}>
          {note}
        </p>
      ) : null}
      {res === undefined ? (
        <p role="status" className={ui.meta}>
          Cargando…
        </p>
      ) : res.items.length === 0 && term !== '' ? (
        <p className={ui.text}>Ningún monstruo coincide.</p>
      ) : (
        <ul className={`${styles.rows} ${styles.scroll}`}>
          {res.items
            .map((i) => ({ ...i, name: t.monster(i.name, i.nameEn, i.renamed).primary }))
            .map((m) => (
              <li key={`${m.source}-${m.id}`} className={styles.srdRow}>
                <Token token={m.token} size={44} />
                <span className={styles.cardText}>
                  <span className={styles.cardName}>{m.name}</span>
                  <span className={ui.meta}>
                    {m.type} · {t.cr} {m.cr} · {t.ac} {m.ac} · {t.hp} {m.hp}
                  </span>
                  <span className={styles.tags}>
                    <span className={`${styles.tag} ${m.source === 'own' ? styles.tagOwn : ''}`}>
                      {m.source === 'own' ? 'Tu bestiario' : SRD_LABEL}
                    </span>
                    {m.inBestiary ? (
                      <span className={`${styles.tag} ${styles.tagOwn}`}>
                        Ya está en tu bestiario
                      </span>
                    ) : null}
                  </span>
                </span>
                <button
                  type="button"
                  className={`${ui.btn} ${ui.primary}`}
                  disabled={full}
                  aria-label={`Añadir ${m.name}${m.source === 'srd' ? ' (SRD)' : ''}`}
                  onClick={() => void add(m.id, m.name)}
                >
                  <Icon name="plus" size={18} /> Añadir
                </button>
              </li>
            ))}
        </ul>
      )}
      {res !== undefined && term === '' ? (
        <p className={ui.meta}>Escribe para buscar también en el SRD ({res.srdTotal} monstruos)</p>
      ) : null}
      {res !== undefined && term !== '' && res.total > res.items.length ? (
        <button type="button" className={ui.btn} onClick={() => setShown((n) => n + PICKER_PAGE)}>
          Mostrar más
        </button>
      ) : null}
    </section>
  );
}
