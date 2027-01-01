/** Frases de los contadores de rasgos (§6.14, §9.3). `en: typeof es`: si falta una, no compila. */
import type { Recharge } from '../../../convex/rules/counters';
import { useTerms, type TermsLang } from '../terms';

const es = {
  title: 'Usos de rasgos',
  left: (n: number, total: number) => `${n} de ${total}`,
  none: 'Sin usos',
  recharge: {
    shortOne: '1 en el corto, todos en el largo',
    short: 'Todos en el corto o el largo',
    long: 'Todos en el largo',
    manual: 'A mano',
  } as Record<Recharge, string>,
  use: 'Usar',
  giveBack: 'Devolver',
  useNamed: (name: string) => `Usar ${name}`,
  giveBackNamed: (name: string) => `Devolver ${name}`,
  amountToUse: (name: string) => `Cuántos usos de ${name} gastas`,
  amountToGiveBack: (name: string) => `Cuántos usos de ${name} devuelves`,
  badAmount: (max: number) => `Escribe un número entero entre 1 y ${max}.`,
  cancel: 'Cancelar',
  inCombat: 'Estás en un combate: gasta y devuelve los usos desde el combate.',
  emptySheet: 'Sin contadores de usos.',
  goToEditor: 'Añadirlos en el editor',
  // Al subir de nivel
  levelTotal: (name: string, total: number) =>
    `${name}: por tu nivel serían ${total} ${total === 1 ? 'uso' : 'usos'}.`,
  levelRecharge: (name: string, recharge: string) =>
    `${name}: por tu nivel la recarga sería «${recharge}».`,
  update: 'Actualizar',
  updateNamed: (name: string) => `Actualizar ${name}`,
  // Editor
  editorTitle: 'Contadores',
  editorEmpty: 'Todavía no tienes contadores.',
  uses: (n: number) => `${n} ${n === 1 ? 'uso' : 'usos'}`,
  edit: 'Editar',
  editNamed: (name: string) => `Editar ${name}`,
  remove: 'Quitar',
  removeNamed: (name: string) => `Quitar ${name}`,
  suggested: 'Sugeridos para tu personaje',
  add: 'Añadir',
  addNamed: (name: string) => `Añadir ${name}`,
  addAll: 'Añadir todos',
  addOther: 'Añadir otro',
  nameField: 'Nombre del contador',
  totalField: 'Usos totales',
  rechargeField: 'Recarga',
  save: 'Guardar contador',
  create: 'Añadir contador',
  needName: (max: number) => `Escribe un nombre de hasta ${max} letras.`,
  full: (max: number) => `Como máximo ${max} contadores.`,
  // Descansos
  alsoRegain: 'También recuperas',
};

const en: typeof es = {
  title: 'Feature uses',
  left: (n, total) => `${n} of ${total}`,
  none: 'No uses left',
  recharge: {
    shortOne: '1 on a Short Rest, all on a Long Rest',
    short: 'All on a Short or Long Rest',
    long: 'All on a Long Rest',
    manual: 'By hand',
  },
  use: 'Use',
  giveBack: 'Restore',
  useNamed: (name) => `Use ${name}`,
  giveBackNamed: (name) => `Restore ${name}`,
  amountToUse: (name) => `How many uses of ${name} to spend`,
  amountToGiveBack: (name) => `How many uses of ${name} to restore`,
  badAmount: (max) => `Enter a whole number from 1 to ${max}.`,
  cancel: 'Cancel',
  inCombat: 'You are in combat: spend and restore uses from the combat screen.',
  emptySheet: 'No use counters.',
  goToEditor: 'Add them in the editor',
  levelTotal: (name, total) =>
    `${name}: at your level it would be ${total} ${total === 1 ? 'use' : 'uses'}.`,
  levelRecharge: (name, recharge) => `${name}: at your level it would recharge: “${recharge}”.`,
  update: 'Update',
  updateNamed: (name) => `Update ${name}`,
  editorTitle: 'Counters',
  editorEmpty: 'You have no counters yet.',
  uses: (n) => `${n} ${n === 1 ? 'use' : 'uses'}`,
  edit: 'Edit',
  editNamed: (name) => `Edit ${name}`,
  remove: 'Remove',
  removeNamed: (name) => `Remove ${name}`,
  suggested: 'Suggested for your character',
  add: 'Add',
  addNamed: (name) => `Add ${name}`,
  addAll: 'Add all',
  addOther: 'Add another',
  nameField: 'Counter name',
  totalField: 'Total uses',
  rechargeField: 'Recharge',
  save: 'Save counter',
  create: 'Add counter',
  needName: (max) => `Enter a name of up to ${max} characters.`,
  full: (max) => `At most ${max} counters.`,
  alsoRegain: 'You also regain',
};

export type CounterPhrases = typeof es;
export const COUNTER_PHRASES: Record<TermsLang, CounterPhrases> = { es, en };

export const useCounterPhrases = (): CounterPhrases => COUNTER_PHRASES[useTerms().lang];
