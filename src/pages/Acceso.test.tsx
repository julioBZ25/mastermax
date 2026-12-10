import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { queryResults, resetConvexMock } from '../test/convexMock';
import { Acceso, errorMessage } from './Acceso';

const sendMagicLink = vi.fn();
vi.mock('convex/react', async () => {
  const m = await import('../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});
vi.mock('../convex', () => ({ hasBackend: true }));
vi.mock('@convex-dev/auth/methods/email-magic-link/react', () => ({
  useSendEmailMagicLink: () => ({ sendMagicLink, pending: false }),
}));
vi.mock('@convex-dev/auth/methods/google/react', () => ({
  useSignInWithGoogle: () => ({ signIn: vi.fn() }),
  useOauth: () => ({ flowError: null }),
}));

function setup() {
  render(
    <MemoryRouter>
      <Acceso />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetConvexMock();
  sendMagicLink.mockReset();
  queryResults.set('auth:providers', { magicLink: true, google: false });
});

describe('Acceso', () => {
  it('envía el enlace y muestra "Revisa tu correo"', async () => {
    sendMagicLink.mockResolvedValue({ success: true });
    setup();
    await userEvent.type(screen.getByLabelText('Correo electrónico'), ' ana@example.com ');
    await userEvent.click(screen.getByRole('button', { name: 'Enviarme un enlace' }));
    expect(sendMagicLink).toHaveBeenCalledWith({ email: 'ana@example.com' });
    expect(await screen.findByRole('heading', { name: 'Revisa tu correo' })).toBeInTheDocument();
    expect(screen.getByText('ana@example.com')).toBeInTheDocument();
  });

  it('muestra errores del servidor en español', async () => {
    sendMagicLink.mockResolvedValue({ success: false, userError: { error: 'INVALID_EMAIL' } });
    setup();
    await userEvent.type(screen.getByLabelText('Correo electrónico'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Enviarme un enlace' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no parece válido');
  });

  it('un correo vacío no llama al servidor', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Enviarme un enlace' }));
    expect(sendMagicLink).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe tu correo');
  });

  it('en desarrollo muestra la pista de los logs de Convex', () => {
    setup();
    expect(import.meta.env.DEV).toBe(true);
    expect(
      screen.getByText('En desarrollo, el enlace aparece en los logs de Convex.'),
    ).toBeInTheDocument();
  });

  it('el botón de Google solo aparece si está configurado', async () => {
    setup();
    expect(screen.queryByRole('button', { name: 'Continuar con Google' })).not.toBeInTheDocument();
  });

  it('con Google configurado, aparece el botón', async () => {
    queryResults.set('auth:providers', { magicLink: true, google: true });
    setup();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Continuar con Google' })).toBeInTheDocument(),
    );
  });

  it('traduce el límite de envíos', () => {
    expect(errorMessage({ error: 'RATE_LIMITED', retryAfterMs: 125_000 })).toContain('3 min');
    expect(errorMessage({ error: 'OTHER_ERROR' })).toContain('No pudimos enviar');
  });
});
