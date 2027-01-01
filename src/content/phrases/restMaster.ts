/** Frases de la pantalla del descanso del Master (§6.13, §9.3). */
import { useTerms, type TermsLang } from '../terms';

const es = {
  title: { short: 'Descanso corto', long: 'Descanso largo' },
  code: 'Código de la sesión',
  codeLabel: (spelled: string) => `Código ${spelled}`,
  party: 'Quién descansa',
  ready: 'Listo',
  resting: 'Descansando…',
  hpUnit: 'PV',
  hpNow: (hp: number, max: number) => `PV ahora: ${hp} de ${max}`,
  hpProjected: (hp: number, next: number, max: number) =>
    `PV ahora: ${hp}. Al terminar: ${next} de ${max}`,
  noDice: 'Sin dados gastados',
  minimum: '(mínimo 1)',
  slots: (list: string) => `Recupera espacios: ${list}`,
  slot: (level: number, n: number) => `nivel ${level} × ${n}`,
  finish: 'Terminar descanso',
  finishing: 'Terminando…',
  finishTitle: '¿Terminar el descanso?',
  finishText: (names: string) => `Todavía no están listos: ${names}. Cuenta lo que ya hayan hecho.`,
  keepWaiting: 'Seguir esperando',
  interrupt: 'Interrumpir',
  interrupting: 'Interrumpiendo…',
  interruptTitle: '¿Interrumpir el descanso?',
  interruptText: 'Nadie recupera ni gasta nada.',
  keepResting: 'Seguir descansando',
  list: (names: string[]) =>
    names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`,
};

const en: typeof es = {
  title: { short: 'Short Rest', long: 'Long Rest' },
  code: 'Session code',
  codeLabel: (spelled) => `Code ${spelled}`,
  party: 'Who is resting',
  ready: 'Ready',
  resting: 'Resting…',
  hpUnit: 'HP',
  hpNow: (hp, max) => `HP now: ${hp} of ${max}`,
  hpProjected: (hp, next, max) => `HP now: ${hp}. When it ends: ${next} of ${max}`,
  noDice: 'No dice spent',
  minimum: '(minimum 1)',
  slots: (list) => `Regains slots: ${list}`,
  slot: (level, n) => `level ${level} × ${n}`,
  finish: 'Finish rest',
  finishing: 'Finishing…',
  finishTitle: 'Finish the rest?',
  finishText: (names) => `Not ready yet: ${names}. Whatever they have done so far counts.`,
  keepWaiting: 'Keep waiting',
  interrupt: 'Interrupt',
  interrupting: 'Interrupting…',
  interruptTitle: 'Interrupt the rest?',
  interruptText: 'Nobody regains or spends anything.',
  keepResting: 'Keep resting',
  list: (names) =>
    names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`,
};

const PHRASES: Record<TermsLang, typeof es> = { es, en };

export const useRestMasterPhrases = () => PHRASES[useTerms().lang];
