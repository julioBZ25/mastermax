/**
 * Glosario de "Términos del juego: español o inglés" (ESPECIFICACION §9.3). Es solo
 * presentación: lo que se guarda y lo que se envía al servidor sigue en español.
 * Un valor que no está en el glosario (escrito a mano) se devuelve tal cual.
 */
import { SKILLS, type AbilityKey } from '../../convex/rules/sheet';
import { SRD_CONDITIONS, conditionName } from '../../convex/rules/conditions';
import { useSettingsStore, type TermsLang } from '../store/settings';

export type { TermsLang };

export const ABILITY_TERMS: Record<AbilityKey, Record<TermsLang, [name: string, short: string]>> = {
  str: { es: ['Fuerza', 'FUE'], en: ['Strength', 'STR'] },
  dex: { es: ['Destreza', 'DES'], en: ['Dexterity', 'DEX'] },
  con: { es: ['Constitución', 'CON'], en: ['Constitution', 'CON'] },
  int: { es: ['Inteligencia', 'INT'], en: ['Intelligence', 'INT'] },
  wis: { es: ['Sabiduría', 'SAB'], en: ['Wisdom', 'WIS'] },
  cha: { es: ['Carisma', 'CAR'], en: ['Charisma', 'CHA'] },
};

export const SKILL_EN: Record<string, string> = {
  acrobacias: 'Acrobatics',
  atletismo: 'Athletics',
  'conocimiento-arcano': 'Arcana',
  engano: 'Deception',
  historia: 'History',
  interpretacion: 'Performance',
  intimidacion: 'Intimidation',
  investigacion: 'Investigation',
  'juego-de-manos': 'Sleight of Hand',
  medicina: 'Medicine',
  naturaleza: 'Nature',
  percepcion: 'Perception',
  perspicacia: 'Insight',
  persuasion: 'Persuasion',
  religion: 'Religion',
  sigilo: 'Stealth',
  supervivencia: 'Survival',
  'trato-con-animales': 'Animal Handling',
};

export const SPECIES_EN: Record<string, string> = {
  Dracónido: 'Dragonborn',
  Elfo: 'Elf',
  Enano: 'Dwarf',
  Gnomo: 'Gnome',
  Goliat: 'Goliath',
  Humano: 'Human',
  Mediano: 'Halfling',
  Orco: 'Orc',
  Tiefling: 'Tiefling',
};

export const CLASS_EN: Record<string, string> = {
  Bárbaro: 'Barbarian',
  Bardo: 'Bard',
  Brujo: 'Warlock',
  Clérigo: 'Cleric',
  Druida: 'Druid',
  Explorador: 'Ranger',
  Guerrero: 'Fighter',
  Hechicero: 'Sorcerer',
  Mago: 'Wizard',
  Monje: 'Monk',
  Paladín: 'Paladin',
  Pícaro: 'Rogue',
};

export const SCHOOL_EN: Record<string, string> = {
  Abjuración: 'Abjuration',
  Adivinación: 'Divination',
  Conjuración: 'Conjuration',
  Encantamiento: 'Enchantment',
  Evocación: 'Evocation',
  Ilusionismo: 'Illusion',
  Nigromancia: 'Necromancy',
  Transmutación: 'Transmutation',
};

export const DAMAGE_TYPE_EN: Record<string, string> = {
  ácido: 'Acid',
  contundente: 'Bludgeoning',
  cortante: 'Slashing',
  frío: 'Cold',
  fuego: 'Fire',
  fuerza: 'Force',
  necrótico: 'Necrotic',
  perforante: 'Piercing',
  psíquico: 'Psychic',
  radiante: 'Radiant',
  relámpago: 'Lightning',
  trueno: 'Thunder',
  veneno: 'Poison',
};

/** Pares de `data/srd/conditions.json` (un test los compara con el archivo). */
export const CONDITION_EN: Record<string, string> = {
  blinded: 'Blinded',
  charmed: 'Charmed',
  deafened: 'Deafened',
  exhaustion: 'Exhaustion',
  frightened: 'Frightened',
  grappled: 'Grappled',
  incapacitated: 'Incapacitated',
  invisible: 'Invisible',
  paralyzed: 'Paralyzed',
  petrified: 'Petrified',
  poisoned: 'Poisoned',
  prone: 'Prone',
  restrained: 'Restrained',
  stunned: 'Stunned',
  unconscious: 'Unconscious',
};

const WORDS = {
  es: {
    hp: 'PV',
    ac: 'CA',
    dc: 'CD',
    cr: 'VD',
    tempHp: 'PV temporales',
    tempHpShort: 'PV temp.',
    armorClass: 'Clase de armadura',
    /** Etiqueta corta bajo el escudo del panel del Master. */
    armor: 'Armadura',
    hitPoints: 'Puntos de golpe',
    /** Solo la etiqueta del editor de monstruos, con su sigla. */
    hitPointsField: 'Puntos de vida (PV)',
    challenge: 'Valor de desafío',
    proficiencyBonus: 'Bono de competencia',
    proficiency: 'Competencia',
    /** Grado de una habilidad. */
    proficient: 'Competente',
    proficientShort: 'Comp.',
    expertise: 'Pericia',
    passivePerception: 'Percepción pasiva',
    // Etiquetas de la hoja, las fichas y el combate.
    initiative: 'Iniciativa',
    speed: 'Velocidad',
    abilitiesTitle: 'Características',
    savesTitle: 'Salvaciones',
    skillsTitle: 'Habilidades',
    attacksTitle: 'Ataques',
    attackBonus: 'Bono de ataque',
    damage: 'Daño',
    damageTypeLabel: 'Tipo de daño',
    spellsTitle: 'Conjuros',
    spellAttack: 'Ataque de conjuro',
    spellSaveDc: 'CD de conjuros',
    spellSlots: 'Espacios de conjuro',
    cantrip: 'Truco',
    concentration: 'Concentración',
    ritual: 'Ritual',
    castingTime: 'Tiempo de lanzamiento',
    range: 'Alcance',
    components: 'Componentes',
    duration: 'Duración',
    schoolLabel: 'Escuela',
    conditionsTitle: 'Estados',
    traitsTitle: 'Rasgos',
    actionsTitle: 'Acciones',
    bonusActionsTitle: 'Acciones adicionales',
    reactionsTitle: 'Reacciones',
    legendaryActionsTitle: 'Acciones legendarias',
    hitDice: 'Dados de golpe',
    deathSaves: 'Salvaciones contra muerte',
    advantage: 'Ventaja',
    disadvantage: 'Desventaja',
    criticalHit: 'Crítico',
    hit: 'Acierta',
    miss: 'Falla',
    senses: 'Sentidos',
    languages: 'Idiomas',
    gear: 'Equipo',
    resistances: 'Resistencias',
    vulnerabilities: 'Vulnerabilidades',
    immunities: 'Inmunidades',
    speciesLabel: 'Especie',
    classLabel: 'Clase',
    level: 'Nivel',
    round: 'Ronda',
  },
  en: {
    hp: 'HP',
    ac: 'AC',
    dc: 'DC',
    cr: 'CR',
    tempHp: 'Temp HP',
    tempHpShort: 'Temp HP',
    armorClass: 'Armor Class',
    armor: 'AC',
    hitPoints: 'Hit Points',
    hitPointsField: 'Hit Points (HP)',
    challenge: 'Challenge Rating',
    proficiencyBonus: 'Proficiency Bonus',
    proficiency: 'Proficiency',
    proficient: 'Proficient',
    proficientShort: 'Prof.',
    expertise: 'Expertise',
    passivePerception: 'Passive Perception',
    // Etiquetas de la hoja, las fichas y el combate.
    initiative: 'Initiative',
    speed: 'Speed',
    abilitiesTitle: 'Abilities',
    savesTitle: 'Saving Throws',
    skillsTitle: 'Skills',
    attacksTitle: 'Attacks',
    attackBonus: 'Attack Bonus',
    damage: 'Damage',
    damageTypeLabel: 'Damage Type',
    spellsTitle: 'Spells',
    spellAttack: 'Spell Attack',
    spellSaveDc: 'Spell Save DC',
    spellSlots: 'Spell Slots',
    cantrip: 'Cantrip',
    concentration: 'Concentration',
    ritual: 'Ritual',
    castingTime: 'Casting Time',
    range: 'Range',
    components: 'Components',
    duration: 'Duration',
    schoolLabel: 'School',
    conditionsTitle: 'Conditions',
    traitsTitle: 'Traits',
    actionsTitle: 'Actions',
    bonusActionsTitle: 'Bonus Actions',
    reactionsTitle: 'Reactions',
    legendaryActionsTitle: 'Legendary Actions',
    hitDice: 'Hit Dice',
    deathSaves: 'Death Saving Throws',
    advantage: 'Advantage',
    disadvantage: 'Disadvantage',
    criticalHit: 'Critical Hit',
    hit: 'Hit',
    miss: 'Miss',
    senses: 'Senses',
    languages: 'Languages',
    gear: 'Gear',
    resistances: 'Resistances',
    vulnerabilities: 'Vulnerabilities',
    immunities: 'Immunities',
    speciesLabel: 'Species',
    classLabel: 'Class',
    level: 'Level',
    round: 'Round',
  },
} as const satisfies Record<TermsLang, Record<string, string>>;

type Named = { nameEs: string; nameEn?: string | null };
/** Nombre principal (según el ajuste) y, si es distinto, el otro. */
export type Names = { primary: string; secondary: string | null };

function names(lang: TermsLang, es: string, en: string | null | undefined): Names {
  const other = en?.trim();
  if (!other || other === es) return { primary: es, secondary: null };
  return lang === 'en' ? { primary: other, secondary: es } : { primary: es, secondary: other };
}

function makeTerms(lang: TermsLang) {
  /** Busca un valor guardado en español sin distinguir mayúsculas y respeta su inicial. */
  const byValue = (table: Record<string, string>) => {
    const map = new Map(Object.entries(table).map(([es, en]) => [es.toLocaleLowerCase('es'), en]));
    return (value: string): string => {
      const hit = lang === 'en' ? map.get(value.toLocaleLowerCase('es')) : undefined;
      if (hit === undefined) return value;
      return value.charAt(0) === value.charAt(0).toLocaleLowerCase('es') ? hit.toLowerCase() : hit;
    };
  };

  const species = byValue(SPECIES_EN);
  const className = byValue(CLASS_EN);
  const conditionByName = byValue(
    Object.fromEntries(SRD_CONDITIONS.map((c) => [c.name, CONDITION_EN[c.key]!])),
  );
  const ability = (key: string): string | null =>
    ABILITY_TERMS[key as AbilityKey]?.[lang][0] ?? null;
  const skill = (key: string): string =>
    (lang === 'en' ? SKILL_EN[key] : SKILLS.find((s) => s.key === key)?.label) ?? key;

  /** Nombre de un monstruo. Si a una copia del SRD se le cambió el nombre, manda el escrito. */
  const monster = (es: string, en: string | null | undefined, renamed = false): Names =>
    names(renamed ? 'es' : lang, es, en);

  return {
    lang,
    ...WORDS[lang],
    ability,
    abilityShort: (key: string): string => ABILITY_TERMS[key as AbilityKey]?.[lang][1] ?? key,
    skill,
    species,
    className,
    school: byValue(SCHOOL_EN),
    damageType: byValue(DAMAGE_TYPE_EN),
    condition: (key: string, custom?: { name: string }): string => {
      const en = lang === 'en' && custom === undefined ? CONDITION_EN[key] : undefined;
      return en ?? conditionName(key, custom);
    },
    conditionByName,
    spell: (s: Named): Names => names(lang, s.nameEs, s.nameEn),
    monster,
    /** Texto de habilidades de un monstruo ("Percepción +4, Sigilo +6"). */
    skillList: (text: string): string => {
      if (lang === 'es') return text;
      const table = byValue(Object.fromEntries(SKILLS.map((s) => [s.label, SKILL_EN[s.key]!])));
      return text.replace(
        /(^|[,;]\s*)([^,;+−-]+?)(\s*[+−-]\s*\d+)/g,
        (_, sep: string, name: string, bonus: string) => `${sep}${table(name)}${bonus}`,
      );
    },
    /** "Elfo · Mago 3 / Pícaro 1" o "Humanoide · VD 1/4" (subtítulo que arma el servidor). */
    combatantSub: (kind: 'pc' | 'monster', sub: string): string => {
      if (lang === 'es') return sub;
      if (kind === 'monster') return sub.replace(/ · VD (?=[\d/]+$)/, ' · CR ');
      return sub
        .split(' · ')
        .map((part) =>
          part
            .split(' / ')
            .map((p) => {
              const m = /^(.*) (\d+)$/.exec(p);
              return m ? `${className(m[1]!)} ${m[2]}` : species(p);
            })
            .join(' / '),
        )
        .join(' · ');
    },
  };
}

export type Terms = ReturnType<typeof makeTerms>;

const TERMS: Record<TermsLang, Terms> = { es: makeTerms('es'), en: makeTerms('en') };
export const ES_TERMS = TERMS.es;
export const termsFor = (lang: TermsLang): Terms => TERMS[lang];

/** Términos según el ajuste de este dispositivo; se actualiza al cambiarlo. */
export function useTerms(): Terms {
  return TERMS[useSettingsStore((s) => s.terms)];
}

/** Ordena por el nombre principal (listas que llegan completas al cliente). */
export const byPrimary = (a: Names, b: Names) => a.primary.localeCompare(b.primary, 'es');
