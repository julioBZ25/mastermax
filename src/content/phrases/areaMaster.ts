/** Frases de las acciones de área en la pantalla del Master (§6.12, §9.3). */
import { useTerms, type TermsLang } from '../terms';

const es = {
  title: 'Acciones de área',
  use: (name: string) => `Usar ${name}`,
  open: 'Ya hay un efecto de área abierto. Aplícalo o cancélalo antes de usar otro.',
  view: 'Ver el efecto abierto',
  fallbackName: 'Efecto de área',
};

const en: typeof es = {
  title: 'Area actions',
  use: (name) => `Use ${name}`,
  open: 'An area effect is already open. Apply or cancel it before using another.',
  view: 'View the open effect',
  fallbackName: 'Area effect',
};

const PHRASES: Record<TermsLang, typeof es> = { es, en };

export const useAreaMasterPhrases = () => PHRASES[useTerms().lang];
