import { useMutation } from 'convex/react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { CAMPAIGN_NAME_MAX } from '../../../convex/lib/campaignName';
import { uploadBlob } from '../../tokens/image';
import ui from '../../ui/ui.module.css';
import { errorMessage } from '../personajes/shared';
import { CampaignImageField, type PickedImage } from './CampaignImageField';

/** /campanas/nueva: nombre (1–60) e imagen opcional. */
export function NuevaCampana() {
  const navigate = useNavigate();
  const create = useMutation(api.campaigns.create);
  const generateUploadUrl = useMutation(api.campaigns.generateUploadUrl);
  const [name, setName] = useState('');
  const [image, setImage] = useState<PickedImage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > CAMPAIGN_NAME_MAX) {
      setError(`El nombre de la campaña debe tener entre 1 y ${CAMPAIGN_NAME_MAX} caracteres.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      let storageId: Id<'_storage'> | undefined;
      if (image) {
        const url = await generateUploadUrl({});
        storageId = (await uploadBlob(url, image.blob)) as Id<'_storage'>;
      }
      const id = await create({ name: trimmed, image: storageId });
      navigate(`/campanas/${id}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <main className={ui.shell}>
      <div className={ui.column}>
        <Link to="/" className={ui.back}>
          ← Inicio
        </Link>
        <h1 className={ui.title}>Nueva campaña</h1>
        <form className={`${ui.frame} ${ui.stack}`} onSubmit={onSubmit} noValidate>
          <label className={ui.field}>
            Nombre de la campaña
            <input
              className={ui.input}
              value={name}
              maxLength={CAMPAIGN_NAME_MAX}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              disabled={busy}
            />
          </label>
          <CampaignImageField value={image} onChange={setImage} disabled={busy} />
          {error ? (
            <p role="alert" className={ui.error}>
              {error}
            </p>
          ) : null}
          <button type="submit" className={`${ui.btn} ${ui.primary} ${ui.block}`} disabled={busy}>
            {busy ? 'Creando…' : 'Crear campaña'}
          </button>
        </form>
      </div>
    </main>
  );
}
