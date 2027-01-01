import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameScreenMark } from '../../content/gameScreen';
import { queryResults, resetConvexMock } from '../../test/convexMock';
import { Lobby } from './Lobby';

vi.mock('convex/react', async () => {
  const m = await import('../../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});
// Las pantallas del jugador tienen sus propios tests: aquí solo se comprueba cuál sale.
vi.mock('../../rest/PlayerRest', () => ({ PlayerRest: () => <p>pantalla jugador</p> }));
vi.mock('../../combat/player/PlayerCombat', () => ({ PlayerCombat: () => <p>combate</p> }));

const session = (role: 'master' | 'player', over: object = {}) => ({
  _id: 's1',
  campaignId: 'c1',
  campaignName: 'Mesa',
  role,
  status: 'open',
  viewerInSession: true,
  code: 'ABC234',
  masterName: 'Ana',
  masterLastSeen: null,
  players: [],
  ...over,
});

const results = [{ name: 'Lyra', skipped: false, atMax: true, changes: [] }];
const last = { restId: 'r1', kind: 'short', results };
const masterRests = (over: object = {}) => ({
  role: 'master',
  combatActive: false,
  party: [],
  open: null,
  last: null,
  ...over,
});
const playerRests = (over: object = {}) => ({ role: 'player', open: null, last: null, ...over });
const openRest = { restId: 'r1', kind: 'short', participants: [] };

const tree = () => (
  <MemoryRouter initialEntries={['/sesion/s1']}>
    <Routes>
      <Route path="/sesion/:id" element={<Lobby />} />
    </Routes>
  </MemoryRouter>
);

/** Devuelve cómo volver a pintar tras cambiar una respuesta. */
function setup() {
  const view = render(tree());
  return () => view.rerender(tree());
}

const lobby = () => screen.queryByRole('heading', { name: 'En la mesa' });

beforeEach(() => {
  resetConvexMock();
  localStorage.clear();
  queryResults.set('encounters:listForCampaign', []);
});

describe('Lobby con descansos', () => {
  it('sin saber si hay descanso no pinta el lobby', () => {
    queryResults.set('sessions:get', session('player'));
    setup();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando…');
    expect(lobby()).not.toBeInTheDocument();
  });

  it('el Master ve el recuadro en el lobby y, con descanso, su pantalla', () => {
    queryResults.set('sessions:get', session('master'));
    queryResults.set('rests:current', masterRests());
    const update = setup();
    expect(screen.getByRole('heading', { name: 'Descanso' })).toBeInTheDocument();
    queryResults.set('rests:current', masterRests({ open: openRest }));
    update();
    expect(screen.getByRole('button', { name: 'Terminar descanso' })).toBeInTheDocument();
    expect(lobby()).not.toBeInTheDocument();
    expect(useGameScreenMark.getState().marked).toBe(true);
  });

  it('el Master con un solo personaje lee el resultado en tercera persona y sigue', async () => {
    queryResults.set('sessions:get', session('master'));
    queryResults.set('rests:current', masterRests({ last }));
    setup();
    expect(screen.getByText('No recuperó nada: ya estaba al máximo.')).toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(lobby()).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Seguir' }));
    expect(lobby()).toBeInTheDocument();
    expect(useGameScreenMark.getState().marked).toBe(false);
  });

  it('el jugador lee su resultado en segunda persona', () => {
    queryResults.set('sessions:get', session('player'));
    // Otro descanso: el anterior ya se cerró y se recuerda en el dispositivo.
    queryResults.set('rests:current', playerRests({ last: { ...last, restId: 'r2' } }));
    setup();
    expect(screen.getByText('No recuperaste nada: ya estabas al máximo.')).toBeInTheDocument();
  });

  it('el jugador que descansa ve su pantalla; el que no, el lobby', () => {
    queryResults.set('sessions:get', session('player'));
    queryResults.set('rests:current', playerRests({ open: openRest }));
    const update = setup();
    expect(screen.getByText('pantalla jugador')).toBeInTheDocument();
    queryResults.set('rests:current', playerRests());
    update();
    expect(lobby()).toBeInTheDocument();
  });

  it('el combate manda sobre el descanso y marca la pantalla', async () => {
    queryResults.set('sessions:get', session('player'));
    queryResults.set('rests:current', playerRests({ last }));
    const update = setup();
    queryResults.set('combat:activeForSession', { encounterId: 'e1' });
    update();
    expect(await screen.findByText('combate')).toBeInTheDocument();
    expect(useGameScreenMark.getState().marked).toBe(true);
  });

  it('con combate activo el Master sigue en el lobby, sin recuadro', () => {
    queryResults.set('sessions:get', session('master'));
    queryResults.set('rests:current', masterRests({ combatActive: true, last }));
    setup();
    expect(lobby()).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Descanso' })).not.toBeInTheDocument();
  });

  it('una sesión cerrada no espera al descanso', () => {
    queryResults.set('sessions:get', session('player', { status: 'closed' }));
    setup();
    expect(screen.getByRole('heading', { name: 'La sesión terminó' })).toBeInTheDocument();
  });
});
