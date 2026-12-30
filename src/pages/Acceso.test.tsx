import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { queryResults, resetConvexMock } from '../test/convexMock';
import styles from '../ui/ui.module.css';
import { Acceso, errorMessage } from './Acceso';

const sendMagicLink = vi.fn();
const googleSignIn = vi.fn();
vi.mock('convex/react', async () => {
  const m = await import('../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});
vi.mock('../convex', () => ({ hasBackend: true }));
vi.mock('@convex-dev/auth/methods/email-magic-link/react', () => ({
  useSendEmailMagicLink: () => ({ sendMagicLink, pending: false }),
}));
vi.mock('@convex-dev/auth/methods/google/react', () => ({
  useSignInWithGoogle: () => ({ signIn: googleSignIn }),
  useOauth: () => ({ flowError: null }),
}));

function setup(state?: unknown) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/acceso', state }]}>
      <Acceso />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetConvexMock();
  sendMagicLink.mockReset();
  googleSignIn.mockReset();
  googleSignIn.mockResolvedValue({ status: 'redirect' });
  queryResults.set('auth:providers', { magicLink: true, google: false });
});

describe('Acceso', () => {
  it('firma al pie con el enlace del autor', () => {
    setup();
    const credit = screen.getByTestId('credit');
    expect(credit).toHaveTextContent('© 2026 Hyus. Todos los derechos reservados.');
    const link = within(credit).getByRole('link', { name: 'Hyus' });
    expect(link).toHaveAttribute('href', 'https://hyus.dev');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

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

  const google = () => screen.queryByRole('button', { name: 'Continuar con Google' });
  const email = () => screen.queryByLabelText('Correo electrónico');

  it('mientras cargan los métodos, "Cargando…" y ningún formulario', () => {
    queryResults.delete('auth:providers');
    setup();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando…');
    expect(email()).not.toBeInTheDocument();
    expect(google()).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('solo Google: un botón principal y sin formulario de correo', () => {
    queryResults.set('auth:providers', { magicLink: false, google: true });
    setup();
    expect(google()).toHaveClass(styles.primary!);
    expect(email()).not.toBeInTheDocument();
    expect(screen.queryByText('o')).not.toBeInTheDocument();
    expect(screen.queryByText(/logs de Convex/)).not.toBeInTheDocument();
  });

  it('con los dos: Google primero, separador "o" y el formulario debajo', () => {
    queryResults.set('auth:providers', { magicLink: true, google: true });
    setup();
    const button = google()!;
    const separator = screen.getByText('o');
    expect(button.compareDocumentPosition(separator)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(separator.compareDocumentPosition(email()!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(button).toHaveClass(styles.primary!);
    expect(screen.getByRole('button', { name: 'Enviarme un enlace' })).not.toHaveClass(
      styles.primary!,
    );
  });

  it('sin ningún método, avisa de que el acceso no está configurado', () => {
    queryResults.set('auth:providers', { magicLink: false, google: false });
    setup();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'El acceso no está configurado en este servidor.',
    );
    expect(email()).not.toBeInTheDocument();
    expect(google()).not.toBeInTheDocument();
  });

  it.each([
    [undefined, '/acceso'],
    [{ from: '/unirse/campana/ABCD2345' }, '/unirse/campana/ABCD2345'],
    [{ from: '//otro.example' }, '//otro.example'],
  ])('pide a Google volver a una URL absoluta de este origen (%j)', async (state, path) => {
    queryResults.set('auth:providers', { magicLink: false, google: true });
    setup(state);
    await userEvent.click(google()!);
    const { redirectTo } = googleSignIn.mock.calls[0]![0] as { redirectTo: string };
    expect(redirectTo).toBe(window.location.origin + path);
    expect(new URL(redirectTo).origin).toBe(window.location.origin);
  });

  it('traduce el límite de envíos', () => {
    expect(errorMessage({ error: 'RATE_LIMITED', retryAfterMs: 125_000 })).toContain('3 min');
    expect(errorMessage({ error: 'OTHER_ERROR' })).toContain('No pudimos enviar');
  });
});
