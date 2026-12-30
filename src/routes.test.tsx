import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStatusContext, type AuthStatus } from './auth/status';
import { routes } from './routes';
import { queryResults, resetConvexMock } from './test/convexMock';

vi.mock('convex/react', async () => {
  const m = await import('./test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});
vi.mock('./convex', () => ({ hasBackend: true }));
vi.mock('@convex-dev/auth/react', () => ({ useAuthActions: () => ({ signOut: vi.fn() }) }));
vi.mock('@convex-dev/auth/methods/email-magic-link/react', () => ({
  useSendEmailMagicLink: () => ({ sendMagicLink: vi.fn(), pending: false }),
  useSignInWithEmailMagicLink: () => ({ status: 'loading' }),
}));
const googleSignIn = vi.fn();
vi.mock('@convex-dev/auth/methods/google/react', () => ({
  useSignInWithGoogle: () => ({ signIn: googleSignIn }),
  useOauth: () => ({ flowError: null }),
}));

const SIGNED_OUT: AuthStatus = { isLoading: false, isAuthenticated: false };
const SIGNED_IN: AuthStatus = { isLoading: false, isAuthenticated: true };

function renderAt(path: string, auth: AuthStatus) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthStatusContext.Provider value={auth}>
      <RouterProvider router={router} />
    </AuthStatusContext.Provider>,
  );
  return router;
}

function pathOf(router: ReturnType<typeof createMemoryRouter>) {
  return router.state.location.pathname;
}

beforeEach(() => {
  resetConvexMock();
  queryResults.set('auth:providers', { magicLink: true, google: false });
  queryResults.set('profiles:me', { userId: 'u1', displayName: 'Ana', email: 'ana@example.com' });
  queryResults.set('characters:listMine', []);
  queryResults.set('campaigns:listMine', []);
});

describe('guardas de ruta', () => {
  it('sin sesión, / lleva a /acceso', () => {
    const router = renderAt('/', SIGNED_OUT);
    expect(pathOf(router)).toBe('/acceso');
    expect(screen.getByRole('heading', { name: 'Acceso' })).toBeInTheDocument();
  });

  it.each([
    '/ajustes',
    '/unirse',
    '/unirse/campana/ABCD2345',
    '/campanas/nueva',
    '/campanas/k1',
    '/catalogo',
    '/catalogo/conjuros/nuevo',
  ])('sin sesión, %s lleva a /acceso', (path) => {
    const router = renderAt(path, SIGNED_OUT);
    expect(pathOf(router)).toBe('/acceso');
  });

  it('sin sesión, /sesion/:id (carga bajo demanda) lleva a /acceso', async () => {
    const router = renderAt('/sesion/s1', SIGNED_OUT);
    await waitFor(() => expect(pathOf(router)).toBe('/acceso'));
  });

  it('con sesión, /acceso lleva a /', () => {
    const router = renderAt('/acceso', SIGNED_IN);
    expect(pathOf(router)).toBe('/');
    expect(screen.getByRole('heading', { level: 1, name: 'MasterMax' })).toBeInTheDocument();
  });

  it('mientras carga la sesión no redirige', () => {
    const router = renderAt('/ajustes', { isLoading: true, isAuthenticated: false });
    expect(pathOf(router)).toBe('/ajustes');
    expect(screen.getByRole('status')).toHaveTextContent('Cargando');
  });

  it('la página del enlace del correo es accesible sin sesión', () => {
    const router = renderAt('/acceso/enlace?code=abc', SIGNED_OUT);
    expect(pathOf(router)).toBe('/acceso/enlace');
    expect(screen.getByRole('status')).toHaveTextContent('Entrando');
  });

  it('el enlace sin código muestra un error y ofrece pedir otro', () => {
    renderAt('/acceso/enlace', SIGNED_OUT);
    expect(screen.getByRole('alert')).toHaveTextContent('Falta el código');
    expect(screen.getByRole('link', { name: 'Pedir otro enlace' })).toHaveAttribute(
      'href',
      '/acceso',
    );
  });
});

describe('invitación sin sesión', () => {
  it.each([
    ['/unirse/campana/ABCD2345', '/unirse/campana/ABCD2345'],
    ['/unirse?codigo=ABC234', '/unirse?codigo=ABC234'],
    // Vuelta de Google cancelada: se conserva el destino, sin los parámetros del flujo.
    ['/unirse?codigo=ABC234&convexAuthError=access_denied', '/unirse?codigo=ABC234'],
  ])('%s: Google devuelve a la invitación', async (path, expected) => {
    queryResults.set('auth:providers', { magicLink: false, google: true });
    googleSignIn.mockReset();
    googleSignIn.mockResolvedValue({ status: 'redirect' });
    const router = renderAt(path, SIGNED_OUT);
    expect(pathOf(router)).toBe('/acceso');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }));
    expect(googleSignIn).toHaveBeenCalledWith({
      redirectTo: window.location.origin + expected,
    });
  });
});

describe('Inicio', () => {
  it('muestra secciones vacías, Ajustes y "Unirse a una sesión"', () => {
    renderAt('/', SIGNED_IN);
    expect(screen.getByRole('heading', { level: 2, name: 'Mis personajes' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Mis campañas' })).toBeInTheDocument();
    expect(screen.getByText(/Aún no tienes personajes/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nuevo personaje' })).toHaveAttribute(
      'href',
      '/personajes/nuevo',
    );
    expect(screen.getByText(/Aún no estás en ninguna campaña/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ajustes' })).toHaveAttribute('href', '/ajustes');
    expect(screen.getByText('Compatible con la quinta edición')).toBeInTheDocument();
    expect(screen.getByText('Hola, Ana.')).toBeInTheDocument();
  });

  it('lista personajes y campañas reales', () => {
    queryResults.set('characters:listMine', [
      {
        _id: 'c1',
        name: 'Thorek',
        species: 'Enano',
        classes: [{ name: 'Guerrero', level: 3 }],
        level: 3,
        status: 'complete',
        token: null,
      },
    ]);
    queryResults.set('campaigns:listMine', [
      { _id: 'k1', name: 'La Mesa', role: 'master', imageUrl: null, hasOpenSession: false },
    ]);
    renderAt('/', SIGNED_IN);
    expect(screen.getByText('Thorek')).toBeInTheDocument();
    expect(screen.getByText('Enano · Guerrero · Nivel 3')).toBeInTheDocument();
    expect(screen.getByText('La Mesa')).toBeInTheDocument();
    expect(screen.getByText('Master')).toBeInTheDocument();
  });

  it('"Unirse a una sesión" lleva a la pantalla del código', async () => {
    const router = renderAt('/', SIGNED_IN);
    screen.getByRole('link', { name: 'Unirse a una sesión' }).click();
    await screen.findByLabelText(/Escribe el código/);
    expect(pathOf(router)).toBe('/unirse');
  });
});

describe('rutas', () => {
  it('una ruta desconocida muestra la página 404', () => {
    renderAt('/no-existe', SIGNED_OUT);
    expect(screen.getByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/');
  });
});
