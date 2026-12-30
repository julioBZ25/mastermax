import { act, render, screen } from '@testing-library/react';
import { createMemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameScreenMark } from '../content/gameScreen';
import { useSettingsStore } from '../store/settings';
import { AppConnectionBanner } from './AppConnectionBanner';
import { OFFLINE_GRACE_MS, type ConnectionSource } from './ConnectionBanner';

const source: ConnectionSource = {
  connectionState: () => ({ isWebSocketConnected: false, hasInflightRequests: false }),
  subscribeToConnectionState: () => () => {},
};
const ES = 'Sin conexión, reintentando…';
const EN = 'Offline, retrying…';

function renderAt(path: string) {
  const router = createMemoryRouter([{ path: '*', element: null }], { initialEntries: [path] });
  render(<AppConnectionBanner router={router} source={source} onRetry={vi.fn()} />);
  act(() => void vi.advanceTimersByTime(OFFLINE_GRACE_MS));
  return router;
}

describe('AppConnectionBanner (§9.3)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useSettingsStore.setState({ terms: 'en' });
  });
  afterEach(() => {
    vi.useRealTimers();
    useSettingsStore.setState({ terms: 'es' });
    useGameScreenMark.setState({ marked: false });
  });

  it.each(['/personajes/c1', '/catalogo', '/bestiario', '/campanas/a/encuentros/e/combate'])(
    'en inglés en %s',
    (path) => {
      renderAt(path);
      expect(screen.getByRole('status')).toHaveTextContent(EN);
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    },
  );

  it.each(['/', '/ajustes', '/campanas/a', '/sesion/s1'])('en español en %s', (path) => {
    renderAt(path);
    expect(screen.getByRole('status')).toHaveTextContent(ES);
  });

  it('cambia al navegar y con el combate del jugador, sin volver a esperar', async () => {
    const router = renderAt('/');
    await act(() => router.navigate('/catalogo'));
    expect(screen.getByRole('status')).toHaveTextContent(EN);
    await act(() => router.navigate('/sesion/s1'));
    expect(screen.getByRole('status')).toHaveTextContent(ES);
    act(() => useGameScreenMark.setState({ marked: true }));
    expect(screen.getByRole('status')).toHaveTextContent(EN);
  });

  it('con "Español", en las pantallas del juego sigue en español', () => {
    useSettingsStore.setState({ terms: 'es' });
    renderAt('/catalogo');
    expect(screen.getByRole('status')).toHaveTextContent(ES);
  });
});
