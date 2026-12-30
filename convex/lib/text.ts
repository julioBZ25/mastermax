import { v } from 'convex/values';

/** Minúsculas, sin acentos y con todo lo que no sea letra o número convertido en espacios. */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Texto de búsqueda de un elemento: sus nombres (ES + EN) normalizados. */
export function buildSearchText(...names: (string | undefined | null)[]): string {
  return names
    .filter((n): n is string => typeof n === 'string' && n.trim() !== '')
    .map(normalizeText)
    .join(' ');
}

/** Todas las palabras de la búsqueda aparecen (como prefijo de palabra) en el texto. */
export function matchesSearch(searchText: string, query: string): boolean {
  const terms = normalizeText(query).split(' ').filter(Boolean);
  if (terms.length === 0) return true;
  const words = searchText.split(' ');
  return terms.every((t) => words.some((w) => w.startsWith(t)) || searchText.includes(t));
}

/** Argumento opcional de las listas que recortan: por qué nombre ordenar (§9.3). */
export const sortLang = v.optional(v.union(v.literal('es'), v.literal('en')));
