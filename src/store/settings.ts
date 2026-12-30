import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type TermsLang = 'es' | 'en';

type SettingsState = {
  vibration: boolean;
  sound: boolean;
  /** Términos del juego (§9.3). */
  terms: TermsLang;
  /** Modo guía (§9.5). */
  guide: boolean;
  /** La tarjeta de guía del combate, plegada. */
  guideCollapsed: boolean;
  setGuide: (value: boolean) => void;
  setGuideCollapsed: (value: boolean) => void;
  setVibration: (value: boolean) => void;
  setSound: (value: boolean) => void;
  setTerms: (value: TermsLang) => void;
};

const validTerms = (value: unknown): TermsLang => (value === 'en' ? 'en' : 'es');

const validFlag = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

/** Ajustes locales de este dispositivo (§13 pantalla 10): se guardan en localStorage, no en el servidor. */
export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      vibration: true,
      sound: true,
      terms: 'es',
      guide: true,
      guideCollapsed: false,
      setGuide: (guide) => set({ guide }),
      setGuideCollapsed: (guideCollapsed) => set({ guideCollapsed }),
      setVibration: (vibration) => set({ vibration }),
      setSound: (sound) => set({ sound }),
      setTerms: (terms) => set({ terms: validTerms(terms) }),
    }),
    {
      name: 'mastermax.settings',
      partialize: (s) => ({
        vibration: s.vibration,
        sound: s.sound,
        terms: s.terms,
        guide: s.guide,
        guideCollapsed: s.guideCollapsed,
      }),
      // Ajustes guardados antes de §9.3 (sin `terms`) o con un valor raro quedan en español.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<SettingsState>;
        return {
          ...current,
          ...saved,
          terms: validTerms(saved.terms),
          guide: validFlag(saved.guide, true),
          guideCollapsed: validFlag(saved.guideCollapsed, false),
        };
      },
    },
  ),
);
