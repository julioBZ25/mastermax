import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStatusContext } from '../../auth/status';
import { routes } from '../../routes';
import { mutationMocks, queryArgs, queryResults, resetConvexMock } from '../../test/convexMock';
import { draftToArgs } from './MonsterEditor';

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
const own = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  type: 'Feérico',
  size: 'Pequeño',
  cr: '1/4',
  ac: 15,
  hp: 10,
  basedOnSrd: false,
  token,
  ...over,
});

beforeEach(() => {
  resetConvexMock();
  queryResults.set('profiles:me', { userId: 'u1', displayName: 'Ana', email: 'a@b.c' });
  queryResults.set('bestiary:list', {
    total: 2,
    max: 200,
    types: ['Feérico', 'Gigante'],
    items: [
      own('m1', 'Guerrero goblin', { basedOnSrd: true }),
      own('m2', 'Ogro tuerto', { type: 'Gigante', cr: '2' }),
    ],
  });
  queryResults.set('bestiary:srdList', {
    total: 2,
    types: ['Feérico'],
    items: [
      {
        id: 's1',
        name: 'Guerrero goblin',
        type: 'Feérico',
        cr: '1/4',
        ac: 15,
        hp: 10,
        token,
        copies: 1,
        copyId: 'm1',
      },
      {
        id: 's2',
        name: 'Lobo',
        type: 'Bestia',
        cr: '1/4',
        ac: 13,
        hp: 11,
        token,
        copies: 0,
        copyId: null,
      },
    ],
  });
});

describe('lista del bestiario', () => {
  it('muestra tarjetas con VD, CA y PV, y la etiqueta de copia del SRD', async () => {
    renderAt('/bestiario');
    expect(await screen.findByRole('heading', { name: 'Bestiario' })).toBeInTheDocument();
    const card = screen.getByText('Guerrero goblin').closest('li')!;
    expect(within(card).getByText('VD 1/4')).toBeInTheDocument();
    expect(within(card).getByText('CA 15')).toBeInTheDocument();
    expect(within(card).getByText('PV 10')).toBeInTheDocument();
    expect(within(card).getByText('Basado en SRD 5.2.1')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Editar Guerrero goblin' })).toHaveAttribute(
      'href',
      '/bestiario/m1/editar',
    );
    expect(within(card).getByRole('link', { name: 'Ver Guerrero goblin' })).toHaveAttribute(
      'href',
      '/bestiario/m1',
    );
    expect(screen.getByText(/Tienes 2 de 200/)).toBeInTheDocument();
  });

  it('envía la búsqueda, el tipo y el rango de VD al servidor', async () => {
    const user = userEvent.setup();
    renderAt('/bestiario');
    await screen.findByRole('heading', { name: 'Bestiario' });
    await user.type(screen.getByLabelText('Buscar'), 'ogro');
    expect(queryArgs.get('bestiary:list')).toMatchObject({ search: 'ogro' });
    await user.selectOptions(screen.getByLabelText('Tipo'), 'Gigante');
    expect(queryArgs.get('bestiary:list')).toMatchObject({ type: 'Gigante' });
    await user.selectOptions(screen.getByLabelText('Valor de desafío'), 'VD 2 a 4');
    expect(queryArgs.get('bestiary:list')).toMatchObject({ crMin: '2', crMax: '4' });
  });

  it('duplica y borra con confirmación', async () => {
    const user = userEvent.setup();
    renderAt('/bestiario');
    await screen.findByRole('heading', { name: 'Bestiario' });
    await user.click(screen.getByRole('button', { name: 'Duplicar Ogro tuerto' }));
    expect(mutationMocks.get('monsters:duplicate')).toHaveBeenCalledWith({ monsterId: 'm2' });
    await user.click(screen.getByRole('button', { name: 'Borrar Ogro tuerto' }));
    const dialog = screen.getByRole('dialog');
    expect(mutationMocks.get('monsters:remove')).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Borrar monstruo' }));
    expect(mutationMocks.get('monsters:remove')).toHaveBeenCalledWith({ monsterId: 'm2' });
  });

  it('"Añadir del SRD": avisa de lo que ya tienes y deja añadir otra copia', async () => {
    const user = userEvent.setup();
    renderAt('/bestiario');
    await screen.findByRole('heading', { name: 'Bestiario' });
    await user.click(screen.getByRole('button', { name: 'Añadir del SRD' }));
    const panel = screen.getByRole('region', { name: 'Añadir del SRD' });
    const have = within(panel).getByText('Guerrero goblin').closest('li')!;
    expect(within(have).getByText('Ya está en tu bestiario')).toBeInTheDocument();
    await user.click(
      within(have).getByRole('button', { name: 'Añadir otra copia de Guerrero goblin' }),
    );
    expect(mutationMocks.get('monsters:importSrd')).toHaveBeenLastCalledWith({ monsterId: 's1' });
    const fresh = within(panel).getByText('Lobo').closest('li')!;
    expect(within(fresh).queryByText('Ya está en tu bestiario')).not.toBeInTheDocument();
    await user.click(within(fresh).getByRole('button', { name: 'Añadir Lobo' }));
    expect(mutationMocks.get('monsters:importSrd')).toHaveBeenLastCalledWith({ monsterId: 's2' });
  });

  it('con 200 monstruos no deja crear ni importar más', async () => {
    const user = userEvent.setup();
    queryResults.set('bestiary:list', { total: 200, max: 200, types: [], items: [] });
    renderAt('/bestiario');
    await screen.findByRole('heading', { name: 'Bestiario' });
    expect(screen.getByText(/bestiario está lleno/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Nuevo monstruo/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Añadir del SRD' }));
    expect(screen.getByRole('button', { name: 'Añadir Lobo' })).toBeDisabled();
  });
});

describe('editor de monstruos', () => {
  it('crea un monstruo con los campos del formulario', async () => {
    const user = userEvent.setup();
    mutationMocks.set(
      'monsters:create',
      vi.fn(async () => 'm9'),
    );
    const router = renderAt('/bestiario/nuevo');
    expect(await screen.findByRole('heading', { name: 'Nuevo monstruo' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Nombre'), 'Gárgola menor');
    await user.type(screen.getByLabelText('Tipo'), 'Monstruosidad');
    await user.clear(screen.getByLabelText('Clase de armadura (CA)'));
    await user.type(screen.getByLabelText('Clase de armadura (CA)'), '14');
    await user.clear(screen.getByLabelText('Puntos de vida (PV)'));
    await user.type(screen.getByLabelText('Puntos de vida (PV)'), '30');
    await user.type(screen.getByLabelText('Fórmula de PV'), '4d8+8');
    expect(screen.getByText(/De 12 a 40/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Valor de desafío (VD)'), '1/2');
    await user.click(screen.getByRole('button', { name: 'Añadir acción' }));
    const action = screen.getByRole('group', { name: 'Acciones 1' });
    await user.type(within(action).getByLabelText('Nombre'), 'Garras');
    await user.type(within(action).getByLabelText('Bono de ataque'), '4');
    await user.type(within(action).getByLabelText('Dados de daño'), '1d6+2');
    await user.selectOptions(within(action).getByLabelText('Tipo de daño'), 'cortante');
    await user.click(screen.getByRole('button', { name: 'Crear monstruo' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/bestiario/m9'), {
      timeout: 10_000,
    });
    const args = mutationMocks.get('monsters:create')!.mock.calls[0]![0];
    expect(args).toMatchObject({
      name: 'Gárgola menor',
      type: 'Monstruosidad',
      ac: 14,
      hp: 30,
      hpFormula: '4d8+8',
      cr: '1/2',
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      actions: [{ name: 'Garras', bonus: 4, damage: '1d6+2', damageType: 'cortante' }],
      token: undefined,
    });
  }, 30_000);

  it('muestra el mensaje del servidor si la validación falla', async () => {
    const user = userEvent.setup();
    const { ConvexError } = await import('convex/values');
    mutationMocks.set(
      'monsters:create',
      vi.fn(async () => {
        throw new ConvexError('La CA debe ser un número entero entre 1 y 30.');
      }),
    );
    renderAt('/bestiario/nuevo');
    await screen.findByRole('heading', { name: 'Nuevo monstruo' });
    await user.type(screen.getByLabelText('Nombre'), 'X');
    await user.click(screen.getByRole('button', { name: 'Crear monstruo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('La CA debe ser un número entero');
  });

  it('al editar carga los datos, conserva lo que no se edita y envía los cambios', async () => {
    const user = userEvent.setup();
    queryResults.set('bestiary:get', {
      id: 'm1',
      name: 'Guerrero goblin',
      size: 'Pequeño',
      type: 'Feérico',
      alignment: 'caótico neutral',
      ac: 15,
      hp: 10,
      hpFormula: '3d6',
      speed: '9 m',
      abilities: { str: 8, dex: 15, con: 10, int: 10, wis: 8, cha: 8 },
      saves: { dex: 4 },
      skills: 'Sigilo +6',
      resist: [],
      vuln: [],
      immune: [],
      condImmune: [],
      senses: 'visión en la oscuridad 18 m',
      languages: 'común, goblin',
      cr: '1/4',
      xp: 50,
      traits: [],
      actions: [
        {
          name: 'Cimitarra',
          description: 'Ataque.',
          attackType: 'melee',
          bonus: 4,
          damage: '1d6+2',
          damageType: 'cortante',
          extraDamage: [{ damage: '1d4', damageType: 'cortante' }],
        },
      ],
      bonusActions: [],
      reactions: [],
      legendaryActions: [],
      legendaryIntro: null,
      basedOnSrd: true,
      token,
      tokenKind: 'pool',
    });
    const router = renderAt('/bestiario/m1/editar');
    expect(await screen.findByRole('heading', { name: 'Editar monstruo' })).toBeInTheDocument();
    expect(screen.getByText(/Basado en SRD 5.2.1/)).toBeInTheDocument();
    expect(screen.getAllByLabelText('Nombre')[0]!).toHaveValue('Guerrero goblin');
    expect(screen.getByLabelText('Salvación de Destreza')).toHaveValue(4);
    expect(screen.getByLabelText('Velocidad')).toHaveValue('30 pies');
    await user.clear(screen.getAllByLabelText('Nombre')[0]!);
    await user.type(screen.getAllByLabelText('Nombre')[0]!, 'Goblin veterano');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/bestiario/m1'));
    const args = mutationMocks.get('monsters:update')!.mock.calls[0]![0];
    expect(args).toMatchObject({
      monsterId: 'm1',
      name: 'Goblin veterano',
      // Lo que no se tocó se guarda como estaba, en metros.
      speed: '9 m',
      senses: 'visión en la oscuridad 18 m',
      saves: { dex: 4 },
      token: undefined,
      actions: [
        {
          name: 'Cimitarra',
          attackType: 'melee',
          extraDamage: [{ damage: '1d4', damageType: 'cortante' }],
        },
      ],
    });
  });

  const goblin = (damageType: string) => ({
    ...emptyLike(),
    id: 'm1',
    name: 'Goblin',
    type: 'Feérico',
    ac: 15,
    hp: 10,
    abilities: { str: 8, dex: 15, con: 10, int: 10, wis: 8, cha: 8 },
    resist: [],
    vuln: [],
    immune: [],
    condImmune: [],
    xp: 50,
    traits: [],
    actions: [{ name: 'Garras', description: '', damage: '1d6', damageType }],
    bonusActions: [],
    reactions: [],
    legendaryActions: [],
    legendaryIntro: null,
    basedOnSrd: false,
    token,
    tokenKind: 'pool',
  });
  const savedAction = () => mutationMocks.get('monsters:update')!.mock.calls[0]![0].actions[0];

  it('tipo de daño: "Otro…" con texto propio', async () => {
    const user = userEvent.setup();
    queryResults.set('bestiary:get', goblin(''));
    renderAt('/bestiario/m1/editar');
    const select = await screen.findByLabelText('Tipo de daño');
    expect(select).toHaveDisplayValue('Sin tipo');
    await user.selectOptions(select, 'Otro…');
    await user.type(screen.getByLabelText('Escribe el tipo de daño'), 'sombra');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(savedAction()).toMatchObject({ damageType: 'sombra' }));
  });

  it('tipo de daño: edita un valor propio ya guardado y puede quitarlo', async () => {
    const user = userEvent.setup();
    queryResults.set('bestiary:get', goblin('sombra'));
    renderAt('/bestiario/m1/editar');
    expect(await screen.findByLabelText('Tipo de daño')).toHaveDisplayValue('Otro…');
    expect(screen.getByLabelText('Escribe el tipo de daño')).toHaveValue('sombra');
    await user.selectOptions(screen.getByLabelText('Tipo de daño'), 'Sin tipo');
    expect(screen.queryByLabelText('Escribe el tipo de daño')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(savedAction()).not.toHaveProperty('damageType'));
  });

  it('tipo de daño: "Cortante" guardado selecciona "cortante"', async () => {
    queryResults.set('bestiary:get', goblin('Cortante'));
    renderAt('/bestiario/m1/editar');
    expect(await screen.findByLabelText('Tipo de daño')).toHaveValue('cortante');
    expect(screen.queryByLabelText('Escribe el tipo de daño')).not.toBeInTheDocument();
  });

  it('un monstruo ajeno o inexistente no se puede editar', async () => {
    queryResults.set('bestiary:get', null);
    renderAt('/bestiario/zzz/editar');
    expect(await screen.findByRole('alert')).toHaveTextContent('No encontramos este monstruo');
  });

  it('draftToArgs rechaza números mal escritos', () => {
    expect(() => draftToArgs({ ...emptyLike(), ac: 'abc' })).toThrow(/CA/);
  });
});

function emptyLike() {
  return {
    name: 'x',
    size: '',
    type: '',
    alignment: '',
    ac: '10',
    hp: '10',
    hpFormula: '',
    speed: '',
    cr: '0',
    xp: '',
    abilities: { str: '10', dex: '10', con: '10', int: '10', wis: '10', cha: '10' },
    saves: {},
    skills: '',
    senses: '',
    languages: '',
    resist: '',
    vuln: '',
    immune: '',
    condImmune: '',
    legendaryIntro: '',
    features: { traits: [], actions: [], bonusActions: [], reactions: [], legendaryActions: [] },
  };
}
