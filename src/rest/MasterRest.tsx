import { useMutation } from 'convex/react';
import { useId, useRef, useState } from 'react';
import { api } from '../../convex/_generated/api';
import { useMarkGameScreen } from '../content/gameScreen';
import { useRestMasterPhrases } from '../content/phrases/restMaster';
import { errorMessage } from '../pages/personajes/shared';
import { Token } from '../tokens/Token';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import ui from '../ui/ui.module.css';
import type { MasterRestProps, PartyRest } from './contract';
import styles from './masterRest.module.css';

type Participant = PartyRest['participants'][number];

function Row({ p, kind }: { p: Participant; kind: PartyRest['kind'] }) {
  const t = useRestMasterPhrases();
  const nameId = useId();
  const changes = p.projected !== p.hp;
  const slots = p.pactSlots.filter((s) => s.chosen > 0);
  return (
    <li className={styles.row} aria-labelledby={nameId}>
      <Token token={p.token} size={40} />
      <div className={styles.info}>
        <span id={nameId} className={styles.name}>
          {p.name}
        </span>
        <p className={styles.hp}>
          <span aria-hidden="true">
            {t.hpUnit} {p.hp}
            {changes ? (
              <>
                {' → '}
                <strong className={styles.next}>{p.projected}</strong>
              </>
            ) : null}
            {' / '}
            {p.hpMax}
          </span>
          <span className={styles.srOnly}>
            {changes ? t.hpProjected(p.hp, p.projected, p.hpMax) : t.hpNow(p.hp, p.hpMax)}
          </span>
        </p>
        {kind === 'long' ? null : p.spent.length === 0 ? (
          <p className={ui.meta}>{t.noDice}</p>
        ) : (
          <ul className={styles.dice}>
            {p.spent.map((d, i) => (
              <li key={i}>
                1{d.die}: {d.roll} {p.conMod < 0 ? '−' : '+'} {Math.abs(p.conMod)} = {d.healed}{' '}
                {t.hpUnit}
                {d.healed > d.roll + p.conMod ? ` ${t.minimum}` : ''}
              </li>
            ))}
          </ul>
        )}
        {slots.length > 0 ? (
          <p className={ui.meta}>
            {t.slots(slots.map((s) => t.slot(s.level, s.chosen)).join(', '))}
          </p>
        ) : null}
      </div>
      <span className={p.ready ? styles.ready : styles.resting}>
        {p.ready ? t.ready : t.resting}
      </span>
    </li>
  );
}

/** Pantalla del Master con el descanso abierto (§6.13, DISENO §10.2). */
export function MasterRest({ rest, code }: MasterRestProps) {
  const t = useRestMasterPhrases();
  useMarkGameScreen(true);
  const finish = useMutation(api.rests.finish);
  const interrupt = useMutation(api.rests.interrupt);
  const [asking, setAsking] = useState<'finish' | 'interrupt' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Dos toques seguidos llegan antes de volver a pintar: el estado no basta.
  const sending = useRef(false);

  const missing = rest.participants.filter((p) => !p.ready).map((p) => p.name);

  async function send(action: typeof finish | typeof interrupt) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await action({ restId: rest.restId });
      setAsking(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  function cancel() {
    setAsking(null);
    setError(null);
  }

  return (
    <main className={ui.shell}>
      <div className={ui.column}>
        <h1 className={ui.title}>{t.title[rest.kind]}</h1>
        <p className={styles.code}>
          {t.code}: <strong aria-label={t.codeLabel(code.split('').join(' '))}>{code}</strong>
        </p>
        <section className={`${ui.frame} ${ui.stack}`} aria-label={t.party}>
          <ul className={styles.list}>
            {rest.participants.map((p) => (
              <Row key={p.characterId} p={p} kind={rest.kind} />
            ))}
          </ul>
        </section>
        {error && asking === null ? (
          <p role="alert" className={ui.error}>
            {error}
          </p>
        ) : null}
        <div className={styles.footer}>
          <button
            type="button"
            className={`${ui.btn} ${ui.primary} ${ui.block}`}
            disabled={busy}
            onClick={() => (missing.length > 0 ? setAsking('finish') : void send(finish))}
          >
            {t.finish}
          </button>
          <button
            type="button"
            className={`${ui.btn} ${ui.danger} ${ui.block}`}
            disabled={busy}
            onClick={() => setAsking('interrupt')}
          >
            {t.interrupt}
          </button>
        </div>
      </div>
      {asking === 'finish' ? (
        <ConfirmDialog
          title={t.finishTitle}
          // Si todos se ponen listos con el diálogo abierto, la lista queda vacía.
          text={missing.length > 0 ? t.finishText(t.list(missing)) : ''}
          confirmLabel={t.finish}
          busyLabel={t.finishing}
          cancelLabel={t.keepWaiting}
          error={error}
          onConfirm={() => send(finish)}
          onCancel={cancel}
        />
      ) : null}
      {asking === 'interrupt' ? (
        <ConfirmDialog
          title={t.interruptTitle}
          text={t.interruptText}
          confirmLabel={t.interrupt}
          busyLabel={t.interrupting}
          cancelLabel={t.keepResting}
          error={error}
          onConfirm={() => send(interrupt)}
          onCancel={cancel}
        />
      ) : null}
    </main>
  );
}
