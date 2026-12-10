/**
 * Códigos de invitación y de sesión (ESPECIFICACION §4.3, §4.4, decisiones de T06).
 * Reglas puras: las usan el servidor y la interfaz.
 */

/** Código de campaña: 8 caracteres sin 0/O/1/I/L. */
export const INVITE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const INVITE_CODE_LENGTH = 8;

/** Código de sesión: 6 caracteres sin 0/O/1/I (§4.4). */
export const SESSION_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const SESSION_CODE_LENGTH = 6;

/** Una persona está conectada si su último latido fue hace menos de 45 s (T09). */
export const PRESENCE_WINDOW_MS = 45_000;
/** Cada cuánto se envía el latido mientras el lobby está abierto (T09). */
export const HEARTBEAT_INTERVAL_MS = 20_000;

/** Mayúsculas, sin espacios ni guiones: "abc-d ef" se lee como "ABCDEF". */
export function normalizeCode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase();
}

function matches(code: string, alphabet: string, length: number): boolean {
  if (code.length !== length) return false;
  for (const ch of code) if (!alphabet.includes(ch)) return false;
  return true;
}

export const isInviteCode = (code: string) => matches(code, INVITE_ALPHABET, INVITE_CODE_LENGTH);
export const isSessionCode = (code: string) => matches(code, SESSION_ALPHABET, SESSION_CODE_LENGTH);

/** Genera un código aleatorio del alfabeto dado. */
export function randomCode(alphabet: string, length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

/** ¿Conectado? `lastSeen` en ms; `now` lo pone el reloj del cliente (las queries no usan la hora). */
export function isConnected(lastSeen: number | null | undefined, now: number): boolean {
  return typeof lastSeen === 'number' && now - lastSeen < PRESENCE_WINDOW_MS;
}
