/**
 * Frases de catálogo, bestiario, encuentros, campañas y ajustes que cambian con
 * "Términos del juego" (ESPECIFICACION §9.3): ninguna frase mezcla idiomas. El
 * español es el de siempre. Los pares de valores (tipo, tamaño, tiempos…) son solo
 * presentación: lo que se guarda sigue en español y lo escrito a mano va tal cual.
 */
import type { TermsLang } from '../../store/settings';
import { useTerms } from '../terms';

/* Valores guardados en español y su término oficial en inglés. */

export const MONSTER_TYPE_EN: Record<string, string> = {
  Aberración: 'Aberration',
  Autómata: 'Construct',
  Bestia: 'Beast',
  Celestial: 'Celestial',
  Cieno: 'Ooze',
  Dragón: 'Dragon',
  Elemental: 'Elemental',
  Feérico: 'Fey',
  Gigante: 'Giant',
  Humanoide: 'Humanoid',
  Infernal: 'Fiend',
  Monstruosidad: 'Monstrosity',
  'Muerto viviente': 'Undead',
  Planta: 'Plant',
  // No es un tipo aparte en las reglas, pero el SRD importado lo usa así.
  Enjambre: 'Swarm',
};

export const MONSTER_SIZE_EN: Record<string, string> = {
  Diminuto: 'Tiny',
  Pequeño: 'Small',
  Mediano: 'Medium',
  Grande: 'Large',
  Enorme: 'Huge',
  Gargantuesco: 'Gargantuan',
  'Mediano o Pequeño': 'Medium or Small',
};

const EXACT_EN: Record<string, string> = {
  Acción: 'Action',
  'Acción adicional': 'Bonus Action',
  Reacción: 'Reaction',
  'Acción (sobrecrecimiento) u 8 horas (fertilización)':
    'Action (Overgrowth) or 8 hours (Enrichment)',
  Instantáneo: 'Instantaneous',
  'Hasta que sea disipado': 'Until dispelled',
  'Hasta que sea disipado o se active': 'Until dispelled or triggered',
  Especial: 'Special',
  Toque: 'Touch',
  Lanzador: 'Self',
  Vista: 'Sight',
  Ilimitado: 'Unlimited',
};

const UNITS_EN: Record<string, string> = {
  asalto: 'round',
  minuto: 'minute',
  hora: 'hour',
  día: 'day',
};

/** Tipo o tamaño oficial escrito en inglés -> el valor que se guarda; lo demás, tal cual. */
function toSpanish(table: Record<string, string>) {
  const map = new Map(Object.entries(table).map(([es, en]) => [en.toLowerCase(), es]));
  return (value: string): string => map.get(value.trim().toLowerCase()) ?? value;
}
export const storedMonsterType = toSpanish(MONSTER_TYPE_EN);
export const storedMonsterSize = toSpanish(MONSTER_SIZE_EN);

/** Valor suelto de tiempo, alcance o duración. Lo que no reconoce se queda como está. */
function officialValue(value: string): string {
  const exact = EXACT_EN[value];
  if (exact !== undefined) return exact;
  const m = /^(Concentración, hasta |Hasta )?(\d+) (asalto|minuto|hora|día)(s?)$/.exec(value);
  if (!m) return value;
  const [, lead, n, unit, plural] = m;
  const prefix = lead === undefined ? '' : lead === 'Hasta ' ? 'Up to ' : 'Concentration, up to ';
  return `${prefix}${n} ${UNITS_EN[unit!]}${plural}`;
}

const storedExact = toSpanish(EXACT_EN);

/** Inverso de `spellValueLabel`: un valor oficial en inglés vuelve al que se guarda. */
export function storedSpellValue(value: string): string {
  const m = /^(Concentration, up to |Up to )?(\d+) (round|minute|hour|day)(s?)$/i.exec(
    value.trim(),
  );
  if (!m) return storedExact(value);
  const [, lead, n, unit, plural] = m;
  const prefix = !lead ? '' : /^up/i.test(lead) ? 'Hasta ' : 'Concentración, hasta ';
  const es = Object.entries(UNITS_EN).find(([, en]) => en === unit!.toLowerCase())![0];
  return `${prefix}${n} ${es}${plural!.toLowerCase()}`;
}

export const monsterTypeLabel = (value: string, lang: TermsLang): string =>
  lang === 'en' ? (MONSTER_TYPE_EN[value] ?? value) : value;

export const monsterSizeLabel = (value: string, lang: TermsLang): string =>
  lang === 'en' ? (MONSTER_SIZE_EN[value] ?? value) : value;

/** Tiempo, alcance o duración de un conjuro. */
export const spellValueLabel = (value: string, lang: TermsLang): string =>
  lang === 'en' ? officialValue(value) : value;

/** Como `spellValueLabel`, pero de una reacción larga del SRD deja solo "Reaction". */
export const castingTimeLabel = (value: string, lang: TermsLang): string => {
  if (lang === 'es') return value;
  const head = /^(Acción adicional|Reacción), que (?:llevas a cabo|realizas) /.exec(value)?.[1];
  return officialValue(head ?? value);
};

type CrRange = { min?: string; max?: string };

export type CatalogPhrases = {
  lang: TermsLang;
  deleting: string;
  home: string;
  catalog: string;
  bestiary: string;
  view: string;
  edit: string;
  duplicate: string;
  delete: string;
  cancel: string;
  add: string;
  addCopy: string;
  remove: string;
  showMore: string;
  saveChanges: string;
  saveName: string;
  changeToken: string;
  close: string;
  closeSrd: string;
  hidden: string;
  visible: string;
  loading: string;
  viewAria: (name: string) => string;
  editAria: (name: string) => string;
  duplicateAria: (name: string) => string;
  deleteAria: (name: string) => string;
  addAria: (name: string) => string;
  addCopyAria: (name: string) => string;
  removeAria: (name: string) => string;
  hiddenAria: (name: string) => string;
  bestiaryFull: string;
  backToBestiary: string;
  backToCampaign: string;
  encounterNotFound: string;
  encounterDetails: string;
  tabSpells: string;
  tabMonsters: string;
  tabConditions: string;
  searchSpell: string;
  searchMonster: string;
  searchCondition: string;
  searchPlaceholder: string;
  newSpell: string;
  editSpell: string;
  saveSpell: string;
  deleteSpell: string;
  deleteSpellText: (name: string) => string;
  deleteSpellError: string;
  saveSpellError: string;
  spellNotFound: string;
  monsterNotFound: string;
  conditionNotFound: string;
  ownSpellForm: string;
  name: string;
  englishName: string;
  optional: string;
  description: string;
  introduction: string;
  saving: string;
  errName: string;
  own: string;
  basedOnSrd: string;
  srdText: string;
  tokenOf: (name: string) => string;
  noResults: string;
  showing: (shown: number, total: number, kind: 'spells' | 'monsters') => string;
  conditionCount: (n: number) => string;
  bestiaryIntro: (count: { total: number; max: number } | null) => string;
  newMonster: string;
  editMonster: string;
  createMonster: string;
  viewMonster: string;
  deleteMonster: string;
  deleteTitle: (name: string) => string;
  deleteMonsterText: string;
  myMonsters: string;
  search: string;
  monsterNamePlaceholder: string;
  noMonstersYet: string;
  noMonsterMatchesSearch: string;
  noMonsterMatches: string;
  srdLicense: string;
  copyCreated: string;
  addFromSrd: string;
  searchSrd: string;
  srdPlaceholder: string;
  monsterCount: (total: number, shown: number) => string;
  addedToBestiary: (name: string) => string;
  yourBestiary: string;
  alreadyInBestiary: string;
  notInBestiary: string;
  basedOnNote: string;
  identity: string;
  combatSection: string;
  monsterToken: string;
  defaultTokenNote: string;
  onePerLine: string;
  combatState: string;
  statusPrepared: string;
  statusActive: string;
  statusFinished: string;
  combatantCount: (n: number) => string;
  combatantSummary: (n: number, max: number, hidden: number) => string;
  goToCombat: string;
  roomWarning: (max: number) => string;
  encounterMonsters: string;
  addWithSearch: string;
  encounterName: string;
  nameSaved: string;
  groupMonsters: string;
  startCombat: string;
  starting: string;
  needSession: string;
  openSessionLink: string;
  needMonster: string;
  deleteEncounter: string;
  deleteEncounterText: string;
  nameOf: (name: string) => string;
  addMonsters: string;
  pickerPlaceholder: string;
  quantity: string;
  addAsHidden: string;
  encounterFull: string;
  roomFor: (n: number) => string;
  addedMonsters: (qty: number, name: string, imported: boolean) => string;
  typeToSearchSrd: (total: number) => string;
  // Filtros y listas.
  filterAll: string;
  filterAllFeminine: string;
  filterAny: string;
  allTypes: string;
  typeLabel: string;
  classLabel: string;
  /** Tipo y tamaño en el orden de cada idioma ("Humanoide Pequeño" / "Small Humanoid"). */
  typeSize: (type: string, size: string | null) => string;
  /** Líneas bajo el nombre de un estado; el otro nombre nunca comparte frase con un término. */
  conditionMeta: (other: string | null, hasLevels: boolean) => string[];
  crFrom: string;
  crTo: string;
  allCr: string;
  crRange: (r: CrRange) => string;
  hasLevels: string;
  // Fichas.
  classesLabel: string;
  higherLevels: string;
  damageImmunities: string;
  conditionImmunities: string;
  saveShort: (bonus: string) => string;
  xp: (xp: string, lair: string | null) => string;
  // Formulario de conjuro.
  resolutionLabel: string;
  resolutionOption: (value: 'attack' | 'save' | 'auto' | 'none') => string;
  saveOfLabel: string;
  damageDice: string;
  typeDamage: string;
  noType: string;
  otherType: string;
  higherLevelsField: string;
  errLevel: string;
  errRequired: (field: 'time' | 'range' | 'components' | 'duration') => string;
  errDiceFormat: string;
  errDamageWithoutDice: string;
  // Editor de monstruos.
  size: string;
  noSize: string;
  alignment: string;
  typePlaceholder: string;
  alignmentPlaceholder: string;
  speedPlaceholder: string;
  skillsPlaceholder: string;
  sensesPlaceholder: string;
  languagesPlaceholder: string;
  componentsPlaceholder: string;
  rangePlaceholder: string;
  hpFormulaLabel: string;
  diceRange: (min: number, max: number) => string;
  useAverage: string;
  xpField: string;
  abilitiesAndSaves: string;
  defenses: string;
  saveHelp: string;
  saveColumn: (ability: string) => string;
  saveAria: (ability: string) => string;
  addFeature: (kind: FeatureKindKey) => string;
  noFeatures: (kind: FeatureKindKey, title: string) => string;
  acField: string;
  hpFieldError: string;
  saveFieldError: string;
  xpFieldError: string;
  bonusFieldError: (feature: string) => string;
  // Encuentros.
  rollHp: string;
  rollHpAll: string;
  rollHpAria: (name: string) => string;
  rollHpAllAria: (name: string) => string;
  hpRolled: string;
  hpAria: (name: string) => string;
  revealAc: string;
  acRevealed: string;
  acRevealedAria: (name: string) => string;
  savedNameLabel: string;
  fightInitiative: string;
  fightRound: (round: number) => string;
  fightEnded: (round: number) => string;
  startHint: string;
  // Campañas e inicio.
  level: (level: number) => string;
  ownedBy: (name: string) => string;
  showMonsterAc: string;
  showMonsterAcHelp: string;
};

export type FeatureKindKey =
  'traits' | 'actions' | 'bonusActions' | 'reactions' | 'legendaryActions';

const ADD_ES: Record<FeatureKindKey, string> = {
  traits: 'Añadir rasgo',
  actions: 'Añadir acción',
  bonusActions: 'Añadir acción adicional',
  reactions: 'Añadir reacción',
  legendaryActions: 'Añadir acción legendaria',
};

const ADD_EN: Record<FeatureKindKey, string> = {
  traits: 'Add Trait',
  actions: 'Add Action',
  bonusActions: 'Add Bonus Action',
  reactions: 'Add Reaction',
  legendaryActions: 'Add Legendary Action',
};

const es: CatalogPhrases = {
  lang: 'es',
  deleting: 'Borrando…',
  home: 'Inicio',
  catalog: 'Catálogo',
  bestiary: 'Bestiario',
  view: 'Ver',
  edit: 'Editar',
  duplicate: 'Duplicar',
  delete: 'Borrar',
  cancel: 'Cancelar',
  add: 'Añadir',
  addCopy: 'Añadir otra copia',
  remove: 'Quitar',
  showMore: 'Mostrar más',
  saveChanges: 'Guardar cambios',
  saveName: 'Guardar nombre',
  changeToken: 'Cambiar token',
  close: 'Cerrar',
  closeSrd: 'Cerrar el SRD',
  hidden: 'Oculto',
  visible: 'Visible',
  loading: 'Cargando…',
  viewAria: (name) => `Ver ${name}`,
  editAria: (name) => `Editar ${name}`,
  duplicateAria: (name) => `Duplicar ${name}`,
  deleteAria: (name) => `Borrar ${name}`,
  addAria: (name) => `Añadir ${name}`,
  addCopyAria: (name) => `Añadir otra copia de ${name}`,
  removeAria: (name) => `Quitar ${name}`,
  hiddenAria: (name) => `Oculto: ${name}`,
  bestiaryFull: 'Tu bestiario está lleno: borra alguno para añadir más.',
  backToBestiary: 'Volver al bestiario',
  backToCampaign: 'Volver a la campaña',
  encounterNotFound: 'No encontramos este encuentro.',
  encounterDetails: 'Datos del encuentro',
  tabSpells: 'Conjuros',
  tabMonsters: 'Monstruos',
  tabConditions: 'Estados',
  searchSpell: 'Buscar conjuro',
  searchMonster: 'Buscar monstruo',
  searchCondition: 'Buscar estado',
  searchPlaceholder: 'Nombre en español o en inglés',
  newSpell: 'Nuevo conjuro',
  editSpell: 'Editar conjuro',
  saveSpell: 'Guardar conjuro',
  deleteSpell: 'Borrar conjuro',
  deleteSpellText: (name) =>
    `¿Borrar “${name}”? Los personajes que lo tengan lo perderán. No se puede deshacer.`,
  deleteSpellError: 'No pudimos borrar el conjuro.',
  saveSpellError: 'No pudimos guardar el conjuro. Inténtalo de nuevo.',
  spellNotFound: 'No encontramos este conjuro.',
  monsterNotFound: 'No encontramos este monstruo.',
  conditionNotFound: 'No encontramos este estado.',
  ownSpellForm: 'Conjuro propio',
  name: 'Nombre',
  englishName: 'Nombre en inglés',
  optional: 'Opcional',
  description: 'Descripción',
  introduction: 'Introducción',
  saving: 'Guardando…',
  errName: 'El nombre es obligatorio.',
  own: 'Propio',
  basedOnSrd: 'Basado en SRD 5.2.1',
  srdText: 'Texto del SRD 5.2.1 (CC-BY-4.0).',
  tokenOf: (name) => `Token de ${name}`,
  noResults: 'Sin resultados',
  showing: (shown, total) => `Mostrando ${shown} de ${total}`,
  conditionCount: (n) => `${n} estados`,
  bestiaryIntro: (c) =>
    `Tus monstruos, propios o copiados del SRD. Sirven en todas tus campañas.${c ? ` Tienes ${c.total} de ${c.max}.` : ''}`,
  newMonster: 'Nuevo monstruo',
  editMonster: 'Editar monstruo',
  createMonster: 'Crear monstruo',
  viewMonster: 'Ver el monstruo',
  deleteMonster: 'Borrar monstruo',
  deleteTitle: (name) => `Borrar «${name}»`,
  deleteMonsterText:
    'Se quita de tu bestiario. Los encuentros que ya lo usan conservan sus monstruos tal como están. No se puede deshacer.',
  myMonsters: 'Mis monstruos',
  search: 'Buscar',
  monsterNamePlaceholder: 'Nombre del monstruo',
  noMonstersYet: 'Aún no tienes monstruos. Crea uno o añade uno del SRD.',
  noMonsterMatchesSearch: 'Ningún monstruo coincide con la búsqueda.',
  noMonsterMatches: 'Ningún monstruo coincide.',
  srdLicense:
    'Los monstruos del SRD 5.2.1 son contenido CC-BY-4.0; tu copia es tuya y puedes cambiarla.',
  copyCreated: 'Copia creada.',
  addFromSrd: 'Añadir del SRD',
  searchSrd: 'Buscar en el SRD',
  srdPlaceholder: 'Por ejemplo: goblin',
  monsterCount: (total, shown) =>
    `${total} monstruos${total > shown ? ` (mostrando ${shown})` : ''}`,
  addedToBestiary: (name) => `«${name}» se añadió a tu bestiario.`,
  yourBestiary: 'Tu bestiario',
  alreadyInBestiary: 'Ya está en tu bestiario',
  notInBestiary: 'No encontramos este monstruo en tu bestiario.',
  basedOnNote: 'Basado en SRD 5.2.1. Esta copia es tuya y puedes cambiarla.',
  identity: 'Identidad',
  combatSection: 'Combate',
  monsterToken: 'Token del monstruo',
  defaultTokenNote: 'Si no eliges uno, se usa el que corresponde al tipo.',
  onePerLine: 'Una por línea.',
  combatState: 'Estado del combate',
  statusPrepared: 'Preparado',
  statusActive: 'En combate',
  statusFinished: 'Terminado',
  combatantCount: (n) => `${n} combatientes`,
  combatantSummary: (n, max, hidden) =>
    `${n} de ${max} combatientes · ${hidden} ${hidden === 1 ? 'oculto' : 'ocultos'}`,
  goToCombat: 'Ir al combate',
  roomWarning: (max) =>
    `Deja sitio para hasta 6 personajes: el combate admite ${max} combatientes.`,
  encounterMonsters: 'Monstruos del encuentro',
  addWithSearch: 'Añade monstruos con el buscador de abajo.',
  encounterName: 'Nombre del encuentro',
  nameSaved: 'Nombre guardado.',
  groupMonsters: 'Agrupar monstruos en una tirada',
  startCombat: 'Iniciar combate',
  starting: 'Iniciando…',
  needSession: 'Para iniciar el combate hay que abrir una sesión.',
  openSessionLink: 'Abrir sesión en la campaña',
  needMonster: 'Añade al menos un monstruo.',
  deleteEncounter: 'Borrar encuentro',
  deleteEncounterText:
    'Se borra el encuentro con todos sus monstruos. Tu bestiario no cambia. No se puede deshacer.',
  nameOf: (name) => `Nombre de ${name}`,
  addMonsters: 'Añadir monstruos',
  pickerPlaceholder: 'En tu bestiario y en el SRD',
  quantity: 'Cantidad',
  addAsHidden: 'Añadir como ocultos',
  encounterFull: 'El encuentro está lleno (25 combatientes).',
  roomFor: (n) => `Caben ${n} más.`,
  addedMonsters: (qty, name, imported) =>
    `${qty} × ${name} añadido${qty === 1 ? '' : 's'}${imported ? ' (importado a tu bestiario)' : ''}.`,
  typeToSearchSrd: (total) => `Escribe para buscar también en el SRD (${total} monstruos)`,
  filterAll: 'Todos',
  filterAllFeminine: 'Todas',
  filterAny: 'Cualquiera',
  allTypes: 'Todos los tipos',
  typeLabel: 'Tipo',
  classLabel: 'Clase',
  typeSize: (type, size) => (size ? `${type} ${size}` : type),
  conditionMeta: (other, hasLevels) =>
    other === null ? [] : [hasLevels ? `${other} · con niveles` : other],
  crFrom: 'VD desde',
  crTo: 'VD hasta',
  allCr: 'Todos los VD',
  crRange: ({ min, max }) => (max === undefined ? `VD ${min} o más` : `VD ${min} a ${max}`),
  hasLevels: 'Con niveles',
  classesLabel: 'Clases',
  higherLevels: 'Con niveles superiores',
  damageImmunities: 'Inmunidades al daño',
  conditionImmunities: 'Inmunidades a estados',
  saveShort: (bonus) => `Salv. ${bonus}`,
  xp: (xp, lair) => `${xp} PX${lair === null ? '' : ` (${lair} en la guarida)`}`,
  resolutionLabel: 'Cómo se resuelve',
  resolutionOption: (value) =>
    ({
      attack: 'Tirada de ataque',
      save: 'Tirada de salvación',
      auto: 'Impacto automático',
      none: 'Ninguna',
    })[value],
  saveOfLabel: 'Salvación de',
  damageDice: 'Dados de daño',
  typeDamage: 'Escribe el tipo de daño',
  noType: 'Sin tipo',
  otherType: 'Otro…',
  higherLevelsField: 'Con niveles superiores (escalado)',
  errLevel: 'El nivel debe estar entre 0 (truco) y 9.',
  errRequired: (field) =>
    `${
      {
        time: 'El tiempo de lanzamiento',
        range: 'El alcance',
        components: 'Los componentes',
        duration: 'La duración',
      }[field]
    } es obligatorio.`,
  errDiceFormat: 'Los dados de daño deben tener el formato 2d6 o 1d10+3.',
  errDamageWithoutDice: 'Indica los dados de daño o quita el tipo de daño.',
  size: 'Tamaño',
  noSize: 'Sin tamaño',
  alignment: 'Alineamiento',
  typePlaceholder: 'Bestia, Dragón, Muerto viviente…',
  alignmentPlaceholder: 'caótico malvado',
  speedPlaceholder: '30 pies, volar 60 pies',
  skillsPlaceholder: 'Percepción +4, Sigilo +6',
  sensesPlaceholder: 'visión en la oscuridad 60 pies; Percepción pasiva 9',
  languagesPlaceholder: 'común, goblin',
  componentsPlaceholder: 'V, S, M (una pizca de sal)',
  rangePlaceholder: '60 pies',
  hpFormulaLabel: 'Fórmula de PV',
  diceRange: (min, max) => `De ${min} a ${max}.`,
  useAverage: 'Usar el promedio como PV',
  xpField: 'Puntos de experiencia (PX)',
  abilitiesAndSaves: 'Características y salvaciones',
  defenses: 'Defensas, sentidos e idiomas',
  saveHelp: 'Bonificador de salvación (déjalo vacío si no tiene competencia).',
  saveColumn: (ability) => `Salv. ${ability}`,
  saveAria: (ability) => `Salvación de ${ability}`,
  addFeature: (kind) => ADD_ES[kind],
  noFeatures: (_, title) => `Sin ${title.toLowerCase()}.`,
  acField: 'La CA',
  hpFieldError: 'Los PV',
  saveFieldError: 'La salvación',
  xpFieldError: 'Los PX',
  bonusFieldError: (feature) => `El bonificador de «${feature}»`,
  rollHp: 'Tirar PV',
  rollHpAll: 'Tirar PV (todos)',
  rollHpAria: (name) => `Tirar PV de ${name}`,
  rollHpAllAria: (name) => `Tirar PV de todos: ${name}`,
  hpRolled: 'PV tirados.',
  hpAria: (name) => `PV de ${name}`,
  revealAc: 'Revelar CA',
  acRevealed: 'CA revelada',
  acRevealedAria: (name) => `CA revelada: ${name}`,
  savedNameLabel: 'Nombre guardado (en español)',
  fightInitiative: 'El combate está en la fase de iniciativa.',
  fightRound: (round) => `El combate sigue en la ronda ${round}.`,
  fightEnded: (round) =>
    `El combate terminó${round > 0 ? ` en la ronda ${round}` : ''}. Los personajes conservan los PV con los que acabaron.`,
  startHint:
    'Entran los personajes conectados a la sesión. Tirarán su iniciativa desde el celular.',
  level: (level) => `Nivel ${level}`,
  ownedBy: (name) => `de ${name}`,
  showMonsterAc: 'Mostrar CA de monstruos',
  showMonsterAcHelp: 'Por defecto la CA de los monstruos está oculta para los jugadores.',
};

const en: CatalogPhrases = {
  lang: 'en',
  deleting: 'Deleting…',
  home: 'Home',
  catalog: 'Catalog',
  bestiary: 'Bestiary',
  view: 'View',
  edit: 'Edit',
  duplicate: 'Duplicate',
  delete: 'Delete',
  cancel: 'Cancel',
  add: 'Add',
  addCopy: 'Add another copy',
  remove: 'Remove',
  showMore: 'Show more',
  saveChanges: 'Save changes',
  saveName: 'Save name',
  changeToken: 'Change token',
  close: 'Close',
  closeSrd: 'Close SRD',
  hidden: 'Hidden',
  visible: 'Visible',
  loading: 'Loading…',
  viewAria: (name) => `View ${name}`,
  editAria: (name) => `Edit ${name}`,
  duplicateAria: (name) => `Duplicate ${name}`,
  deleteAria: (name) => `Delete ${name}`,
  addAria: (name) => `Add ${name}`,
  addCopyAria: (name) => `Add another copy of ${name}`,
  removeAria: (name) => `Remove ${name}`,
  hiddenAria: (name) => `Hidden: ${name}`,
  bestiaryFull: 'Your bestiary is full: delete one to add more.',
  backToBestiary: 'Back to bestiary',
  backToCampaign: 'Back to campaign',
  encounterNotFound: 'Encounter not found.',
  encounterDetails: 'Encounter details',
  tabSpells: 'Spells',
  tabMonsters: 'Monsters',
  tabConditions: 'Conditions',
  searchSpell: 'Search spell',
  searchMonster: 'Search monster',
  searchCondition: 'Search condition',
  searchPlaceholder: 'Name in Spanish or English',
  newSpell: 'New spell',
  editSpell: 'Edit spell',
  saveSpell: 'Save spell',
  deleteSpell: 'Delete spell',
  deleteSpellText: (name) =>
    `Delete “${name}”? Characters that have it will lose it. This cannot be undone.`,
  deleteSpellError: 'The spell could not be deleted.',
  saveSpellError: 'The spell could not be saved. Try again.',
  spellNotFound: 'Spell not found.',
  monsterNotFound: 'Monster not found.',
  conditionNotFound: 'Condition not found.',
  ownSpellForm: 'Own spell',
  name: 'Name',
  englishName: 'English name',
  optional: 'Optional',
  description: 'Description',
  introduction: 'Introduction',
  saving: 'Saving…',
  errName: 'Name is required.',
  own: 'Own',
  basedOnSrd: 'Based on SRD 5.2.1',
  srdText: 'SRD 5.2.1 text (CC-BY-4.0).',
  tokenOf: (name) => `Token: ${name}`,
  noResults: 'No results',
  showing: (shown, total, kind) => `Showing ${shown} of ${total} ${kind}`,
  conditionCount: (n) => `${n} ${n === 1 ? 'condition' : 'conditions'}`,
  bestiaryIntro: (c) =>
    `Your monsters, your own or copied from the SRD. They work in all your campaigns.${c ? ` You have ${c.total} of ${c.max}.` : ''}`,
  newMonster: 'New monster',
  editMonster: 'Edit monster',
  createMonster: 'Create monster',
  viewMonster: 'View monster',
  deleteMonster: 'Delete monster',
  deleteTitle: (name) => `Delete “${name}”`,
  deleteMonsterText:
    'It is removed from your bestiary. Encounters that already use it keep their monsters as they are. This cannot be undone.',
  myMonsters: 'My monsters',
  search: 'Search',
  monsterNamePlaceholder: 'Monster name',
  noMonstersYet: 'You have no monsters yet. Create one or add one from the SRD.',
  noMonsterMatchesSearch: 'No monster matches the search.',
  noMonsterMatches: 'No monster matches.',
  srdLicense: 'SRD 5.2.1 monsters are CC-BY-4.0 content; your copy is yours and you can change it.',
  copyCreated: 'Copy created.',
  addFromSrd: 'Add from SRD',
  searchSrd: 'Search the SRD',
  srdPlaceholder: 'For example: goblin',
  monsterCount: (total, shown) =>
    `${total} ${total === 1 ? 'monster' : 'monsters'}${total > shown ? ` (showing ${shown})` : ''}`,
  addedToBestiary: (name) => `“${name}” was added to your bestiary.`,
  yourBestiary: 'Your bestiary',
  alreadyInBestiary: 'Already in your bestiary',
  notInBestiary: 'This monster is not in your bestiary.',
  basedOnNote: 'Based on SRD 5.2.1. This copy is yours and you can change it.',
  identity: 'Identity',
  combatSection: 'Combat',
  monsterToken: 'Monster token',
  defaultTokenNote: 'If you do not pick one, the token for the type is used.',
  onePerLine: 'One per line.',
  combatState: 'Combat status',
  statusPrepared: 'Prepared',
  statusActive: 'In combat',
  statusFinished: 'Finished',
  combatantCount: (n) => `${n} ${n === 1 ? 'combatant' : 'combatants'}`,
  combatantSummary: (n, max, hidden) => `${n} of ${max} combatants · ${hidden} hidden`,
  goToCombat: 'Go to combat',
  roomWarning: (max) => `Leave room for up to 6 characters: combat holds ${max} combatants.`,
  encounterMonsters: 'Encounter monsters',
  addWithSearch: 'Add monsters with the search below.',
  encounterName: 'Encounter name',
  nameSaved: 'Name saved.',
  groupMonsters: 'Group monsters into one roll',
  startCombat: 'Start combat',
  starting: 'Starting…',
  needSession: 'To start combat, open a session.',
  openSessionLink: 'Open a session from the campaign',
  needMonster: 'Add at least one monster.',
  deleteEncounter: 'Delete encounter',
  deleteEncounterText:
    'The encounter and all its monsters are deleted. Your bestiary does not change. This cannot be undone.',
  nameOf: (name) => `Name of ${name}`,
  addMonsters: 'Add monsters',
  pickerPlaceholder: 'In your bestiary and the SRD',
  quantity: 'Quantity',
  addAsHidden: 'Add as hidden',
  encounterFull: 'The encounter is full (25 combatants).',
  roomFor: (n) => `Room for ${n} more.`,
  addedMonsters: (qty, name, imported) =>
    `${qty} × ${name} added${imported ? ' (imported into your bestiary)' : ''}.`,
  typeToSearchSrd: (total) => `Type to search the SRD too (${total} monsters)`,
  filterAll: 'All',
  filterAllFeminine: 'All',
  filterAny: 'Any',
  allTypes: 'All types',
  typeLabel: 'Type',
  classLabel: 'Class',
  typeSize: (type, size) => (size ? `${size} ${type}` : type),
  conditionMeta: (other, hasLevels) => [
    ...(other === null ? [] : [other]),
    ...(hasLevels ? ['Has levels'] : []),
  ],
  crFrom: 'CR from',
  crTo: 'CR to',
  allCr: 'All CRs',
  crRange: ({ min, max }) => (max === undefined ? `CR ${min} or higher` : `CR ${min} to ${max}`),
  hasLevels: 'Has levels',
  classesLabel: 'Classes',
  higherLevels: 'Using a Higher-Level Spell Slot',
  damageImmunities: 'Damage Immunities',
  conditionImmunities: 'Condition Immunities',
  saveShort: (bonus) => `Save ${bonus}`,
  xp: (xp, lair) => `${xp} XP${lair === null ? '' : ` (${lair} in lair)`}`,
  resolutionLabel: 'Resolution',
  resolutionOption: (value) =>
    ({ attack: 'Attack Roll', save: 'Saving Throw', auto: 'Automatic Hit', none: 'None' })[value],
  saveOfLabel: 'Saving Throw Ability',
  damageDice: 'Damage Dice',
  typeDamage: 'Custom Damage Type',
  noType: 'No Damage Type',
  otherType: 'Other…',
  higherLevelsField: 'Using a Higher-Level Spell Slot',
  errLevel: 'Level must be between 0 (Cantrip) and 9.',
  errRequired: (field) =>
    ({
      time: 'Casting Time is required.',
      range: 'Range is required.',
      components: 'Components are required.',
      duration: 'Duration is required.',
    })[field],
  errDiceFormat: 'Damage Dice must look like 2d6 or 1d10+3.',
  errDamageWithoutDice: 'Enter the Damage Dice or remove the Damage Type.',
  size: 'Size',
  noSize: 'No Size',
  alignment: 'Alignment',
  typePlaceholder: 'Beast, Dragon, Undead…',
  alignmentPlaceholder: 'Chaotic Evil',
  speedPlaceholder: '30 ft., Fly 60 ft.',
  skillsPlaceholder: 'Perception +4, Stealth +6',
  sensesPlaceholder: 'Darkvision 60 ft.; Passive Perception 9',
  languagesPlaceholder: 'Common, Goblin',
  componentsPlaceholder: 'V, S, M (a pinch of salt)',
  rangePlaceholder: '60 ft.',
  hpFormulaLabel: 'HP Formula',
  diceRange: (min, max) => `From ${min} to ${max}.`,
  useAverage: 'Use the average as HP',
  xpField: 'Experience Points (XP)',
  abilitiesAndSaves: 'Abilities and Saving Throws',
  defenses: 'Defenses, Senses, and Languages',
  saveHelp: 'Saving Throw bonus (leave empty if not proficient).',
  saveColumn: (ability) => `${ability} Save`,
  saveAria: (ability) => `${ability} Saving Throw`,
  addFeature: (kind) => ADD_EN[kind],
  noFeatures: (_, title) => `No ${title}.`,
  acField: 'AC',
  hpFieldError: 'HP',
  saveFieldError: 'Saving Throw',
  xpFieldError: 'XP',
  bonusFieldError: (feature) => `Attack Bonus of “${feature}”`,
  rollHp: 'Roll HP',
  rollHpAll: 'Roll HP (all)',
  rollHpAria: (name) => `Roll HP: ${name}`,
  rollHpAllAria: (name) => `Roll HP for all: ${name}`,
  hpRolled: 'HP rolled.',
  hpAria: (name) => `HP: ${name}`,
  revealAc: 'Reveal AC',
  acRevealed: 'AC revealed',
  acRevealedAria: (name) => `AC revealed: ${name}`,
  savedNameLabel: 'Saved name (Spanish)',
  fightInitiative: 'The fight is in the Initiative phase.',
  fightRound: (round) => `The fight is in Round ${round}.`,
  fightEnded: (round) =>
    `The fight ended${round > 0 ? ` in Round ${round}` : ''}. Characters keep the HP they finished with.`,
  startHint: 'Characters connected to the session join. They roll Initiative from their phones.',
  level: (level) => `Level ${level}`,
  ownedBy: (name) => `by ${name}`,
  showMonsterAc: 'Show monster AC',
  showMonsterAcHelp: 'By default, monster AC is hidden from players.',
};

export const CATALOG_PHRASES: Record<TermsLang, CatalogPhrases> = { es, en };

/** Frases según el ajuste de este dispositivo. */
export function useCatalogPhrases(): CatalogPhrases {
  return CATALOG_PHRASES[useTerms().lang];
}
