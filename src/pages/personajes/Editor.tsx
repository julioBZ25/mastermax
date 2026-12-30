import { useMutation, useQuery } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { useCharacterPhrases } from '../../content/phrases/characters';
import ui from '../../ui/ui.module.css';
import { imageErrorText, useTokenPhrases } from '../../content/phrases/tokens';
import { uploadBlob } from '../../tokens/image';
import type { TokenSelection } from '../../tokens/TokenPicker';
import styles from './personajes.module.css';
import { LAST_STEP, type CharacterDoc } from './shared';
import { Ataques } from './steps/Ataques';
import { Caracteristicas } from './steps/Caracteristicas';
import { Combate } from './steps/Combate';
import { Competencias } from './steps/Competencias';
import { Conjuros } from './steps/Conjuros';
import { DadosGolpe } from './steps/DadosGolpe';
import { Identidad, type IdentityData } from './steps/Identidad';
import { Rasgos } from './steps/Rasgos';

type StepArg = FunctionArgs<typeof api.characters.saveStep>['data'];

/** /personajes/nuevo y /personajes/:id/editar: editor de 8 pasos que se guarda a medias (§4.2). */
export function Editor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const character = useQuery(api.characters.get, id ? { characterId: id } : 'skip');
  const create = useMutation(api.characters.create);
  const saveStep = useMutation(api.characters.saveStep);
  const complete = useMutation(api.characters.complete);
  const setToken = useMutation(api.characters.setToken);
  const generateUploadUrl = useMutation(api.characters.generateUploadUrl);
  // Si crear funcionó pero el token falló, el reintento reutiliza este personaje.
  const [createdId, setCreatedId] = useState<Id<'characters'> | null>(null);

  const p = useCharacterPhrases();
  const tokenPhrases = useTokenPhrases();

  const isNew = id === undefined;
  const stepParam = params.get('paso');
  // Cada paso empieza arriba.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [stepParam]);

  if (!isNew && character === undefined) {
    return (
      <main className={ui.shell}>
        <p role="status" className={ui.text}>
          {p.loading}
        </p>
      </main>
    );
  }
  if (!isNew && (character === null || character?.isOwner === false)) {
    return (
      <main className={ui.shell}>
        <div className={ui.column}>
          <p role="alert" className={ui.error}>
            {p.notFound}
          </p>
          <Link to="/" className={ui.btn}>
            {p.backToStart}
          </Link>
        </div>
      </main>
    );
  }

  const doc: CharacterDoc | null = isNew ? null : (character ?? null);
  const requested = Number(params.get('paso'));
  const step = isNew
    ? 1
    : Number.isInteger(requested) && requested >= 1 && requested <= LAST_STEP
      ? requested
      : Math.min(Math.max(doc?.editorStep ?? 1, 1), LAST_STEP);
  const characterId = doc?._id ?? createdId;

  const goStep = (n: number) => {
    if (id) setParams({ paso: String(n) });
  };

  async function applyToken(cid: Id<'characters'>, token: TokenSelection) {
    if (token.kind === 'pool') {
      await setToken({
        characterId: cid,
        token: { kind: 'pool', key: token.key, color: token.color },
      });
      return;
    }
    const url = await generateUploadUrl({});
    const storageId = (await uploadBlob(url, token.blob).catch((e: unknown) => {
      throw e instanceof Error ? new Error(imageErrorText(e.message, tokenPhrases)) : e;
    })) as Id<'_storage'>;
    await setToken({ characterId: cid, token: { kind: 'upload', storageId } });
  }

  async function saveIdentity(data: IdentityData, token: TokenSelection | null) {
    let cid = characterId;
    if (cid === null) {
      cid = await create({ name: data.name, species: data.species, classes: data.classes });
      setCreatedId(cid);
    } else {
      await saveStep({ characterId: cid, data: { step: 1, ...data } });
    }
    if (token) await applyToken(cid, token);
    navigate(`/personajes/${cid}/editar?paso=2`, { replace: isNew });
  }

  /** Guarda un paso y pasa al siguiente. */
  async function save(data: StepArg) {
    if (!characterId) return;
    await saveStep({ characterId, data });
    goStep(Math.min(data.step + 1, LAST_STEP));
  }
  const back = () => goStep(step - 1);

  async function finish(hitDice: Record<string, number>) {
    if (!characterId) return;
    await saveStep({ characterId, data: { step: 8, hitDice } });
    await complete({ characterId });
    navigate(`/personajes/${characterId}`);
  }

  return (
    <main className={ui.shell}>
      <div className={`${ui.column} ${styles.wide}`}>
        <Link to={characterId ? `/personajes/${characterId}` : '/'} className={styles.back}>
          ← {characterId ? p.viewSheet : p.home}
        </Link>
        <header className={styles.stepHead}>
          <h1 className={ui.title}>{doc ? doc.name : p.newCharacter}</h1>
          <p className={ui.text} aria-live="polite">
            {p.stepOf(step, LAST_STEP, p.stepTitles[step - 1]!)}
          </p>
          <ol className={styles.progress} aria-hidden="true">
            {p.stepTitles.map((t, i) => (
              <li
                key={t}
                className={i + 1 < step ? styles.done : i + 1 === step ? styles.now : ''}
              />
            ))}
          </ol>
          {!isNew ? (
            <label className={`${ui.field} ${styles.jump}`}>
              {p.goToStep}
              <select
                className={ui.input}
                value={step}
                onChange={(e) => goStep(Number(e.target.value))}
              >
                {p.stepTitles.map((t, i) => (
                  <option key={t} value={i + 1}>
                    {i + 1}. {t}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </header>

        {step === 1 ? (
          <Identidad key={doc?._id ?? 'nuevo'} character={doc} onSave={saveIdentity} />
        ) : doc === null ? null : step === 2 ? (
          <Caracteristicas
            key={2}
            character={doc}
            onBack={back}
            onSave={(abilities) => save({ step: 2, abilities })}
          />
        ) : step === 3 ? (
          <Combate key={3} character={doc} onBack={back} onSave={(d) => save({ step: 3, ...d })} />
        ) : step === 4 ? (
          <Competencias
            key={4}
            character={doc}
            onBack={back}
            onSave={(saveProfs, skillProfs) => save({ step: 4, saveProfs, skillProfs })}
          />
        ) : step === 5 ? (
          <Ataques
            key={5}
            character={doc}
            onBack={back}
            onSave={(attacks) => save({ step: 5, attacks })}
          />
        ) : step === 6 ? (
          <Conjuros key={6} character={doc} onBack={back} onSave={(d) => save({ step: 6, ...d })} />
        ) : step === 7 ? (
          <Rasgos
            key={7}
            character={doc}
            onBack={back}
            onSave={(features) => save({ step: 7, features })}
          />
        ) : (
          <DadosGolpe key={8} character={doc} onBack={back} onSave={finish} />
        )}
      </div>
    </main>
  );
}
