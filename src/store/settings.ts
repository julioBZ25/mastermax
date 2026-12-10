import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type SettingsState = {
  vibration: boolean;
  sound: boolean;
  setVibration: (value: boolean) => void;
  setSound: (value: boolean) => void;
};

/** Ajustes locales de este dispositivo (§13 pantalla 10): se guardan en localStorage, no en el servidor. */
export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      vibration: true,
      sound: true,
      setVibration: (vibration) => set({ vibration }),
      setSound: (sound) => set({ sound }),
    }),
    {
      name: 'mastermax.settings',
      partialize: (s) => ({ vibration: s.vibration, sound: s.sound }),
    },
  ),
);
