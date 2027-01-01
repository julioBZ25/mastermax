import { useMutation } from 'convex/react';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { useCharacterPhrases } from '../content/phrases/characters';
import { useCounterPhrases } from '../content/phrases/counters';
import { errorMessage, type CharacterDoc } from '../pages/personajes/shared';
import ui from '../ui/ui.module.css';
import { CounterList } from './CounterList';
import styles from './counters.module.css';
import type { CounterDraft } from './input';
import { LevelNotices } from './LevelNotices';
import { useOneAtATime } from './useOneAtATime';

/** Usos de rasgos en la ficha (§6.14): el dueño gasta fuera de combate; el Master solo lee. */
export function SheetCounters({ character: c }: { character: CharacterDoc }) {
  const p = useCounterPhrases();
  const errors = useCharacterPhrases();
  const changeCounter = useMutation(api.characters.changeCounter);
  const saveCounters = useMutation(api.characters.saveCounters);
  const [error, setError] = useState<string | null>(null);
  const onError = useCallback((e: unknown) => setError(errorMessage(e, errors)), [errors]);
  const { busy, run } = useOneAtATime(onError);
  const characterId = c._id as Id<'characters'>;
  const counters = c.counters ?? [];

  if (counters.length === 0) {
    return c.isOwner ? (
      <p className={ui.meta}>
        {p.emptySheet}{' '}
        <Link to={`/personajes/${c._id}/editar?paso=7`} className={`${ui.btn}`}>
          {p.goToEditor}
        </Link>
      </p>
    ) : null;
  }

  const save = (list: CounterDraft[]) => {
    setError(null);
    void run(() => saveCounters({ characterId, counters: list }));
  };

  return (
    <div className={styles.section} role="group" aria-label={p.title}>
      <h3 className={styles.title}>{p.title}</h3>
      {c.isOwner && c.inCombat ? <p className={ui.hint}>{p.inCombat}</p> : null}
      {c.isOwner ? (
        <LevelNotices character={c} counters={counters} disabled={busy} onSave={save} />
      ) : null}
      <CounterList
        counters={counters}
        classes={c.classes}
        disabled={c.inCombat}
        onError={onError}
        onChange={
          c.isOwner
            ? (counterId, delta) => {
                setError(null);
                return changeCounter({ characterId, counterId, delta });
              }
            : undefined
        }
      />
      {error ? (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
