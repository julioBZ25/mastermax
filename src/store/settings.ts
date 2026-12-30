import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type TermsLang = 'es' | 'en';

type SettingsState = {
  vibration: boolean;
  sound: boolean;
  /** Términos del juego (§9.3). */
  terms: TermsLang;
  setVibration: (value: boolean) => void;
  setSound: (value: boolean) => void;
  setTerms: (value: TermsLang) => void;
};

const validTerms = (value: unknown): TermsLang => (value === 'en' ? 'en' : 'es');

/** Ajustes locales de este dispositivo (§13 pantalla 10): se guardan en localStorage, no en el servidor. */
export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      vibration: true,
      sound: true,
      terms: 'es',
      setVibration: (vibration) => set({ vibration }),
      setSound: (sound) => set({ sound }),
      setTerms: (terms) => set({ terms: validTerms(terms) }),
    }),
    {
      name: 'mastermax.settings',
      partialize: (s) => ({ vibration: s.vibration, sound: s.sound, terms: s.terms }),
      // Ajustes guardados antes de §9.3 (sin `terms`) o con un valor raro quedan en español.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<SettingsState>;
        return { ...current, ...saved, terms: validTerms(saved.terms) };
      },
    },
  ),
);
