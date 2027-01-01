/** Frases de los descansos (ESPECIFICACION §6.13). `en: typeof es`: si falta una, no compila. */
import { useTerms, type TermsLang } from '../terms';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const es = {
  titleShort: 'Descanso corto',
  titleLong: 'Descanso largo',
  tokenOf: (name: string) => `Token de ${name}`,
  // Vida
  hpSpoken: (hp: number, projected: number, max: number) =>
    `PV actuales: ${hp}. Al terminar: ${projected}. Máximo: ${max}.`,
  // Dados de golpe
  diceLeft: (left: number, total: number) =>
    `Dados de golpe: ${left === 1 ? 'queda' : 'quedan'} ${left} de ${total}`,
  noDice: 'No tienes dados de golpe.',
  noDiceLeft: 'No te quedan dados de golpe.',
  noneOfDie: (die: string) => `No te quedan dados ${die}.`,
  maxReached: 'Ya llegas a tus PV máximos: no puedes gastar más dados.',
  spend: (die: string, mod: string) => `Gastar 1${die}${mod}`,
  myDie: 'Mi dado físico',
  myDieFor: (die: string) => `Mi dado físico (${die})`,
  dieResult: (die: string, faces: number) => `Resultado del ${die} (1 a ${faces})`,
  use: 'Usar',
  badRoll: (faces: number) => `Escribe un número entero entre 1 y ${faces}.`,
  spentTitle: 'Dados gastados',
  minimum: '(mínimo 1)',
  changeToSpend: 'Toca «Cambiar» para seguir gastando.',
  // Brujo
  pactTitle: 'Espacios de conjuro',
  pactPure: 'Al terminar recuperas todos tus espacios de conjuro.',
  pactMulti: 'Elige cuántos espacios de pacto recuperas de cada nivel.',
  pactNone: 'No tienes espacios gastados.',
  pactLevel: (level: number, chosen: number, used: number) =>
    `Nivel ${level}: recuperas ${chosen} de ${plural(used, 'gastado', 'gastados')}`,
  pactLess: (level: number) => `Recuperar uno menos de nivel ${level}`,
  pactMore: (level: number) => `Recuperar uno más de nivel ${level}`,
  // Descanso largo: lo que va a recuperar
  willRecover: 'Al terminar',
  nothingToRecover: 'No hay nada que recuperar: ya estás al máximo.',
  previewHp: (from: number, to: number) => `PV: de ${from} a ${to}`,
  previewTemp: (n: number) => `Pierdes ${n} PV temporales`,
  previewDice: (die: string, n: number) =>
    `Recuperas ${plural(n, 'dado de golpe', 'dados de golpe')} ${die}`,
  previewSlots: (level: number, n: number) =>
    `Recuperas ${plural(n, 'espacio', 'espacios')} de conjuro de nivel ${level}`,
  previewExhaustion: (from: number, to: number) => `Cansancio: de ${from} a ${to}`,
  previewUses: (name: string, n: number) => `Recuperas ${plural(n, 'uso', 'usos')} de ${name}`,
  // Pie
  ready: 'Listo',
  waiting: 'Listo. Esperando al Master…',
  change: 'Cambiar',
  others: 'Los demás',
  otherReady: 'Listo',
  otherResting: 'Descansando…',
  // Resultado
  resultTitle: 'Descanso terminado',
  continue: 'Seguir',
  nobody: 'Nadie recuperó nada.',
  nothing: 'No recuperaste nada.',
  nothingAtMax: 'No recuperaste nada: ya estabas al máximo.',
  nothingOther: 'No recuperó nada.',
  nothingAtMaxOther: 'No recuperó nada: ya estaba al máximo.',
  skipped: 'No descansaste: estabas a 0 PV cuando terminó el descanso.',
  skippedOther: 'No descansó: estaba a 0 PV cuando terminó el descanso.',
  gotHp: (from: number, to: number) => `Recuperaste ${to - from} PV: de ${from} a ${to}.`,
  gotHpOther: (from: number, to: number) => `Recuperó ${to - from} PV: de ${from} a ${to}.`,
  lostTemp: (n: number) => `Perdiste ${n} PV temporales.`,
  lostTempOther: (n: number) => `Perdió ${n} PV temporales.`,
  spentDice: (die: string, n: number) =>
    `Gastaste ${plural(n, 'dado de golpe', 'dados de golpe')} ${die}.`,
  spentDiceOther: (die: string, n: number) =>
    `Gastó ${plural(n, 'dado de golpe', 'dados de golpe')} ${die}.`,
  gotDice: (die: string, n: number) =>
    `Recuperaste ${plural(n, 'dado de golpe', 'dados de golpe')} ${die}.`,
  gotDiceOther: (die: string, n: number) =>
    `Recuperó ${plural(n, 'dado de golpe', 'dados de golpe')} ${die}.`,
  gotSlots: (level: number, n: number) =>
    `Recuperaste ${plural(n, 'espacio', 'espacios')} de conjuro de nivel ${level}.`,
  gotSlotsOther: (level: number, n: number) =>
    `Recuperó ${plural(n, 'espacio', 'espacios')} de conjuro de nivel ${level}.`,
  gotUses: (name: string, n: number) => `Recuperaste ${plural(n, 'uso', 'usos')} de ${name}.`,
  gotUsesOther: (name: string, n: number) => `Recuperó ${plural(n, 'uso', 'usos')} de ${name}.`,
  exhaustion: (from: number, to: number) => `Tu Cansancio bajó de ${from} a ${to}.`,
  exhaustionOther: (from: number, to: number) => `Su Cansancio bajó de ${from} a ${to}.`,
};

const en: typeof es = {
  titleShort: 'Short Rest',
  titleLong: 'Long Rest',
  tokenOf: (name) => `Token of ${name}`,
  hpSpoken: (hp, projected, max) =>
    `Current HP: ${hp}. After the rest: ${projected}. Maximum: ${max}.`,
  diceLeft: (left, total) => `Hit Dice: ${left} of ${total} left`,
  noDice: 'You have no Hit Dice.',
  noDiceLeft: 'You have no Hit Dice left.',
  noneOfDie: (die) => `You have no ${die} dice left.`,
  maxReached: 'You already reach your maximum HP: you cannot spend more dice.',
  spend: (die, mod) => `Spend 1${die}${mod}`,
  myDie: 'My physical die',
  myDieFor: (die) => `My physical die (${die})`,
  dieResult: (die, faces) => `Result of the ${die} (1 to ${faces})`,
  use: 'Use',
  badRoll: (faces) => `Enter a whole number from 1 to ${faces}.`,
  spentTitle: 'Dice spent',
  minimum: '(minimum 1)',
  changeToSpend: 'Tap “Change” to keep spending.',
  pactTitle: 'Spell Slots',
  pactPure: 'When the rest ends you regain all your Spell Slots.',
  pactMulti: 'Choose how many Pact Magic slots you regain at each level.',
  pactNone: 'You have no spent slots.',
  pactLevel: (level, chosen, used) => `Level ${level}: you regain ${chosen} of ${used} spent`,
  pactLess: (level) => `Regain one fewer at level ${level}`,
  pactMore: (level) => `Regain one more at level ${level}`,
  willRecover: 'When the rest ends',
  nothingToRecover: 'There is nothing to regain: you are already at full.',
  previewHp: (from, to) => `HP: from ${from} to ${to}`,
  previewTemp: (n) => `You lose ${n} Temp HP`,
  previewDice: (die, n) => `You regain ${plural(n, 'Hit Die', 'Hit Dice')} (${die})`,
  previewSlots: (level, n) =>
    `You regain ${plural(n, 'spell slot', 'spell slots')} of level ${level}`,
  previewExhaustion: (from, to) => `Exhaustion: from ${from} to ${to}`,
  previewUses: (name, n) => `You regain ${plural(n, 'use', 'uses')} of ${name}`,
  ready: 'Ready',
  waiting: 'Ready. Waiting for the Master…',
  change: 'Change',
  others: 'Everyone else',
  otherReady: 'Ready',
  otherResting: 'Resting…',
  resultTitle: 'Rest finished',
  continue: 'Continue',
  nobody: 'Nobody regained anything.',
  nothing: 'You regained nothing.',
  nothingAtMax: 'You regained nothing: you were already at full.',
  nothingOther: 'Regained nothing.',
  nothingAtMaxOther: 'Regained nothing: already at full.',
  skipped: 'You did not rest: you were at 0 HP when the rest ended.',
  skippedOther: 'Did not rest: was at 0 HP when the rest ended.',
  gotHp: (from, to) => `You regained ${to - from} HP: from ${from} to ${to}.`,
  gotHpOther: (from, to) => `Regained ${to - from} HP: from ${from} to ${to}.`,
  lostTemp: (n) => `You lost ${n} Temp HP.`,
  lostTempOther: (n) => `Lost ${n} Temp HP.`,
  spentDice: (die, n) => `You spent ${plural(n, 'Hit Die', 'Hit Dice')} (${die}).`,
  spentDiceOther: (die, n) => `Spent ${plural(n, 'Hit Die', 'Hit Dice')} (${die}).`,
  gotDice: (die, n) => `You regained ${plural(n, 'Hit Die', 'Hit Dice')} (${die}).`,
  gotDiceOther: (die, n) => `Regained ${plural(n, 'Hit Die', 'Hit Dice')} (${die}).`,
  gotSlots: (level, n) =>
    `You regained ${plural(n, 'spell slot', 'spell slots')} of level ${level}.`,
  gotSlotsOther: (level, n) =>
    `Regained ${plural(n, 'spell slot', 'spell slots')} of level ${level}.`,
  gotUses: (name, n) => `You regained ${plural(n, 'use', 'uses')} of ${name}.`,
  gotUsesOther: (name, n) => `Regained ${plural(n, 'use', 'uses')} of ${name}.`,
  exhaustion: (from, to) => `Your Exhaustion went down from ${from} to ${to}.`,
  exhaustionOther: (from, to) => `Exhaustion went down from ${from} to ${to}.`,
};

export type RestPhrases = typeof es;
export const REST_PHRASES: Record<TermsLang, RestPhrases> = { es, en };

/** Frases según el ajuste de este dispositivo. */
export const useRestPhrases = (): RestPhrases => REST_PHRASES[useTerms().lang];
