/** Etiquetas y opciones del catálogo (T04). El texto de reglas viene del servidor. */
import { ABILITY_KEYS } from '../../convex/rules/sheet';
import { ES_TERMS, type Terms } from './terms';

export const SRD_LABEL = 'SRD 5.2.1';
export const OWN_LABEL = 'Propio';

export type Source = 'srd' | 'custom';
export const sourceLabel = (source: Source) => (source === 'srd' ? SRD_LABEL : OWN_LABEL);

/** En la URL el contenido propio se llama "propio". */
export const sourceToUrl = (s: Source) => (s === 'srd' ? 'srd' : 'propio');
export const sourceFromUrl = (s: string | undefined): Source | null =>
  s === 'srd' ? 'srd' : s === 'propio' ? 'custom' : null;

export const SCHOOLS = [
  'Abjuración',
  'Adivinación',
  'Conjuración',
  'Encantamiento',
  'Evocación',
  'Ilusionismo',
  'Nigromancia',
  'Transmutación',
] as const;

export const CLASSES = [
  'bardo',
  'brujo',
  'clérigo',
  'druida',
  'explorador',
  'hechicero',
  'mago',
  'paladín',
] as const;

export const levelLabel = (level: number) => (level === 0 ? 'Truco' : `Nivel ${level}`);

/** Como `levelLabel`, en el idioma de los términos. */
export const levelName = (level: number, terms: Terms) =>
  level === 0 ? terms.cantrip : `${terms.level} ${level}`;

/**
 * Atribución oficial en inglés (ESPECIFICACION §9.1), literal: los textos en inglés
 * de la app salen del SRD 5.2.1 en inglés. Hay un test que la compara.
 */
export const SRD_ATTRIBUTION_EN =
  'This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.';

/** Las seis características en español; en pantalla, los nombres salen de `useTerms()`. */
export const ABILITIES = ABILITY_KEYS.map((key) => ({
  key,
  label: ES_TERMS.ability(key)!,
  short: ES_TERMS.abilityShort(key),
}));

export const RESOLUTIONS = [
  { value: 'attack', label: 'Tirada de ataque' },
  { value: 'save', label: 'Tirada de salvación' },
  { value: 'auto', label: 'Impacto automático' },
  { value: 'none', label: 'Ninguna' },
] as const;

export function resolutionText(
  resolution: string | null,
  saveAbility: string | null,
  terms: Terms = ES_TERMS,
): string | null {
  const en = terms.lang === 'en';
  if (resolution === 'attack') return terms.spellAttack;
  if (resolution === 'save') {
    const a = saveAbility === null ? null : terms.ability(saveAbility);
    if (a) return en ? `${a} Saving Throw` : `Salvación de ${a}`;
    return en ? 'Saving Throw' : 'Tirada de salvación';
  }
  if (resolution === 'auto') return en ? 'Automatic Hit' : 'Impacto automático';
  if (resolution === 'none') return en ? 'No Roll' : 'Sin tirada';
  return null;
}

export const DAMAGE_TYPES = [
  'ácido',
  'contundente',
  'cortante',
  'frío',
  'fuego',
  'fuerza',
  'necrótico',
  'perforante',
  'psíquico',
  'radiante',
  'relámpago',
  'trueno',
  'veneno',
] as const;

/** Valores de VD para los filtros, en orden. */
export const CR_OPTIONS = [
  '0',
  '1/8',
  '1/4',
  '1/2',
  ...Array.from({ length: 30 }, (_, i) => String(i + 1)),
] as const;

/** Modificador de característica. */
export const modifier = (score: number) => Math.floor((score - 10) / 2);
export const signed = (n: number) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/** Mismo formato que valida el servidor: `2d6`, `1d10+3`. */
export const DICE_RE = /^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/;
