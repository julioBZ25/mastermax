import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStatusContext } from '../../auth/status';
import { routes } from '../../routes';
import { mutationMocks, queryArgs, queryResults, resetConvexMock } from '../../test/convexMock';

vi.mock('convex/react', async () => {
  const m = await import('../../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});
vi.mock('../../convex', () => ({ hasBackend: true }));
vi.mock('@convex-dev/auth/react', () => ({ useAuthActions: () => ({ signOut: vi.fn() }) }));

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthStatusContext.Provider value={{ isLoading: false, isAuthenticated: true }}>
      <RouterProvider router={router} />
    </AuthStatusContext.Provider>,
  );
  return router;
}

const token = { kind: 'pool', key: 'goblin', color: 'rojo' };
const inst = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  _id: id,
  kind: 'monster',
  name,
  hp: 10,
  ac: 15,
  acRevealed: false,
  hidden: false,
  monsterId: 'm1',
  hpFormula: '3d6',
  token,
  ...over,
});

function setEncounter(
  combatants: ReturnType<typeof inst>[],
  max = 25,
  over: { status?: string; round?: number; openSession?: { _id: string } | null } = {},
) {
  queryResults.set('encounters:get', {
    encounter: {
      _id: 'e1',
      name: 'Emboscada en la mina',
      status: over.status ?? 'prepared',
      round: over.round ?? 0,
      campaignId: 'k1',
    },
    campaign: { _id: 'k1', name: 'La Mina Perdida' },
    openSession: over.openSession === undefined ? { _id: 's1' } : over.openSession,
    max,
    combatants,
  });
}

beforeEach(() => {
  resetConvexMock();
  queryResults.set('profiles:me', { userId: 'u1', displayName: 'Ana', email: 'a@b.c' });
  queryResults.set('bestiary:picker', {
    total: 2,
    srdTotal: 330,
    items: [
      {
        id: 'm1',
        source: 'own',
        name: 'Guerrero goblin',
        type: 'Feérico',
        cr: '1/4',
        ac: 15,
        hp: 10,
        inBestiary: false,
        token,
      },
      {
        id: 's2',
        source: 'srd',
        name: 'Ogro',
        type: 'Gigante',
        cr: '2',
        ac: 11,
        hp: 68,
        inBestiary: false,
        token: { kind: 'pool', key: 'ogre', color: 'rojo' },
      },
    ],
  });
});

describe('constructor de encuentros', () => {
  it('muestra el estado, los grupos y las instancias con sus nombres', async () => {
    setEncounter([
      inst('c1', 'Guerrero goblin A'),
      inst('c2', 'Guerrero goblin B'),
      inst('c3', 'Ogro A', { monsterId: 'm2', hidden: true, hp: 68, ac: 11 }),
    ]);
    renderAt('/campanas/k1/encuentros/e1');
    expect(
      await screen.findByRole('heading', { name: 'Emboscada en la mina' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Preparado')).toBeInTheDocument();
    expect(screen.getByText('3 de 25 combatientes · 1 oculto')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Guerrero goblin' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Ogro' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre de Guerrero goblin B')).toHaveValue('Guerrero goblin B');
    expect(screen.getByRole('button', { name: 'Oculto: Ogro A' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Oculto: Guerrero goblin A' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(screen.getByRole('button', { name: 'Iniciar combate' })).toBeEnabled();
    expect(screen.queryByText(/Deja sitio/)).not.toBeInTheDocument();
  });

  it('pone los monstruos del encuentro antes del buscador y avisa si está vacío', async () => {
    setEncounter([]);
    renderAt('/campanas/k1/encuentros/e1');
    const monsters = await screen.findByRole('heading', { name: 'Monstruos del encuentro' });
    const picker = screen.getByRole('heading', { name: 'Añadir monstruos' });
    expect(
      monsters.compareDocumentPosition(picker) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText('Añade monstruos con el buscador de abajo.')).toBeInTheDocument();
  });

  it('sin búsqueda el selector solo ofrece el bestiario y avisa del SRD; con búsqueda, 12 y "Mostrar más"', async () => {
    const user = userEvent.setup();
    setEncounter([]);
    queryResults.set('bestiary:picker', {
      ...(queryResults.get('bestiary:picker') as object),
      total: 40,
    });
    renderAt('/campanas/k1/encuentros/e1');
    await screen.findByRole('heading', { name: 'Monstruos del encuentro' });
    expect(
      screen.getByText('Escribe para buscar también en el SRD (330 monstruos)'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mostrar más' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Buscar'), 'o');
    expect(queryArgs.get('bestiary:picker')).toEqual({ search: 'o', limit: 12 });
    expect(screen.queryByText(/Escribe para buscar/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mostrar más' }));
    expect(queryArgs.get('bestiary:picker')).toEqual({ search: 'o', limit: 24 });
  });

  it('con 19 monstruos todavía no avisa', async () => {
    setEncounter(Array.from({ length: 19 }, (_, i) => inst(`c${i}`, `Guerrero goblin ${i}`)));
    renderAt('/campanas/k1/encuentros/e1');
    await screen.findByRole('heading', { name: 'Emboscada en la mina' });
    expect(screen.queryByText(/Deja sitio para hasta 6 personajes/)).not.toBeInTheDocument();
  });

  it('con 20 monstruos sale el aviso', async () => {
    setEncounter(Array.from({ length: 20 }, (_, i) => inst(`c${i}`, `Guerrero goblin ${i}`)));
    renderAt('/campanas/k1/encuentros/e1');
    expect(await screen.findByText(/Deja sitio para hasta 6 personajes/)).toBeInTheDocument();
  });

  it('añade la cantidad elegida del bestiario o del SRD, y puede añadirlos ocultos', async () => {
    const user = userEvent.setup();
    setEncounter([]);
    const add = vi.fn(async () => ({
      monsterId: 'm2',
      imported: true,
      combatantIds: [],
      names: [],
    }));
    mutationMocks.set('encounters:addMonsters', add);
    renderAt('/campanas/k1/encuentros/e1');
    await screen.findByRole('heading', { name: 'Emboscada en la mina' });

    expect(queryArgs.get('bestiary:picker')).toEqual({ ownOnly: true, limit: 6 });
    await user.clear(screen.getByLabelText('Cantidad'));
    await user.type(screen.getByLabelText('Cantidad'), '4');
    await user.click(screen.getByRole('button', { name: 'Añadir Guerrero goblin' }));
    expect(add).toHaveBeenLastCalledWith({
      encounterId: 'e1',
      monsterId: 'm1',
      quantity: 4,
      hidden: false,
    });

    await user.clear(screen.getByLabelText('Cantidad'));
    await user.type(screen.getByLabelText('Cantidad'), '1');
    await user.click(screen.getByRole('switch', { name: 'Añadir como ocultos' }));
    await user.click(screen.getByRole('button', { name: 'Añadir Ogro (SRD)' }));
    expect(add).toHaveBeenLastCalledWith({
      encounterId: 'e1',
      monsterId: 's2',
      quantity: 1,
      hidden: true,
    });
    expect(await screen.findByText(/importado a tu bestiario/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Buscar'), 'ogro');
    expect(queryArgs.get('bestiary:picker')).toEqual({ search: 'ogro', limit: 12 });
  });

  it('muestra el error del servidor (por ejemplo el límite de 25)', async () => {
    const user = userEvent.setup();
    setEncounter([]);
    const { ConvexError } = await import('convex/values');
    mutationMocks.set(
      'encounters:addMonsters',
      vi.fn(async () => {
        throw new ConvexError('Solo caben 5 más: el máximo es 25 combatientes.');
      }),
    );
    renderAt('/campanas/k1/encuentros/e1');
    await screen.findByRole('heading', { name: 'Emboscada en la mina' });
    await user.click(screen.getByRole('button', { name: 'Añadir Guerrero goblin' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Solo caben 5 más');
  });

  it('oculta, revela la CA, tira los PV, edita y quita una instancia', async () => {
    const user = userEvent.setup();
    setEncounter([inst('c1', 'Guerrero goblin A'), inst('c2', 'Guerrero goblin B')]);
    renderAt('/campanas/k1/encuentros/e1');
    await screen.findByRole('heading', { name: 'Emboscada en la mina' });

    await user.click(screen.getByRole('button', { name: 'Oculto: Guerrero goblin A' }));
    expect(mutationMocks.get('encounters:setHidden')).toHaveBeenCalledWith({
      combatantId: 'c1',
      hidden: true,
    });
    await user.click(screen.getByRole('button', { name: 'CA revelada: Guerrero goblin B' }));
    expect(mutationMocks.get('encounters:revealAc')).toHaveBeenCalledWith({
      combatantId: 'c2',
      revealed: true,
    });
    await user.click(screen.getByRole('button', { name: 'Tirar PV de todos: Guerrero goblin' }));
    expect(mutationMocks.get('encounters:rollHp')).toHaveBeenLastCalledWith({
      encounterId: 'e1',
      monsterId: 'm1',
    });
    await user.click(screen.getByRole('button', { name: 'Tirar PV de Guerrero goblin B' }));
    expect(mutationMocks.get('encounters:rollHp')).toHaveBeenLastCalledWith({
      encounterId: 'e1',
      combatantId: 'c2',
    });

    const hp = screen.getByLabelText('PV de Guerrero goblin A');
    await user.clear(hp);
    await user.type(hp, '14');
    await user.tab();
    expect(mutationMocks.get('encounters:updateCombatant')).toHaveBeenLastCalledWith({
      combatantId: 'c1',
      hp: 14,
    });
    const nameInput = screen.getByLabelText('Nombre de Guerrero goblin B');
    await user.clear(nameInput);
    await user.type(nameInput, 'Snaga');
    await user.tab();
    expect(mutationMocks.get('encounters:updateCombatant')).toHaveBeenLastCalledWith({
      combatantId: 'c2',
      name: 'Snaga',
    });

    await user.click(screen.getByRole('button', { name: 'Quitar Guerrero goblin A' }));
    expect(mutationMocks.get('encounters:removeCombatant')).toHaveBeenCalledWith({
      combatantId: 'c1',
    });
  });

  it('renombra, duplica y borra con confirmación', async () => {
    const user = userEvent.setup();
    setEncounter([inst('c1', 'Guerrero goblin A')]);
    mutationMocks.set(
      'encounters:duplicate',
      vi.fn(async () => 'e2'),
    );
    const router = renderAt('/campanas/k1/encuentros/e1');
    await screen.findByRole('heading', { name: 'Emboscada en la mina' });

    const name = screen.getByLabelText('Nombre del encuentro');
    await user.clear(name);
    await user.type(name, 'Emboscada');
    await user.click(screen.getByRole('button', { name: 'Guardar nombre' }));
    expect(mutationMocks.get('encounters:rename')).toHaveBeenCalledWith({
      encounterId: 'e1',
      name: 'Emboscada',
    });

    await user.click(screen.getByRole('button', { name: /Duplicar/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/campanas/k1/encuentros/e2'));

    await user.click(screen.getByRole('button', { name: /^Borrar/ }));
    const dialog = screen.getByRole('dialog');
    expect(mutationMocks.get('encounters:remove')).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Borrar encuentro' }));
    expect(mutationMocks.get('encounters:remove')).toHaveBeenCalledWith({ encounterId: 'e1' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/campanas/k1'));
  });

  it('un encuentro que no es tuyo muestra "No encontramos este encuentro"', async () => {
    queryResults.set('encounters:get', null);
    renderAt('/campanas/k1/encuentros/e1');
    expect(await screen.findByRole('alert')).toHaveTextContent('No encontramos este encuentro');
  });
});

describe('iniciar y retomar el combate (T10)', () => {
  it('"Iniciar combate" llama a startCombat (con o sin agrupar) y abre la pantalla de combate', async () => {
    const user = userEvent.setup();
    setEncounter([inst('c1', 'Guerrero goblin A')]);
    const router = renderAt('/campanas/k1/encuentros/e1');
    await user.click(
      await screen.findByRole('switch', { name: 'Agrupar monstruos en una tirada' }),
    );
    await user.click(screen.getByRole('button', { name: 'Iniciar combate' }));
    await waitFor(() =>
      expect(mutationMocks.get('combat:startCombat')).toHaveBeenCalledWith({
        encounterId: 'e1',
        groupMonsters: true,
      }),
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/campanas/k1/encuentros/e1/combate'),
    );
  });

  it('sin sesión abierta el botón está desactivado y lo explica', async () => {
    setEncounter([inst('c1', 'Guerrero goblin A')], 25, { openSession: null });
    renderAt('/campanas/k1/encuentros/e1');
    const button = await screen.findByRole('button', { name: 'Iniciar combate' });
    expect(button).toBeDisabled();
    expect(screen.getByText(/hay que abrir una sesión/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir sesión en la campaña' })).toHaveAttribute(
      'href',
      '/campanas/k1',
    );
  });

  it('un error del servidor al iniciar se muestra y no navega', async () => {
    const user = userEvent.setup();
    setEncounter([inst('c1', 'Guerrero goblin A')]);
    renderAt('/campanas/k1/encuentros/e1');
    const button = await screen.findByRole('button', { name: 'Iniciar combate' });
    // Se crea el mock antes de pulsar.
    await user.click(screen.getByRole('switch', { name: 'Agrupar monstruos en una tirada' }));
    mutationMocks
      .get('combat:startCombat')
      ?.mockRejectedValueOnce(new Error('Ya hay un combate en curso en esta campaña.'));
    await user.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay un combate en curso');
  });

  it('un encuentro en combate ofrece "Ir al combate"; uno terminado, volver a la campaña', async () => {
    setEncounter([inst('c1', 'Guerrero goblin A')], 25, { status: 'active', round: 2 });
    const first = renderAt('/campanas/k1/encuentros/e1');
    expect(await screen.findByText('En combate')).toBeInTheDocument();
    expect(screen.getByText('El combate sigue en la ronda 2.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir al combate' })).toHaveAttribute(
      'href',
      '/campanas/k1/encuentros/e1/combate',
    );
    void first;
  });

  it('un encuentro terminado muestra que terminó', async () => {
    setEncounter([inst('c1', 'Guerrero goblin A')], 25, { status: 'ended', round: 3 });
    renderAt('/campanas/k1/encuentros/e1');
    expect(await screen.findByText('Terminado')).toBeInTheDocument();
    expect(screen.getByText(/El combate terminó en la ronda 3/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Iniciar combate' })).not.toBeInTheDocument();
  });
});
