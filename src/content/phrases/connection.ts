/** Cinta de conexión (§9.3): quien la monta elige el idioma según la pantalla. */
import type { TermsLang } from '../terms';

const es = {
  pending: 'Sin conexión, tus cambios se enviarán al reconectar',
  offline: 'Sin conexión, reintentando…',
  retry: 'Reintentar',
  restored: 'Conectado',
};

export type ConnectionPhrases = typeof es;
export const CONNECTION_PHRASES: Record<TermsLang, ConnectionPhrases> = {
  es,
  en: {
    pending: 'Offline, your changes will be sent when you reconnect',
    offline: 'Offline, retrying…',
    retry: 'Retry',
    restored: 'Connected',
  },
};
