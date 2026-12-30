/**
 * Nombres de los combatientes según el ajuste (§9.3): el principal y, donde quepa, el otro.
 * Sin `nameEn` (personajes y monstruos renombrados) solo existe el nombre guardado.
 */
import { subEn } from '../content/phrases/combat';
import type { Names, Terms } from '../content/terms';
import { shortName } from './model';

export type Named = { name: string; nameEn?: string | null };

export const combatantNames = (terms: Terms, c: Named): Names => terms.monster(c.name, c.nameEn);
export const primaryName = (terms: Terms, c: Named): string => combatantNames(terms, c).primary;

/**
 * Nombres cortos de la tira. En español, la primera palabra ("Guerrero A"). En inglés el
 * sustantivo va al final ("Warrior A"); si otro monstruo distinto acaba igual, se añaden
 * palabras hasta que no haya duda.
 */
export function shortNames<Id extends string>(
  list: readonly (Named & { _id: Id })[],
  terms: Terms,
): Map<Id, { head: string; tag: string }> {
  const items = list.map((c) => {
    const full = primaryName(terms, c);
    const { head, tag } = shortName(full);
    const words = full.trim().split(/\s+/);
    if (tag !== '') words.pop();
    const english = terms.lang === 'en' && !!c.nameEn;
    return { id: c._id, head, tag, words, english, base: words.join(' ') };
  });
  const tail = (words: string[], n: number) => words.slice(-n).join(' ');
  return new Map(
    items.map((item) => {
      if (!item.english) return [item.id, { head: item.head, tag: item.tag }];
      let n = 1;
      while (
        n < item.words.length &&
        items.some(
          (o) =>
            o.base !== item.base && (o.english ? tail(o.words, n) : o.head) === tail(item.words, n),
        )
      ) {
        n++;
      }
      return [item.id, { head: tail(item.words, n), tag: item.tag }];
    }),
  );
}

/** Un dato que llega en los dos idiomas. Sin inglés (`null`), se muestra lo guardado. */
export const inLang = (terms: Terms, es: string, en: string | null | undefined): string =>
  terms.lang === 'en' ? (en ?? es) : es;

/** Subtítulo de un combatiente que arma el servidor en español. */
export const subLine = (terms: Terms, kind: 'pc' | 'monster', sub: string): string =>
  terms.lang === 'en' ? subEn(terms.combatantSub(kind, sub)) : sub;
