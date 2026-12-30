/**
 * Nombres de las instancias de un encuentro (ESPECIFICACION §4.5): "Goblin A",
 * "Goblin B"… y, pasada la Z, "Goblin AA", "Goblin AB"…
 */

/** 0 -> "A", 25 -> "Z", 26 -> "AA", 27 -> "AB", 701 -> "ZZ", 702 -> "AAA". */
export function letterSuffix(index: number): string {
  let n = Math.floor(index);
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/** Inverso de `letterSuffix`; `null` si no son solo letras mayúsculas. */
export function parseLetterSuffix(s: string): number | null {
  if (!/^[A-Z]+$/.test(s)) return null;
  let n = 0;
  for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/**
 * El nombre en inglés de una instancia con la misma letra que el español (§9.3): "Guerrero
 * goblin B" -> "Goblin Warrior B". `undefined` si no hay inglés o el nombre no es el del
 * monstruo (renombrado).
 */
export function instanceNameEn(
  name: string,
  base: string,
  baseEn: string | undefined,
): string | undefined {
  if (baseEn === undefined || baseEn === '') return undefined;
  if (name === base) return baseEn;
  if (!name.startsWith(`${base} `)) return undefined;
  const suffix = name.slice(base.length + 1);
  return /^[A-Z]{1,2}$/.test(suffix) ? `${baseEn} ${suffix}` : undefined;
}

/**
 * Nombres de las próximas `quantity` instancias de `base`, continuando tras la
 * letra más alta ya usada y saltando cualquier nombre que ya exista.
 */
export function nextInstanceNames(
  base: string,
  existing: readonly string[],
  quantity: number,
): string[] {
  const taken = new Set(existing);
  let next = 0;
  const prefix = `${base} `;
  for (const name of existing) {
    if (!name.startsWith(prefix)) continue;
    const idx = parseLetterSuffix(name.slice(prefix.length));
    if (idx !== null && idx + 1 > next) next = idx + 1;
  }
  const out: string[] = [];
  while (out.length < quantity) {
    const candidate = `${prefix}${letterSuffix(next++)}`;
    if (!taken.has(candidate)) out.push(candidate);
  }
  return out;
}
