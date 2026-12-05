import { create } from 'zustand';

type UiState = {
  visits: number;
  registerVisit: () => void;
};

/** Store de ejemplo: cuenta cuántas veces se ha montado la pantalla de inicio. */
export const useUiStore = create<UiState>((set) => ({
  visits: 0,
  registerVisit: () => set((s) => ({ visits: s.visits + 1 })),
}));
