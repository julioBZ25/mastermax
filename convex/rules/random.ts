/**
 * Aleatoriedad del servidor (ESPECIFICACION §10.4, §6.10).
 *
 * Las reglas no generan números por su cuenta: reciben un generador `Rng`
 * (entero uniforme en `[0, maxExclusive)`). En producción es `cryptoRandomInt`
 * (crypto.getRandomValues con muestreo por rechazo, sin sesgo de módulo); los
 * tests inyectan uno fijo.
 */
export type Rng = (maxExclusive: number) => number;

const TWO_32 = 0x1_0000_0000;

/** Entero uniforme en `[0, maxExclusive)` con `crypto.getRandomValues` y rechazo. */
export const cryptoRandomInt: Rng = (maxExclusive) => {
  if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > TWO_32) {
    throw new RangeError('El límite del generador debe ser un entero entre 1 y 2^32.');
  }
  // Se descarta la cola que rompería la uniformidad: [limit, 2^32).
  const limit = TWO_32 - (TWO_32 % maxExclusive);
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const x = buf[0]!;
    if (x < limit) return x % maxExclusive;
  }
};

/** Un dado de `faces` caras (1 a `faces`). */
export const rollDie = (rng: Rng, faces: number): number => 1 + rng(faces);

/** Generador fijo para tests: devuelve los valores dados en orden (cada uno es el índice 0-based). */
export function sequenceRng(values: number[]): Rng {
  let i = 0;
  return (max) => {
    const v = values[i++];
    if (v === undefined) throw new Error('sequenceRng: se agotaron los valores.');
    if (v < 0 || v >= max) throw new Error(`sequenceRng: ${v} fuera de [0, ${max}).`);
    return v;
  };
}

/** Generador fijo para tests que devuelve las caras indicadas (1-based): `facesRng([20, 3])`. */
export function facesRng(faces: number[]): Rng {
  return sequenceRng(faces.map((f) => f - 1));
}
