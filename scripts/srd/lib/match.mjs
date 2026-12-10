// Emparejado ES <-> EN por firma. Los dos PDF ordenan alfabéticamente en su idioma,
// así que se compara por contenido (nivel, escuela, tiempo... / VD, CA, PG...).

/**
 * @template E, N
 * @param {E[]} es
 * @param {N[]} en
 * @param {(a: E, b: N) => number} score  mayor = más parecido; negativo grande = incompatible
 * @param {{ keyEs: (e: E) => string, keyEn: (n: N) => string, overrides?: Record<string,string> }} opts
 */
export function matchItems(es, en, score, { keyEs, keyEn, overrides = {}, minMargin = 0 }) {
  const pairs = [];
  const usedEs = new Set();
  const usedEn = new Set();
  const enByKey = new Map(en.map((n) => [keyEn(n), n]));
  const warnings = [];
  for (const [kEs, kEn] of Object.entries(overrides)) {
    const e = es.find((x) => keyEs(x) === kEs);
    const n = enByKey.get(kEn);
    if (!e || !n) {
      warnings.push(`override sin efecto: ${kEs} -> ${kEn}`);
      continue;
    }
    pairs.push({ es: e, en: n, how: 'override', score: score(e, n) });
    usedEs.add(e);
    usedEn.add(n);
  }
  const restEs = es.filter((e) => !usedEs.has(e));
  const restEn = en.filter((n) => !usedEn.has(n));
  const matrix = new Map(restEs.map((e) => [e, restEn.map((n) => score(e, n))]));
  const aliveEs = new Set(restEs);
  const aliveEn = new Set(restEn.map((_, i) => i));
  let progress = true;
  while (progress) {
    progress = false;
    // Mejor candidato de cada lado, con margen estricto sobre el segundo.
    const bestOfEs = new Map();
    for (const e of aliveEs) {
      const row = matrix.get(e);
      let best = -Infinity;
      let bi = -1;
      let second = -Infinity;
      for (const j of aliveEn) {
        if (row[j] > best) {
          second = best;
          best = row[j];
          bi = j;
        } else if (row[j] > second) second = row[j];
      }
      bestOfEs.set(e, { j: bi, best, second });
    }
    const bestOfEn = new Map();
    for (const j of aliveEn) {
      let best = -Infinity;
      let be = null;
      let second = -Infinity;
      for (const e of aliveEs) {
        const v = matrix.get(e)[j];
        if (v > best) {
          second = best;
          best = v;
          be = e;
        } else if (v > second) second = v;
      }
      bestOfEn.set(j, { e: be, best, second });
    }
    for (const e of [...aliveEs]) {
      const b = bestOfEs.get(e);
      if (b.j < 0 || b.best < 0) continue;
      const r = bestOfEn.get(b.j);
      if (r.e === e && b.best - b.second > minMargin && r.best - r.second > minMargin) {
        pairs.push({ es: e, en: restEn[b.j], how: 'auto', score: b.best });
        aliveEs.delete(e);
        aliveEn.delete(b.j);
        progress = true;
      }
    }
  }
  const unresolved = [...aliveEs].map((e) => {
    const row = matrix.get(e);
    const cands = [...aliveEn]
      .sort((a, b) => row[b] - row[a])
      .slice(0, 3)
      .map((j) => ({ en: keyEn(restEn[j]), score: row[j] }));
    return { es: keyEs(e), candidates: cands };
  });
  return { pairs, unresolved, unmatchedEn: [...aliveEn].map((j) => keyEn(restEn[j])), warnings };
}

/** Similitud de Jaccard de dos multiconjuntos de tokens (0..1). */
export function jaccard(a, b) {
  if (a.length === 0 && b.length === 0) return 1;
  const count = (arr) => arr.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
  const ca = count(a);
  const cb = count(b);
  let inter = 0;
  let union = 0;
  for (const k of new Set([...ca.keys(), ...cb.keys()])) {
    inter += Math.min(ca.get(k) ?? 0, cb.get(k) ?? 0);
    union += Math.max(ca.get(k) ?? 0, cb.get(k) ?? 0);
  }
  return inter / union;
}
