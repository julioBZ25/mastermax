// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from './settings';

const KEY = 'mastermax.settings';
const load = async (state: object) => {
  useSettingsStore.setState({ vibration: true, sound: true, terms: 'es' });
  localStorage.setItem(KEY, JSON.stringify({ state, version: 0 }));
  await useSettingsStore.persist.rehydrate();
  return useSettingsStore.getState();
};

describe('ajuste "Términos del juego"', () => {
  beforeEach(() => localStorage.clear());

  it('se guarda y se recupera', async () => {
    useSettingsStore.getState().setTerms('en');
    expect(JSON.parse(localStorage.getItem(KEY)!).state.terms).toBe('en');
    expect((await load({ terms: 'en' })).terms).toBe('en');
  });

  it('unos ajustes anteriores sin el campo quedan en español y conservan el resto', async () => {
    const s = await load({ vibration: false, sound: false });
    expect(s).toMatchObject({ terms: 'es', vibration: false, sound: false });
  });

  it('un valor inválido queda en español', async () => {
    expect((await load({ terms: 'fr' })).terms).toBe('es');
    useSettingsStore.getState().setTerms('xx' as 'es');
    expect(useSettingsStore.getState().terms).toBe('es');
  });
});
