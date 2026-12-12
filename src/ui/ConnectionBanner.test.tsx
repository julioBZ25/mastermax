import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTO_RETRY_MS,
  ConnectionBanner,
  OFFLINE_GRACE_MS,
  RESTORED_MS,
  type ConnectionSnapshot,
  type ConnectionSource,
} from './ConnectionBanner';

/** Cliente de Convex simulado: el test cambia el estado con `set`. */
function fakeSource(initial: Partial<ConnectionSnapshot> = {}) {
  let state: ConnectionSnapshot = {
    isWebSocketConnected: false,
    hasInflightRequests: false,
    ...initial,
  };
  const listeners = new Set<(s: ConnectionSnapshot) => void>();
  const source: ConnectionSource = {
    connectionState: () => state,
    subscribeToConnectionState: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
  const set = (patch: Partial<ConnectionSnapshot>) => {
    state = { ...state, ...patch };
    act(() => listeners.forEach((cb) => cb(state)));
  };
  return { source, set, listenerCount: () => listeners.size };
}

const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const OFFLINE = 'Sin conexión, reintentando…';

describe('ConnectionBanner', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('no aparece antes de 5 s sin conexión', () => {
    const { source } = fakeSource();
    render(<ConnectionBanner source={source} onRetry={vi.fn()} />);
    advance(OFFLINE_GRACE_MS - 1);
    expect(screen.queryByText(OFFLINE)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('aparece pasados 5 s sin conexión, con el botón Reintentar', () => {
    const { source } = fakeSource();
    render(<ConnectionBanner source={source} onRetry={vi.fn()} />);
    advance(OFFLINE_GRACE_MS);
    expect(screen.getByRole('status')).toHaveTextContent(OFFLINE);
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('si la conexión vuelve antes de 5 s, nunca se muestra nada', () => {
    const { source, set } = fakeSource();
    render(<ConnectionBanner source={source} onRetry={vi.fn()} />);
    advance(3000);
    set({ isWebSocketConnected: true });
    advance(OFFLINE_GRACE_MS * 2);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('con conexión desde el principio no muestra nada', () => {
    const { source } = fakeSource({ isWebSocketConnected: true });
    render(<ConnectionBanner source={source} onRetry={vi.fn()} />);
    advance(OFFLINE_GRACE_MS * 2);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('al perder la conexión espera 5 s; al volver dice "Conectado" 2 s y se va', () => {
    const { source, set } = fakeSource({ isWebSocketConnected: true });
    render(<ConnectionBanner source={source} onRetry={vi.fn()} />);
    set({ isWebSocketConnected: false });
    advance(OFFLINE_GRACE_MS);
    expect(screen.getByText(OFFLINE)).toBeInTheDocument();
    set({ isWebSocketConnected: true });
    expect(screen.queryByText(OFFLINE)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Conectado');
    advance(RESTORED_MS - 1);
    expect(screen.getByRole('status')).toHaveTextContent('Conectado');
    advance(1);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('si se cae de nuevo mientras dice "Conectado", avisa de inmediato', () => {
    const { source, set } = fakeSource();
    render(<ConnectionBanner source={source} onRetry={vi.fn()} />);
    advance(OFFLINE_GRACE_MS);
    set({ isWebSocketConnected: true });
    set({ isWebSocketConnected: false });
    expect(screen.getByText(OFFLINE)).toBeInTheDocument();
    advance(RESTORED_MS * 2);
    expect(screen.getByText(OFFLINE)).toBeInTheDocument();
  });

  it('Reintentar llama a onRetry', async () => {
    vi.useRealTimers();
    const user = userEvent.setup();
    const { source } = fakeSource();
    const onRetry = vi.fn();
    render(<ConnectionBanner source={source} onRetry={onRetry} graceMs={10} />);
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('con cambios en cola avisa de que se enviarán al reconectar', () => {
    const { source, set } = fakeSource({ hasInflightRequests: true });
    render(<ConnectionBanner source={source} onRetry={vi.fn()} />);
    advance(OFFLINE_GRACE_MS);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Sin conexión, tus cambios se enviarán al reconectar',
    );
    set({ hasInflightRequests: false });
    expect(screen.getByRole('status')).toHaveTextContent(OFFLINE);
  });

  it('la región es role=status y aria-live=polite, y se desuscribe al desmontar', () => {
    const { source, listenerCount } = fakeSource();
    const { unmount } = render(<ConnectionBanner source={source} onRetry={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    expect(listenerCount()).toBe(1);
    unmount();
    expect(listenerCount()).toBe(0);
  });

  describe('reintento automático', () => {
    it('con la cinta visible reintenta sola cada 5 s, marcado como automático', () => {
      const { source } = fakeSource();
      const onRetry = vi.fn();
      render(<ConnectionBanner source={source} onRetry={onRetry} />);
      advance(OFFLINE_GRACE_MS);
      expect(onRetry).not.toHaveBeenCalled();
      advance(AUTO_RETRY_MS - 1);
      expect(onRetry).not.toHaveBeenCalled();
      advance(1);
      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(onRetry).toHaveBeenLastCalledWith({ auto: true });
      advance(AUTO_RETRY_MS * 3);
      expect(onRetry).toHaveBeenCalledTimes(4);
    });

    it('no reintenta mientras la cinta no se ve ni después de reconectar', () => {
      const { source, set } = fakeSource();
      const onRetry = vi.fn();
      render(<ConnectionBanner source={source} onRetry={onRetry} />);
      advance(OFFLINE_GRACE_MS - 1);
      expect(onRetry).not.toHaveBeenCalled();
      advance(1);
      advance(AUTO_RETRY_MS);
      expect(onRetry).toHaveBeenCalledTimes(1);
      set({ isWebSocketConnected: true });
      advance(AUTO_RETRY_MS * 4);
      expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('el botón llama sin la marca de automático', async () => {
      vi.useRealTimers();
      const user = userEvent.setup();
      const { source } = fakeSource();
      const onRetry = vi.fn();
      render(<ConnectionBanner source={source} onRetry={onRetry} graceMs={10} />);
      await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
      expect(onRetry).toHaveBeenCalledWith();
    });
  });
});
