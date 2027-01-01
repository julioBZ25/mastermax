import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRESENCE_WINDOW_MS, isConnected, normalizeCode } from '../../../convex/rules/codes';
import { AuthStatusContext } from '../../auth/status';
import { routes } from '../../routes';
import { mutationMocks, queryResults, resetConvexMock } from '../../test/convexMock';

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

beforeEach(() => {
  resetConvexMock();
  queryResults.set('profiles:me', { userId: 'u1', displayName: 'Ana', email: 'a@b.c' });
  queryResults.set('characters:listMine', []);
  queryResults.set('campaigns:listMine', []);
  // Sin descanso abierto ni resultado pendiente.
  queryResults.set('rests:current', { role: 'player', open: null, last: null });
});

describe('códigos y presencia', () => {
  it('normaliza: mayúsculas, sin espacios ni guiones', () => {
    expect(normalizeCode(' ab-c d3 ')).toBe('ABCD3');
    expect(normalizeCode('x7k-m2p')).toBe('X7KM2P');
  });

  it('conectado = visto hace menos de 45 s', () => {
    const now = 1_000_000;
    expect(PRESENCE_WINDOW_MS).toBe(45_000);
    expect(isConnected(now - 44_999, now)).toBe(true);
    expect(isConnected(now - 45_000, now)).toBe(false);
    expect(isConnected(now - 120_000, now)).toBe(false);
    expect(isConnected(null, now)).toBe(false);
    expect(isConnected(undefined, now)).toBe(false);
  });
});

const preview = (over: Record<string, unknown> = {}) => ({
  sessionId: 's1',
  campaignId: 'k1',
  campaignName: 'La Mina Perdida',
  role: null,
  full: false,
  linkedCharacterIds: [],
  takenCharacterIds: [],
  myCharacterId: null,
  ...over,
});

const hero = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  _id: id,
  name,
  species: 'Enano',
  classes: [{ name: 'Guerrero', level: 3 }],
  level: 3,
  status: 'complete',
  token: { kind: 'pool', key: 'fighter', color: 'azul' },
  ...over,
});

describe('/unirse', () => {
  it('prefill con ?codigo= y normaliza el código antes de consultar', async () => {
    queryResults.set('sessions:previewByCode', null);
    renderAt('/unirse?codigo=ab3-xk7');
    expect(screen.getByLabelText(/Escribe el código/)).toHaveValue('ab3-xk7');
    expect(await screen.findByText(/No encontramos una sesión abierta/)).toBeInTheDocument();
  });

  it('un código con caracteres ambiguos se rechaza sin consultar', async () => {
    const user = userEvent.setup();
    renderAt('/unirse');
    await user.type(screen.getByLabelText(/Escribe el código/), 'ABC0O1');
    expect(screen.getByRole('alert')).toHaveTextContent('Ese código no es válido');
  });

  it('si no es miembro: "Unirte a la campaña «X»" y confirma con un botón', async () => {
    const user = userEvent.setup();
    queryResults.set('sessions:previewByCode', preview());
    renderAt('/unirse?codigo=ABC234');
    expect(
      await screen.findByRole('heading', { name: 'Unirte a la campaña «La Mina Perdida»' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unirme a la campaña' }));
    expect(mutationMocks.get('sessions:joinCampaign')).toHaveBeenCalledWith({ code: 'ABC234' });
  });

  it('campaña llena: avisa y no ofrece unirse', async () => {
    queryResults.set('sessions:previewByCode', preview({ full: true }));
    renderAt('/unirse?codigo=ABC234');
    expect(await screen.findByRole('alert')).toHaveTextContent('máximo de jugadores');
    expect(screen.queryByRole('button', { name: 'Unirme a la campaña' })).not.toBeInTheDocument();
  });

  it('el Master no puede entrar como jugador', async () => {
    queryResults.set('sessions:previewByCode', preview({ role: 'master' }));
    renderAt('/unirse?codigo=ABC234');
    expect(await screen.findByText(/no puedes entrar como jugador/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a la sesión' })).toHaveAttribute(
      'href',
      '/sesion/s1',
    );
  });

  it('jugador: elige personaje (los no vinculados se vinculan al elegirlos) y va al lobby', async () => {
    const user = userEvent.setup();
    queryResults.set(
      'sessions:previewByCode',
      preview({ role: 'player', linkedCharacterIds: ['c1'], takenCharacterIds: ['c3'] }),
    );
    queryResults.set('characters:listMine', [
      hero('c1', 'Thorek'),
      hero('c2', 'Lyra'),
      hero('c3', 'Ocupado'),
      hero('c4', 'Borrador', { status: 'draft' }),
    ]);
    mutationMocks.set(
      'sessions:join',
      vi.fn(async () => 's1'),
    );
    const router = renderAt('/unirse?codigo=ABC234');
    expect(await screen.findByRole('button', { name: /Thorek/ })).toHaveTextContent(
      'Vinculado a la campaña',
    );
    expect(screen.getByRole('button', { name: /Lyra/ })).toHaveTextContent(
      'Se vinculará a la campaña al elegirlo',
    );
    expect(screen.getByRole('button', { name: /Ocupado/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Borrador/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Lyra/ }));
    expect(mutationMocks.get('sessions:join')).toHaveBeenCalledWith({
      code: 'ABC234',
      characterId: 'c2',
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/sesion/s1'));
  });

  it('sin personajes completos pide terminar uno', async () => {
    queryResults.set('sessions:previewByCode', preview({ role: 'player' }));
    queryResults.set('characters:listMine', [hero('c4', 'Borrador', { status: 'draft' })]);
    renderAt('/unirse?codigo=ABC234');
    expect(await screen.findByText(/Solo tienes borradores/)).toBeInTheDocument();
  });
});

describe('/unirse/campana/:codigo', () => {
  it('invitación válida: confirmar y entrar a la campaña', async () => {
    const user = userEvent.setup();
    queryResults.set('campaigns:previewInvite', { campaignId: 'k1', name: 'Mesa', state: 'ok' });
    mutationMocks.set(
      'campaigns:joinByInvite',
      vi.fn(async () => 'k1'),
    );
    queryResults.set('campaigns:get', null);
    const router = renderAt('/unirse/campana/ABCD2345');
    await user.click(await screen.findByRole('button', { name: 'Unirme a la campaña' }));
    expect(mutationMocks.get('campaigns:joinByInvite')).toHaveBeenCalledWith({ code: 'ABCD2345' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/campanas/k1'));
  });

  it.each([
    [null, /no existe o ya no sirve/],
    [{ campaignId: 'k1', name: 'Mesa', state: 'master' }, /Eres el Master/],
    [{ campaignId: 'k1', name: 'Mesa', state: 'member' }, /Ya estás en la campaña/],
    [{ campaignId: 'k1', name: 'Mesa', state: 'full' }, /máximo de jugadores/],
  ])('estado %j', async (value, text) => {
    queryResults.set('campaigns:previewInvite', value);
    renderAt('/unirse/campana/ABCD2345');
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

const lobby = (over: Record<string, unknown> = {}) => ({
  _id: 's1',
  campaignId: 'k1',
  campaignName: 'La Mina Perdida',
  role: 'player',
  status: 'open',
  code: null,
  masterName: 'Marta',
  masterLastSeen: Date.now(),
  viewerInSession: true,
  players: [
    {
      userId: 'u1',
      playerName: 'Ana',
      characterName: 'Thorek',
      characterId: 'c1',
      token: { kind: 'pool', key: 'fighter', color: 'azul' },
      lastSeen: Date.now(),
      isMe: true,
    },
    {
      userId: 'u2',
      playerName: 'Beto',
      characterName: 'Lyra',
      characterId: 'c2',
      token: null,
      lastSeen: Date.now() - 5 * 60_000,
      isMe: false,
    },
  ],
  ...over,
});

describe('lobby', () => {
  afterEach(() => vi.useRealTimers());

  it('jugador: "Esperando al Master…", lista con puntos verdes y "Salir de la sesión"', async () => {
    queryResults.set('sessions:get', lobby());
    renderAt('/sesion/s1');
    expect(await screen.findByText('Esperando al Master…')).toBeInTheDocument();
    const items = screen.getAllByRole('listitem');
    expect(within(items[0]!).getByRole('img', { name: 'Marta: conectado' })).toBeInTheDocument();
    expect(within(items[1]!).getByText('Thorek')).toBeInTheDocument();
    expect(within(items[1]!).getByRole('img', { name: 'Ana: conectado' })).toBeInTheDocument();
    expect(within(items[2]!).getByText('Lyra')).toBeInTheDocument();
    expect(within(items[2]!).getByRole('img', { name: 'Beto: sin conexión' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salir de la sesión' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument();
  });

  it('el punto pasa a gris cuando el reloj avanza más de 45 s sin latido', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    queryResults.set('sessions:get', lobby({ masterLastSeen: Date.now() }));
    renderAt('/sesion/s1');
    expect(await screen.findByRole('img', { name: 'Ana: conectado' })).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(PRESENCE_WINDOW_MS + 6000);
    });
    expect(screen.getByRole('img', { name: 'Ana: sin conexión' })).toBeInTheDocument();
  });

  it('envía latido al entrar y cada 20 s', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    queryResults.set('sessions:get', lobby());
    renderAt('/sesion/s1');
    await screen.findByText('Esperando al Master…');
    const beat = () => mutationMocks.get('sessions:heartbeat')!;
    expect(beat()).toHaveBeenCalledTimes(1);
    expect(beat()).toHaveBeenCalledWith({ sessionId: 's1' });
    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });
    expect(beat()).toHaveBeenCalledTimes(2);
    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });
    expect(beat()).toHaveBeenCalledTimes(3);
  });

  it('latido al volver a ver la pestaña', async () => {
    queryResults.set('sessions:get', lobby());
    renderAt('/sesion/s1');
    await screen.findByText('Esperando al Master…');
    const beat = mutationMocks.get('sessions:heartbeat')!;
    const before = beat.mock.calls.length;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(beat.mock.calls.length).toBe(before + 1);
  });

  it('latido al recuperar la red, y no apila latidos mientras uno sigue en vuelo', async () => {
    queryResults.set('sessions:get', lobby());
    renderAt('/sesion/s1');
    await screen.findByText('Esperando al Master…');
    const beat = mutationMocks.get('sessions:heartbeat')!;
    await act(async () => {});
    const before = beat.mock.calls.length;
    window.dispatchEvent(new Event('online'));
    expect(beat.mock.calls.length).toBe(before + 1);
    await act(async () => {});
    // Sin red la mutation queda en cola (no se resuelve): otro aviso no envía otro latido.
    beat.mockImplementationOnce(() => new Promise(() => {}));
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    const pending = beat.mock.calls.length;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('online'));
    expect(beat.mock.calls.length).toBe(pending);
  });

  it('sesión cerrada: "La sesión terminó" y sin latido', async () => {
    queryResults.set('sessions:get', lobby({ status: 'closed' }));
    renderAt('/sesion/s1');
    expect(await screen.findByRole('heading', { name: 'La sesión terminó' })).toBeInTheDocument();
    expect(mutationMocks.get('sessions:heartbeat')?.mock.calls ?? []).toHaveLength(0);
  });

  it('Master: código grande, QR, "Cerrar sesión" con confirmación', async () => {
    const user = userEvent.setup();
    queryResults.set('sessions:get', lobby({ role: 'master', code: 'K7M2PX', players: [] }));
    renderAt('/sesion/s1');
    expect(await screen.findByText('K7M2PX')).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: /Código QR.*K7M2PX/ })).toBeInTheDocument();
    expect(screen.getByText('Aún no ha entrado ningún jugador.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar sesión' }));
    expect(mutationMocks.get('sessions:close')).toHaveBeenCalledWith({ sessionId: 's1' });
  });

  it('jugador que salió ve "No estás en esta sesión"', async () => {
    queryResults.set('sessions:get', lobby({ viewerInSession: false }));
    renderAt('/sesion/s1');
    expect(
      await screen.findByRole('heading', { name: 'No estás en esta sesión' }),
    ).toBeInTheDocument();
    expect(mutationMocks.get('sessions:heartbeat')?.mock.calls ?? []).toHaveLength(0);
  });

  it('una sesión inexistente muestra un aviso', async () => {
    queryResults.set('sessions:get', null);
    renderAt('/sesion/zzz');
    expect(await screen.findByRole('alert')).toHaveTextContent('No encontramos esta sesión');
  });
});

const campaign = (over: Record<string, unknown> = {}) => ({
  _id: 'k1',
  name: 'La Mina Perdida',
  role: 'master',
  showMonsterAc: false,
  imageUrl: null,
  inviteCode: 'ABCD2345',
  maxPlayers: 6,
  members: [
    { userId: 'm', name: 'Marta', role: 'master', isMe: true },
    { userId: 'u1', name: 'Ana', role: 'player', isMe: false },
  ],
  characters: [
    {
      _id: 'c1',
      name: 'Thorek',
      species: 'Enano',
      classes: [{ name: 'Guerrero', level: 3 }],
      level: 3,
      token: null,
      ownerId: 'u1',
      ownerName: 'Ana',
      isMine: false,
    },
  ],
  openSession: null,
  ...over,
});

describe('Inicio: campañas', () => {
  it('tarjetas con rol y "Sesión abierta", y botón "Nueva campaña"', async () => {
    queryResults.set('campaigns:listMine', [
      { _id: 'k1', name: 'La Mina', role: 'master', imageUrl: null, hasOpenSession: true },
      { _id: 'k2', name: 'Otra', role: 'player', imageUrl: null, hasOpenSession: false },
    ]);
    const router = renderAt('/');
    const mina = screen.getByRole('link', { name: /La Mina/ });
    expect(mina).toHaveAttribute('href', '/campanas/k1');
    expect(within(mina).getByText('Master')).toBeInTheDocument();
    expect(within(mina).getByText('Sesión abierta')).toBeInTheDocument();
    const otra = screen.getByRole('link', { name: /Otra/ });
    expect(within(otra).getByText('Jugador')).toBeInTheDocument();
    expect(within(otra).queryByText('Sesión abierta')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Nueva campaña' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/campanas/nueva'));
  });
});

describe('Campaña', () => {
  it('Master: código, copiar enlace, jugadores, personajes, secciones pendientes y abrir sesión', async () => {
    const user = userEvent.setup();
    queryResults.set('campaigns:get', campaign());
    mutationMocks.set(
      'sessions:open',
      vi.fn(async () => 's9'),
    );
    queryResults.set('bestiary:count', { total: 12, max: 200 });
    queryResults.set('encounters:listForCampaign', [
      {
        _id: 'e1',
        name: 'Emboscada en la mina',
        status: 'prepared',
        monsterCount: 5,
        hiddenCount: 1,
        combatantCount: 5,
      },
    ]);
    const router = renderAt('/campanas/k1');
    expect(await screen.findByRole('heading', { name: 'La Mina Perdida' })).toBeInTheDocument();
    expect(screen.getByLabelText('Código de invitación')).toHaveTextContent('ABCD2345');
    expect(screen.getByText(/\/unirse\/campana\/ABCD2345/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Jugadores (1/6)' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Thorek/ })).toHaveAttribute('href', '/personajes/c1');
    // T07: el bestiario y los encuentros ya no son marcadores de posición.
    const bestiary = screen.getByRole('heading', { name: 'Bestiario' }).closest('section')!;
    expect(
      within(bestiary).getByText('12 de 200 monstruos. Sirve en todas tus campañas.'),
    ).toBeInTheDocument();
    expect(within(bestiary).getByRole('link', { name: 'Abrir el bestiario' })).toHaveAttribute(
      'href',
      '/bestiario',
    );
    const encounters = screen.getByRole('heading', { name: 'Encuentros' }).closest('section')!;
    expect(within(encounters).getByRole('link', { name: /Emboscada en la mina/ })).toHaveAttribute(
      'href',
      '/campanas/k1/encuentros/e1',
    );
    expect(within(encounters).getByText('Preparado')).toBeInTheDocument();
    expect(within(encounters).getByText('5 monstruos · 1 oculto')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir sesión' }));
    expect(mutationMocks.get('sessions:open')).toHaveBeenCalledWith({ campaignId: 'k1' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/sesion/s9'));
  });

  it('Master: con sesión abierta ofrece "Ir a la sesión"', async () => {
    queryResults.set(
      'campaigns:get',
      campaign({ openSession: { _id: 's1', code: 'K7M2PX', joined: true } }),
    );
    renderAt('/campanas/k1');
    expect(await screen.findByRole('link', { name: 'Ir a la sesión' })).toHaveAttribute(
      'href',
      '/sesion/s1',
    );
    expect(screen.queryByRole('button', { name: 'Abrir sesión' })).not.toBeInTheDocument();
  });

  it('Master: regenerar el código y quitar un jugador piden confirmación', async () => {
    const user = userEvent.setup();
    queryResults.set('campaigns:get', campaign());
    renderAt('/campanas/k1');
    await user.click(await screen.findByRole('button', { name: 'Generar código nuevo' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Generar código' }),
    );
    expect(mutationMocks.get('campaigns:regenerateInviteCode')).toHaveBeenCalledWith({
      campaignId: 'k1',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Quitar a Ana' }));
    expect(mutationMocks.get('campaigns:removeMember')?.mock.calls ?? []).toHaveLength(0);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Quitar jugador' }),
    );
    expect(mutationMocks.get('campaigns:removeMember')).toHaveBeenCalledWith({
      campaignId: 'k1',
      userId: 'u1',
    });
  });

  it('Master: ajuste "Mostrar CA de monstruos" y borrar campaña con confirmación', async () => {
    const user = userEvent.setup();
    queryResults.set('campaigns:get', campaign());
    const router = renderAt('/campanas/k1');
    await user.click(await screen.findByRole('switch', { name: /Mostrar CA de monstruos/ }));
    expect(mutationMocks.get('campaigns:setShowMonsterAc')).toHaveBeenCalledWith({
      campaignId: 'k1',
      value: true,
    });
    await user.click(screen.getByRole('button', { name: 'Borrar campaña' }));
    expect(mutationMocks.get('campaigns:remove')?.mock.calls ?? []).toHaveLength(0);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Borrar campaña' }),
    );
    expect(mutationMocks.get('campaigns:remove')).toHaveBeenCalledWith({ campaignId: 'k1' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('Jugador: vincula y desvincula, ve personajes ajenos y puede salir', async () => {
    const user = userEvent.setup();
    queryResults.set(
      'campaigns:get',
      campaign({
        role: 'player',
        inviteCode: null,
        openSession: { _id: 's1', code: 'K7M2PX', joined: false },
        characters: [
          { ...campaign().characters[0], _id: 'c9', name: 'Lyra', isMine: true },
          { ...campaign().characters[0], _id: 'c1', name: 'Thorek', ownerName: 'Beto' },
        ],
      }),
    );
    queryResults.set('characters:listMine', [
      hero('c9', 'Lyra'),
      hero('c2', 'Mara'),
      hero('c4', 'Borrador', { status: 'draft' }),
    ]);
    const router = renderAt('/campanas/k1');
    expect(await screen.findByRole('link', { name: 'Entrar a la sesión' })).toHaveAttribute(
      'href',
      '/unirse?codigo=K7M2PX',
    );
    expect(screen.queryByLabelText('Código de invitación')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir sesión' })).not.toBeInTheDocument();
    expect(screen.getByText(/de Beto/)).toBeInTheDocument();
    expect(screen.getByText(/Los borradores no se pueden vincular/)).toBeInTheDocument();
    // Solo los completos y aún sin vincular se ofrecen.
    expect(screen.getByRole('button', { name: 'Vincular a Mara' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vincular a Borrador' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Vincular a Mara' }));
    expect(mutationMocks.get('campaigns:linkCharacter')).toHaveBeenCalledWith({
      campaignId: 'k1',
      characterId: 'c2',
    });
    await user.click(screen.getByRole('button', { name: 'Desvincular a Lyra' }));
    expect(mutationMocks.get('campaigns:unlinkCharacter')).toHaveBeenCalledWith({
      campaignId: 'k1',
      characterId: 'c9',
    });

    await user.click(screen.getByRole('button', { name: 'Salir de la campaña' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Salir de la campaña' }),
    );
    expect(mutationMocks.get('campaigns:leave')).toHaveBeenCalledWith({ campaignId: 'k1' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('una campaña ajena o inexistente muestra un aviso', async () => {
    queryResults.set('campaigns:get', null);
    renderAt('/campanas/zzz');
    expect(await screen.findByRole('alert')).toHaveTextContent('No encontramos esta campaña');
  });

  it('Nueva campaña: valida el nombre y crea', async () => {
    const user = userEvent.setup();
    mutationMocks.set(
      'campaigns:create',
      vi.fn(async () => 'k7'),
    );
    queryResults.set('campaigns:get', null);
    const router = renderAt('/campanas/nueva');
    await user.click(screen.getByRole('button', { name: 'Crear campaña' }));
    expect(screen.getByRole('alert')).toHaveTextContent('entre 1 y 60');
    expect(mutationMocks.get('campaigns:create')?.mock.calls ?? []).toHaveLength(0);
    await user.type(screen.getByLabelText('Nombre de la campaña'), '  La Mina  ');
    await user.click(screen.getByRole('button', { name: 'Crear campaña' }));
    expect(mutationMocks.get('campaigns:create')).toHaveBeenCalledWith({
      name: 'La Mina',
      image: undefined,
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/campanas/k7'));
  });
});
