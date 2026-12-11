import { cryptoRandomInt, type Rng } from '../../rules/random';

/**
 * Generador de las tiradas del servidor (ESPECIFICACION §10.4): criptográfico. Los tests
 * lo sustituyen con `setTestRng` por uno fijo. El código de producción no lo llama.
 */
let current: Rng = cryptoRandomInt;

export const rng: Rng = (maxExclusive) => current(maxExclusive);

export function setTestRng(next: Rng | null): void {
  current = next ?? cryptoRandomInt;
}
