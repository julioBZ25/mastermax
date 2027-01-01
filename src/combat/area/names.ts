import type { AreaEffect } from './contract';

/** Nombre del efecto en el idioma elegido; `null` si quien mira no puede saberlo. */
export const effectName = (effect: AreaEffect, lang: 'es' | 'en'): string | null =>
  lang === 'en' ? (effect.nameEn ?? effect.name) : effect.name;
