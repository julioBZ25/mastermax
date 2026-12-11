import type { MonsterKey } from './tokens';

/** Quita acentos y pasa a minúsculas. */
function plain(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Token por defecto de un monstruo según su tipo y su nombre (T07). Siempre un
 * retrato del pool de monstruos con el color "rojo". Pistas del nombre primero
 * (goblinoides, lobos, arañas…), después el tipo; si nada encaja, el cráneo.
 */
export function defaultMonsterToken(
  type: string,
  name = '',
): { kind: 'pool'; key: MonsterKey; color: 'rojo' } {
  return { kind: 'pool', key: defaultMonsterKey(type, name), color: 'rojo' };
}

export function defaultMonsterKey(type: string, name = ''): MonsterKey {
  const n = plain(name);
  const t = plain(type);
  if (/goblin|trasgo/.test(n) || /goblin|trasgo/.test(t)) return 'goblin';
  if (/\b(lobo|huargo|lobezno)/.test(n)) return 'wolf';
  if (/arana|aracnid|tarantula|escorpion|\barac/.test(n) || /aracnid/.test(t)) return 'spider';
  if (/\bogro/.test(n)) return 'ogre';
  if (/\borc[oa]/.test(n)) return 'orc';
  if (/dragon|wyrm/.test(n) || t.startsWith('dragon')) return 'dragon';
  if (t.startsWith('bestia')) return 'beast';
  if (t.startsWith('muerto')) return 'skull';
  if (t.startsWith('aberracion') || t.startsWith('monstruosidad')) return 'beast';
  if (t.startsWith('gigante')) return 'ogre';
  if (t.startsWith('humanoide')) return 'orc';
  return 'skull';
}
