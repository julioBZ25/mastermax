import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConvexError } from 'convex/values';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStatusContext } from '../../auth/status';
import { routes } from '../../routes';
import { useSettingsStore } from '../../store/settings';
import { mutationMocks, queryResults, resetConvexMock } from '../../test/convexMock';
import { spanishLeftovers } from '../../test/spanishSweep';
import type {
  AreaCardProps,
  AreaDialogProps,
  AreaEffect,
  AreaSaveCardProps,
} from '../area/contract';
import { PlayerCombat, UNDO_CHIP_MS } from './PlayerCombat';

vi.mock('convex/react', async () => {
  const m = await import('../../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});
vi.mock('../../convex', () => ({ hasBackend: true }));
vi.mock('@convex-dev/auth/react', () => ({ useAuthActions: () => ({ signOut: vi.fn() }) }));

// Las piezas de área tienen sus propios tests: aquí solo importa qué se les pasa.
const areaDialog = vi.hoisted(() => ({ props: null as unknown }));
vi.mock('../area/AreaDialog', () => ({
  AreaDialog: (props: AreaDialogProps) => {
    areaDialog.props = props;
    return (
      <div role="dialog" aria-label="area">
        {props.effect?.targets
          .filter((x) => x.status === 'pending')
          .map((x) => (
            <button key={x.combatantId} onClick={() => props.onRollSave(x.combatantId)}>
              tirar {x.combatantId}
            </button>
          ))}
        <button onClick={props.onClose}>salir del área</button>
      </div>
    );
  },
}));
vi.mock('../area/AreaCard', () => ({
  AreaCard: ({ onOpen }: AreaCardProps) => <button onClick={onOpen}>ver efecto</button>,
}));
vi.mock('../area/AreaSaveCard', () => ({
  AreaSaveCard: ({ characterName, onRoll }: AreaSaveCardProps) => (
    <button onClick={onRoll}>salvar {characterName}</button>
  ),
}));
const dialogProps = () => areaDialog.props as AreaDialogProps;

const E = 'e1' as never;
const mutation = (name: string) => {
  const fn = mutationMocks.get(`combat:${name}`);
  if (!fn) throw new Error(`no se llamó a useMutation(${name})`);
  return fn;
};

const pool = { kind: 'pool', key: 'mage', color: 'azul' };
function pc(id: string, name: string, over: Record<string, unknown> = {}) {
  return {
    _id: id,
    kind: 'pc',
    name,
    defeated: false,
    retired: false,
    token: pool,
    portrait: pool,
    conditions: [],
    initiative: 15,
    initMod: 2,
    characterId: `ch-${id}`,
    isMine: false,
    hp: 20,
    hpMax: 30,
    hpTemp: 0,
    ac: 16,
    deathSaves: { successes: 0, failures: 0 },
    stable: false,
    dead: false,
    ...over,
  };
}
function mon(id: string, name: string, status = 'herido', over: Record<string, unknown> = {}) {
  return {
    _id: id,
    kind: 'monster',
    name,
    defeated: status === 'derrotado',
    retired: false,
    token: { kind: 'pool', key: 'goblin', color: 'rojo' },
    portrait: { kind: 'pool', key: 'goblin', color: 'rojo' },
    conditions: [],
    initiative: 10,
    hpStatus: status,
    hpBarPct: { ileso: 100, herido: 75, ensangrentado: 25, derrotado: 0 }[status],
    ...over,
  };
}
const lyra = (over: Record<string, unknown> = {}) => pc('lyra', 'Lyra', { isMine: true, ...over });

type ViewOver = {
  round?: number;
  current?: string | null;
  enemyTurn?: boolean;
  nextIsMine?: boolean;
  canUndo?: boolean;
  version?: number;
  combatants?: unknown[];
  area?: AreaEffect | null;
};
function setView(o: ViewOver = {}) {
  queryResults.set('combat:playerView', {
    encounter: {
      _id: 'e1',
      name: 'Emboscada',
      status: 'active',
      round: o.round ?? 2,
      version: o.version ?? 9,
      currentCombatantId: o.current === undefined ? 'lyra' : o.current,
      enemyTurn: o.enemyTurn ?? false,
      nextIsMine: o.nextIsMine ?? false,
    },
    combatants: o.combatants ?? [
      lyra(),
      pc('thorin', 'Thorin'),
      mon('g1', 'Guerrero goblin A'),
      mon('g2', 'Guerrero goblin B', 'derrotado'),
    ],
    canUndo: o.canUndo ?? false,
    area: o.area ?? null,
  });
}

const SPELL = (over: Record<string, unknown> = {}) => ({
  source: 'srd',
  id: 'sp1',
  nameEs: 'Bola de fuego',
  level: 3,
  school: 'Evocación',
  time: '1 acción',
  concentration: false,
  ritual: false,
  resolution: 'save',
  saveAbility: 'dex',
  damage: '8d6',
  damageType: 'fuego',
  prepared: true,
  ...over,
});
function setSheet(over: Record<string, unknown> = {}) {
  queryResults.set('characters:get', {
    _id: 'ch-lyra',
    isOwner: true,
    name: 'Lyra',
    species: 'Elfo',
    classes: [{ name: 'Mago', level: 5 }],
    level: 5,
    abilities: { str: 8, dex: 14, con: 14, int: 18, wis: 12, cha: 10 },
    saveProfs: ['con', 'int'],
    skillProfs: { sigilo: 1 },
    hpMax: 30,
    hp: 20,
    hpTemp: 0,
    ac: 16,
    speed: 9,
    initMod: 2,
    hitDice: {},
    deathSaves: { successes: 0, failures: 0 },
    spellAbility: 'int',
    slots: { '1': { total: 2, used: 0 }, '3': { total: 1, used: 0 } },
    features: 'Recuperación arcana.',
    status: 'complete',
    editorStep: 8,
    token: null,
    attacks: [
      { name: 'Daga', bonus: 5, damage: '1d4+3', damageType: 'perforante', note: 'Ataque furtivo' },
    ],
    spells: [
      SPELL(),
      SPELL({
        id: 'sp2',
        nameEs: 'Proyectil mágico',
        level: 1,
        resolution: 'auto',
        saveAbility: null,
        damage: '3d4+3',
        damageType: 'fuerza',
      }),
      SPELL({
        id: 'sp3',
        nameEs: 'Bendición',
        level: 1,
        concentration: true,
        resolution: 'none',
        saveAbility: null,
        damage: null,
        damageType: null,
      }),
      SPELL({
        id: 'sp4',
        nameEs: 'Rayo de escarcha',
        level: 0,
        resolution: 'attack',
        damage: '1d8',
        damageType: 'frío',
      }),
    ],
    ...over,
  });
}

beforeEach(() => {
  resetConvexMock();
  setView();
  setSheet();
  queryResults.set('combat:playerLog', [
    { version: 9, text: 'Lyra recibe 4 de daño.', at: 1 },
    { version: 8, text: 'Thorin saca 12 de iniciativa.', at: 0 },
  ]);
  queryResults.set('catalog:getSpell', {
    id: 'sp1',
    nameEs: 'Bola de fuego',
    time: '1 acción',
    range: '45 m',
    duration: 'Instantánea',
    description: 'Una explosión de llamas.\nQuema todo.',
    scaling: '1d6 más por nivel.',
  });
  // Sin descanso abierto ni resultado pendiente.
  queryResults.set('rests:current', { role: 'player', open: null, last: null });
});
afterEach(() => vi.useRealTimers());

const view = () => render(<PlayerCombat encounterId={E} />);
const modalOf = () => screen.getByRole('dialog');

describe('entrada: del lobby al combate y de vuelta (T11)', () => {
  const session = {
    _id: 's1',
    campaignId: 'k1',
    campaignName: 'La Mina Perdida',
    role: 'player',
    status: 'open',
    code: null,
    masterName: 'Marta',
    masterLastSeen: Date.now(),
    viewerInSession: true,
    players: [],
  };

  it('el jugador pasa solo al combate, y vuelve al lobby con un aviso al terminar', async () => {
    queryResults.set('sessions:get', session);
    queryResults.set('combat:activeForSession', null);
    const router = createMemoryRouter(routes, { initialEntries: ['/sesion/s1'] });
    render(
      <AuthStatusContext.Provider value={{ isLoading: false, isAuthenticated: true }}>
        <RouterProvider router={router} />
      </AuthStatusContext.Provider>,
    );
    expect(await screen.findByText('Esperando al Master…')).toBeInTheDocument();
    expect(screen.queryByText('El combate ha terminado.')).not.toBeInTheDocument();

    // El Master inicia el combate: la misma página cambia sola.
    queryResults.set('combat:activeForSession', { encounterId: 'e1', name: 'Emboscada' });
    await act(() => router.navigate('/sesion/s1?r=1'));
    expect(await screen.findByText('Tu turno')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sesion/s1');

    // Termina: vuelve al lobby con el aviso.
    queryResults.set('combat:activeForSession', null);
    await act(() => router.navigate('/sesion/s1?r=2'));
    expect(await screen.findByText('Esperando al Master…')).toBeInTheDocument();
    expect(screen.getByText('El combate ha terminado.')).toBeInTheDocument();
  });

  it('el Master no pasa solo: sigue en su lobby', async () => {
    queryResults.set('sessions:get', { ...session, role: 'master', code: 'ABC234' });
    queryResults.set('combat:activeForSession', { encounterId: 'e1', name: 'Emboscada' });
    queryResults.set('encounters:listForCampaign', []);
    const router = createMemoryRouter(routes, { initialEntries: ['/sesion/s1'] });
    render(
      <AuthStatusContext.Provider value={{ isLoading: false, isAuthenticated: true }}>
        <RouterProvider router={router} />
      </AuthStatusContext.Provider>,
    );
    expect(await screen.findByText('Código de la sesión')).toBeInTheDocument();
    expect(screen.queryByText('Tu turno')).not.toBeInTheDocument();
  });

  it('si su PJ no está en el combate lo dice, sin acciones', () => {
    setView({ combatants: [pc('thorin', 'Thorin'), mon('g1', 'Goblin A')] });
    view();
    expect(
      screen.getByText('Hay un combate en curso. El Master puede añadirte.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Terminar turno' })).not.toBeInTheDocument();
  });
});

describe('fase de iniciativa', () => {
  it('tira su iniciativa con la app o con el dado físico, y luego espera al Master', async () => {
    const user = userEvent.setup();
    setView({
      round: 0,
      current: null,
      combatants: [
        lyra({ initiative: undefined }),
        pc('thorin', 'Thorin', { initiative: undefined }),
        mon('g1', 'Goblin A'),
      ],
    });
    const { rerender } = view();
    expect(screen.getByText('Tira tu iniciativa')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tirar iniciativa' }));
    expect(within(modalOf()).getByText('Iniciativa')).toBeInTheDocument();
    mutation('rollInitiative').mockResolvedValueOnce({ eventId: 'x', total: 17, kept: 15 });
    await user.click(within(modalOf()).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('rollInitiative')).toHaveBeenCalledWith({
      combatantId: 'lyra',
      source: 'app',
      mode: 'normal',
      physical: undefined,
    });
    expect(await within(modalOf()).findByText('17')).toBeInTheDocument();

    setView({
      round: 0,
      current: null,
      combatants: [
        lyra({ initiative: 17 }),
        pc('thorin', 'Thorin', { initiative: undefined }),
        mon('g1', 'Goblin A'),
      ],
    });
    rerender(<PlayerCombat encounterId={E} />);
    await user.click(within(modalOf()).getByRole('button', { name: 'Cerrar' }));
    expect(screen.getByText('Iniciativa: 17')).toBeInTheDocument();
    expect(screen.getByText('Esperando al Master…')).toBeInTheDocument();
    expect(screen.getByText('Falta por tirar: Thorin.')).toBeInTheDocument();
  });

  it('con dado físico manda el d20 que escribe', async () => {
    const user = userEvent.setup();
    setView({ round: 0, current: null, combatants: [lyra({ initiative: undefined })] });
    view();
    await user.click(screen.getByRole('button', { name: 'Tirar iniciativa' }));
    mutation('rollInitiative').mockResolvedValueOnce({ eventId: 'x', total: 16, kept: 14 });
    await user.type(within(modalOf()).getByLabelText('Resultado del d20 físico'), '14');
    await user.click(within(modalOf()).getByRole('button', { name: 'Usar dado físico' }));
    expect(mutation('rollInitiative')).toHaveBeenCalledWith({
      combatantId: 'lyra',
      source: 'physical',
      mode: 'normal',
      physical: [14],
    });
  });
});

describe('cinta de turno y "Terminar turno"', () => {
  it('muestra los cuatro estados', () => {
    const { rerender } = view();
    const ribbon = () => screen.getAllByRole('status').find((e) => e.hasAttribute('data-state'))!;
    expect(ribbon()).toHaveTextContent('Tu turno');

    setView({ current: 'thorin', nextIsMine: true });
    rerender(<PlayerCombat encounterId={E} />);
    expect(ribbon()).toHaveTextContent('Vas después');

    setView({ current: 'g1' });
    rerender(<PlayerCombat encounterId={E} />);
    expect(ribbon()).toHaveTextContent('Turno de Guerrero goblin A');

    // Turno de un monstruo oculto: el servidor no manda a quién.
    setView({ current: null, enemyTurn: true });
    rerender(<PlayerCombat encounterId={E} />);
    expect(ribbon()).toHaveTextContent('Turno de los enemigos');
    expect(screen.getByRole('button', { name: 'Esperando a los enemigos' })).toBeDisabled();
  });

  it('solo se termina el turno en su turno; antes pone "Esperando a X"', async () => {
    const user = userEvent.setup();
    setView({ current: 'thorin' });
    const { rerender } = view();
    expect(screen.getByRole('button', { name: 'Esperando a Thorin' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Terminar turno' })).not.toBeInTheDocument();

    setView({ current: 'lyra' });
    rerender(<PlayerCombat encounterId={E} />);
    await user.click(screen.getByRole('button', { name: 'Terminar turno' }));
    expect(mutation('nextTurn')).toHaveBeenCalledWith({
      encounterId: 'e1',
      expectedCombatantId: 'lyra',
    });
  });

  it('vibra al EMPEZAR su turno, no al abrir la pantalla ni en turnos ajenos', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    setView({ current: 'lyra' });
    const { rerender } = view();
    expect(vibrate).not.toHaveBeenCalled();
    setView({ current: 'thorin' });
    rerender(<PlayerCombat encounterId={E} />);
    setView({ current: 'lyra' });
    rerender(<PlayerCombat encounterId={E} />);
    expect(vibrate).toHaveBeenCalledWith(200);
    Reflect.deleteProperty(navigator, 'vibrate');
  });
});

describe('puntos de golpe propios', () => {
  it('aplica daño, cura y da PV temporales a su personaje', async () => {
    const user = userEvent.setup();
    view();
    const amount = screen.getByLabelText('Cantidad');
    await user.type(amount, '5');
    await user.click(screen.getByRole('button', { name: 'Daño' }));
    expect(mutation('applyDamage')).toHaveBeenCalledWith({ combatantId: 'lyra', amount: 5 });
    expect(amount).toHaveValue(null);
    await user.type(amount, '3');
    await user.click(screen.getByRole('button', { name: 'Curar' }));
    expect(mutation('heal')).toHaveBeenCalledWith({ combatantId: 'lyra', amount: 3 });
    await user.type(amount, '4');
    await user.click(screen.getByRole('button', { name: 'PV temporales' }));
    expect(mutation('setTempHp')).toHaveBeenCalledWith({ combatantId: 'lyra', amount: 4 });
  });

  it('rechaza una cantidad vacía', async () => {
    const user = userEvent.setup();
    view();
    await user.click(screen.getByRole('button', { name: 'Daño' }));
    expect(screen.getByRole('alert')).toHaveTextContent('mayor que 0');
    expect(mutationMocks.get('combat:applyDamage')).toHaveBeenCalledTimes(0);
  });

  it('muestra los PV temporales en el orbe, los estados con su descripción y la concentración', () => {
    setView({
      combatants: [
        lyra({
          hpTemp: 5,
          concentration: 'Bendición',
          conditions: [
            {
              conditionKey: 'poisoned',
              level: undefined,
              duration: { kind: 'rounds', rounds: 2 },
              description: 'Tienes desventaja en tiradas de ataque.',
            },
          ],
        }),
      ],
    });
    view();
    expect(screen.getByRole('img', { name: /20 de 30, más 5 temporales/ })).toBeInTheDocument();
    expect(screen.getByText('Envenenado')).toBeInTheDocument();
    expect(screen.getByText('Tienes desventaja en tiradas de ataque.')).toBeInTheDocument();
    expect(screen.getByText('Concentrado: Bendición')).toBeInTheDocument();
  });
});

describe('acciones: atacar y aplicar daño', () => {
  it('ataca, tira el daño y lo aplica a un monstruo mostrando su estado, nunca sus PV', async () => {
    const user = userEvent.setup();
    view();
    expect(screen.getByText('Ataque furtivo', { exact: false })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Daga/ }));
    // Primero el objetivo, sin preselección; del monstruo solo su estado.
    const enemies = within(modalOf()).getByRole('group', { name: 'Enemigos' });
    expect(
      within(enemies)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Guerrero goblin A Herido']);
    expect(within(modalOf()).getByRole('group', { name: 'Aliados' })).toHaveTextContent('Thorin');
    expect(within(modalOf()).queryByRole('button', { name: 'Tirar en la app' })).toBeNull();
    await user.click(within(enemies).getByRole('button', { name: /goblin A/ }));
    mutation('roll').mockResolvedValueOnce({
      eventId: 'e-a',
      kept: 15,
      rolls: [15],
      total: 20,
      critical: false,
    });
    await user.click(within(modalOf()).getByRole('button', { name: 'Tirar en la app' }));
    mutation('roll').mockResolvedValueOnce({
      eventId: 'e-d',
      total: 6,
      formula: '1d4+3',
      critical: false,
    });
    await user.click(
      await within(modalOf()).findByRole('button', { name: 'Tirar daño en la app' }),
    );
    mutation('applyDamage').mockResolvedValueOnce({ adjusted: 6, effect: 'none' });
    await user.click(
      await within(modalOf()).findByRole('button', { name: 'Aplicar 6 a Guerrero goblin A' }),
    );
    expect(mutation('applyDamage')).toHaveBeenCalledWith({
      combatantId: 'g1',
      rollEventId: 'e-d',
      sourceCombatantId: 'lyra',
    });
    expect(mutation('roll')).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        kind: 'attack',
        combatantId: 'lyra',
        bonus: 5,
        targetCombatantId: 'g1',
      }),
    );
  });

  it('sin enemigos a la vista lo dice y deja atacar sin objetivo', async () => {
    const user = userEvent.setup();
    setView({ combatants: [lyra(), pc('thorin', 'Thorin')] });
    view();
    await user.click(screen.getByRole('button', { name: /Daga/ }));
    expect(
      within(modalOf()).getByText('No hay enemigos a la vista. El Master puede revelarlos.'),
    ).toBeInTheDocument();
    await user.click(within(modalOf()).getByRole('button', { name: 'Sin objetivo' }));
    expect(within(modalOf()).getByRole('button', { name: 'Tirar en la app' })).toHaveFocus();
  });

  it('el objetivo, el fallo y el aplicar van enteros en inglés', async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ terms: 'en' });
    setSheet({
      attacks: [
        { name: 'Dagger', bonus: 5, damage: '1d4+3', damageType: 'perforante', note: null },
      ],
      spells: [],
      features: '',
    });
    setView({
      combatants: [lyra(), mon('g1', 'Guerrero goblin A', 'herido', { nameEn: 'Goblin A' })],
    });
    queryResults.set('combat:playerLog', []);
    view();
    await user.click(screen.getByRole('button', { name: /Dagger/ }));
    expect(
      within(modalOf()).getByRole('heading', { name: 'Who are you attacking?' }),
    ).toBeInTheDocument();
    expect(spanishLeftovers()).toEqual([]);
    await user.click(within(modalOf()).getByRole('button', { name: 'Goblin A Wounded' }));
    mutation('roll').mockResolvedValueOnce({
      eventId: 'e-a',
      kept: 2,
      rolls: [2],
      total: 7,
      critical: false,
      hit: false,
    });
    await user.click(within(modalOf()).getByRole('button', { name: 'Roll in the app' }));
    expect(within(modalOf()).getByText('Misses')).toBeInTheDocument();
    expect(spanishLeftovers()).toEqual([]);
    await user.click(within(modalOf()).getByRole('button', { name: 'Roll damage anyway' }));
    mutation('roll').mockResolvedValueOnce({ eventId: 'e-d', total: 6, formula: '1d4+3' });
    await user.click(within(modalOf()).getByRole('button', { name: 'Roll Damage in the app' }));
    expect(
      within(modalOf()).getByRole('button', { name: 'Apply 6 to Goblin A' }),
    ).toBeInTheDocument();
    expect(spanishLeftovers()).toEqual([]);
    useSettingsStore.setState({ terms: 'es' });
  });
});

describe('hechizos', () => {
  async function openSpells(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('tab', { name: 'Hechizos' }));
  }

  it('las gemas gastan y recuperan espacios', async () => {
    const user = userEvent.setup();
    setSheet({ slots: { '1': { total: 2, used: 1 } } });
    view();
    await openSpells(user);
    await user.click(screen.getByRole('button', { name: /Espacio de nivel 1: disponible/ }));
    expect(mutation('setSlotUsed')).toHaveBeenLastCalledWith({
      combatantId: 'lyra',
      level: 1,
      used: true,
    });
    await user.click(screen.getByRole('button', { name: /Espacio de nivel 1: gastado/ }));
    expect(mutation('setSlotUsed')).toHaveBeenLastCalledWith({
      combatantId: 'lyra',
      level: 1,
      used: false,
    });
  });

  it('abre el detalle en una hoja inferior y lanza gastando el espacio; el daño va al diálogo de área', async () => {
    const user = userEvent.setup();
    view();
    await openSpells(user);
    expect(screen.getByText('Ataque de conjuro +7 · CD 15')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Bola de fuego/ }));
    const sheet = modalOf();
    expect(within(sheet).getByText('150 pies')).toBeInTheDocument();
    expect(within(sheet).getByText('Quema todo.')).toBeInTheDocument();
    mutation('castSpell').mockResolvedValueOnce({
      eventId: 'c1',
      castLevel: 3,
      slotSpent: 3,
      concentration: false,
      spell: {
        name: 'Bola de fuego',
        level: 3,
        resolution: 'save',
        saveAbility: 'dex',
        damage: '8d6',
        damageType: 'fuego',
      },
      area: { dc: 15, saveAbility: 'dex', onSave: 'half' },
      damageFormula: '8d6',
      damageScaled: false,
    });
    await user.click(within(sheet).getByRole('button', { name: /^Lanzar/ }));
    expect(mutation('castSpell')).toHaveBeenCalledWith({
      combatantId: 'lyra',
      spellId: 'sp1',
      customSpellId: undefined,
      castLevel: 3,
      replaceConcentration: undefined,
    });
    expect(await screen.findByRole('dialog', { name: 'area' })).toBeInTheDocument();
    expect(dialogProps().draft).toEqual({
      casterId: 'lyra',
      casterName: 'Lyra',
      name: 'Bola de fuego',
      nameEn: undefined,
      displayName: 'Bola de fuego',
      saveAbility: 'dex',
      dc: 15,
      formula: '8d6',
      scaled: false,
      scalingNote: null,
      damageType: 'fuego',
      onSave: 'half',
    });
  });

  it('se puede subir de nivel eligiendo el espacio', async () => {
    const user = userEvent.setup();
    view();
    await openSpells(user);
    await user.click(screen.getByRole('button', { name: /Proyectil mágico/ }));
    mutation('castSpell').mockResolvedValueOnce({
      spell: {
        name: 'Proyectil mágico',
        level: 1,
        resolution: 'auto',
        damage: '3d4+3',
        damageType: 'fuerza',
      },
    });
    await user.click(within(modalOf()).getByRole('button', { name: 'Espacio de nivel 3' }));
    await user.click(within(modalOf()).getByRole('button', { name: /^Lanzar/ }));
    expect(mutation('castSpell')).toHaveBeenCalledWith(
      expect.objectContaining({ spellId: 'sp2', castLevel: 3 }),
    );
  });

  it.each([
    [
      'SRD: la descripción ya lo trae',
      'Explota.\nCon un espacio de conjuro de nivel superior. El daño aumenta en 1d6.',
      'Con un espacio de conjuro de nivel superior. El daño aumenta en 1d6.',
      0,
    ],
    ['propio: va aparte', 'Explota.', '1d6 más por nivel.', 1],
  ])('"A nivel superior" no se duplica (%s)', async (_, description, scaling, headings) => {
    const user = userEvent.setup();
    queryResults.set('catalog:getSpell', { id: 'sp1', description, scaling });
    view();
    await openSpells(user);
    await user.click(screen.getByRole('button', { name: /Bola de fuego/ }));
    const sheet = modalOf();
    expect(within(sheet).queryAllByText('A nivel superior.')).toHaveLength(headings);
    expect(sheet.textContent?.split(scaling)).toHaveLength(2);
  });

  it.each([
    [
      'SRD',
      'Con un espacio de conjuro de nivel superior. El daño aumenta en 1d6.',
      'A nivel superior: El daño aumenta en 1d6.',
    ],
    ['propio', '1d6 más por nivel.', 'A nivel superior: 1d6 más por nivel.'],
  ])('la nota al subir de nivel no repite el encabezado (%s)', async (_, scaling, note) => {
    const user = userEvent.setup();
    setSheet({ slots: { '3': { total: 1, used: 0 }, '4': { total: 1, used: 0 } } });
    view();
    await openSpells(user);
    await user.click(screen.getByRole('button', { name: /Bola de fuego/ }));
    mutation('castSpell').mockResolvedValueOnce({
      spell: {
        name: 'Bola de fuego',
        level: 3,
        resolution: 'auto',
        damage: '8d6',
        damageType: 'fuego',
        scaling,
      },
    });
    await user.click(within(modalOf()).getByRole('button', { name: 'Espacio de nivel 4' }));
    await user.click(within(modalOf()).getByRole('button', { name: /^Lanzar/ }));
    expect(await screen.findByText(note)).toBeInTheDocument();
  });

  it('sin espacios no se puede lanzar', async () => {
    const user = userEvent.setup();
    setSheet({ slots: { '1': { total: 2, used: 2 }, '3': { total: 1, used: 1 } } });
    view();
    await openSpells(user);
    await user.click(screen.getByRole('button', { name: /Proyectil mágico/ }));
    expect(within(modalOf()).getByText(/No te quedan espacios de nivel 1/)).toBeInTheDocument();
    expect(within(modalOf()).getByRole('button', { name: /^Lanzar/ })).toBeDisabled();
  });

  it('un truco no gasta espacio (sin castLevel)', async () => {
    const user = userEvent.setup();
    view();
    await openSpells(user);
    await user.click(screen.getByRole('button', { name: /Rayo de escarcha/ }));
    mutation('castSpell').mockResolvedValueOnce({
      spell: {
        name: 'Rayo de escarcha',
        level: 0,
        resolution: 'attack',
        damage: '1d8',
        damageType: 'frío',
      },
    });
    await user.click(within(modalOf()).getByRole('button', { name: /^Lanzar/ }));
    expect(mutation('castSpell')).toHaveBeenCalledWith(
      expect.objectContaining({ castLevel: undefined }),
    );
    // Ataque de conjuro: tras el objetivo, empieza por el d20.
    await user.click(await screen.findByRole('button', { name: 'Sin objetivo' }));
    expect(await screen.findByRole('button', { name: 'Tirar en la app' })).toBeInTheDocument();
  });

  it('un conjuro de concentración pide confirmación antes de terminar la anterior', async () => {
    const user = userEvent.setup();
    view();
    await openSpells(user);
    await user.click(screen.getByRole('button', { name: /Bendición/ }));
    const cast = mutation('castSpell');
    cast.mockRejectedValueOnce(
      new ConvexError({
        code: 'replaceConcentration',
        current: 'Hechizar persona',
        message: 'Lyra ya se concentra en Hechizar persona. Confirma para terminarla.',
      }),
    );
    cast.mockResolvedValueOnce({
      spell: { name: 'Bendición', level: 1, resolution: 'none' },
    });
    await user.click(within(modalOf()).getByRole('button', { name: /^Lanzar/ }));
    expect(await screen.findByText(/ya se concentra en Hechizar persona/)).toBeInTheDocument();
    expect(cast).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Terminar y continuar' }));
    expect(cast).toHaveBeenCalledTimes(2);
    expect(cast).toHaveBeenLastCalledWith(
      expect.objectContaining({ spellId: 'sp3', replaceConcentration: true }),
    );
  });
});

describe('tiradas pendientes y salvaciones contra muerte', () => {
  it('la concentración pendiente abre el diálogo de salvación', async () => {
    const user = userEvent.setup();
    setView({
      combatants: [
        lyra({
          pending: [{ kind: 'concentration', dc: 11, spell: 'Bendición' }],
          concentration: 'Bendición',
        }),
        mon('g1', 'Goblin A'),
      ],
    });
    view();
    expect(screen.getByText('Concentración · CD 11')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tirar concentración' }));
    mutation('resolvePending').mockResolvedValueOnce({
      kept: 12,
      total: 14,
      dc: 11,
      success: true,
    });
    await user.click(within(modalOf()).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('resolvePending')).toHaveBeenCalledWith(
      expect.objectContaining({ combatantId: 'lyra', kind: 'concentration', source: 'app' }),
    );
    expect(await within(modalOf()).findByText('Supera la CD 11')).toBeInTheDocument();
  });

  const down = (over: Record<string, unknown> = {}) =>
    setView({
      combatants: [
        lyra({
          hp: 0,
          deathSaves: { successes: 1, failures: 2 },
          pending: [{ kind: 'death' }],
          ...over,
        }),
        mon('g1', 'Goblin A'),
      ],
    });

  it('a 0 PV muestra el panel, bloquea el resto y un 20 natural la levanta', async () => {
    const user = userEvent.setup();
    down();
    view();
    expect(screen.getByRole('img', { name: 'Éxitos: 1 de 3' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Fallos: 2 de 3' })).toBeInTheDocument();
    // Bloqueo con explicación.
    expect(screen.getAllByText(/tira tu salvación contra muerte/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Daga/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tira tu salvación contra muerte' })).toBeDisabled();
    await user.click(screen.getByRole('tab', { name: 'Hoja' }));
    expect(screen.getByRole('button', { name: /Salvación de Constitución/ })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Tirar salvación contra muerte' }));
    // Sin ventaja ni desventaja en las de muerte.
    expect(within(modalOf()).queryByRole('button', { name: 'Ventaja' })).not.toBeInTheDocument();
    mutation('resolvePending').mockResolvedValueOnce({
      kept: 20,
      outcome: 'revive',
      deathSaves: { successes: 0, failures: 0 },
      stable: false,
      dead: false,
      revived: true,
    });
    await user.type(within(modalOf()).getByLabelText('Resultado del d20 físico'), '20');
    await user.click(within(modalOf()).getByRole('button', { name: 'Usar dado físico' }));
    expect(mutation('resolvePending')).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'death', source: 'physical', physical: [20] }),
    );
    expect(await within(modalOf()).findByText(/20 natural! Recupera 1 PV/)).toBeInTheDocument();
  });

  it('estable y muerto cambian el panel', () => {
    setView({ combatants: [lyra({ hp: 0, stable: true })] });
    const { rerender } = view();
    expect(screen.getByText('Estás estable: no tiras más salvaciones.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Tirar salvación contra muerte' }),
    ).not.toBeInTheDocument();
    setView({ combatants: [lyra({ hp: 0, dead: true })] });
    rerender(<PlayerCombat encounterId={E} />);
    expect(screen.getByText('Tu personaje ha muerto')).toBeInTheDocument();
  });
});

describe('mesa', () => {
  it('muestra la palabra de estado de los monstruos y los PV de los aliados, nunca PV de monstruo', async () => {
    const user = userEvent.setup();
    view();
    await user.click(screen.getByRole('tab', { name: 'Mesa' }));
    const list = screen.getByRole('list', { name: 'Orden de iniciativa' });
    const goblin = within(list).getByText('Guerrero goblin A').closest('li')!;
    expect(goblin).toHaveTextContent('Herido');
    expect(goblin.textContent).not.toMatch(/\d/);
    expect(within(list).getByText('Guerrero goblin B').closest('li')).toHaveTextContent(
      'Derrotado',
    );
    expect(within(list).getByText('Thorin').closest('li')).toHaveTextContent('20/30');
    // La fila actual (Lyra) lleva el fondo y aria-current.
    expect(within(list).getByText(/Lyra/).closest('li')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByText('Lyra recibe 4 de daño.')).toBeInTheDocument();
  });

  it('muestra solo los 6 últimos sucesos', async () => {
    const user = userEvent.setup();
    queryResults.set(
      'combat:playerLog',
      Array.from({ length: 9 }, (_, i) => ({ version: 9 - i, text: `Suceso ${9 - i}`, at: i })),
    );
    view();
    await user.click(screen.getByRole('tab', { name: 'Mesa' }));
    const log = screen.getByRole('list', { name: 'Últimos sucesos' });
    expect(within(log).getAllByRole('listitem')).toHaveLength(6);
    expect(within(log).getByText('Suceso 9')).toBeInTheDocument();
    expect(within(log).queryByText('Suceso 3')).not.toBeInTheDocument();
  });
});

describe('deshacer', () => {
  it('ofrece deshacer su último evento y la pestaña Mesa también', async () => {
    const user = userEvent.setup();
    setView({ canUndo: true });
    view();
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(mutation('undo')).toHaveBeenCalledWith({ encounterId: 'e1' });
    await user.click(screen.getByRole('tab', { name: 'Mesa' }));
    await user.click(screen.getByRole('button', { name: 'Deshacer mi último movimiento' }));
    expect(mutation('undo')).toHaveBeenCalledTimes(2);
  });

  it('sin permiso (canUndo falso) no hay botón; el aviso se va a los 5 s', () => {
    vi.useFakeTimers();
    setView({ canUndo: false });
    const { rerender } = view();
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument();
    setView({ canUndo: true, version: 10 });
    rerender(<PlayerCombat encounterId={E} />);
    expect(screen.getByRole('button', { name: 'Deshacer' })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(UNDO_CHIP_MS + 100);
    });
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument();
  });
});

describe('hoja', () => {
  it('tocar una habilidad o una salvación abre el diálogo y tira con su bono', async () => {
    const user = userEvent.setup();
    view();
    await user.click(screen.getByRole('tab', { name: 'Hoja' }));
    await user.click(screen.getByRole('button', { name: 'Sigilo +5' }));
    mutation('roll').mockResolvedValueOnce({ kept: 9, rolls: [9], total: 14, critical: false });
    await user.click(within(modalOf()).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('roll')).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'check', combatantId: 'lyra', bonus: 5, label: 'Sigilo' }),
    );
    await user.click(within(modalOf()).getByRole('button', { name: 'Cerrar' }));
    await user.click(screen.getByRole('button', { name: 'Salvación de Constitución +5' }));
    mutation('roll').mockResolvedValueOnce({ kept: 9, rolls: [9], total: 14, critical: false });
    await user.click(within(modalOf()).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('roll')).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'save', bonus: 5, label: 'Salvación de Constitución' }),
    );
    expect(screen.getByText('Recuperación arcana.')).toBeInTheDocument();
  });
});

describe('términos en inglés (§9.3)', () => {
  beforeEach(() => useSettingsStore.setState({ terms: 'en' }));
  afterEach(() => useSettingsStore.setState({ terms: 'es' }));

  it('muestra siglas, estados, conjuros y habilidades; la tirada se envía en español', async () => {
    const user = userEvent.setup();
    setSheet({ spells: [SPELL({ nameEn: 'Fireball' })] });
    setView({
      combatants: [
        lyra({
          hpTemp: 5,
          concentration: 'Bola de fuego',
          concentrationEn: 'Fireball',
          conditions: [{ conditionKey: 'poisoned', duration: { kind: 'none' } }],
        }),
      ],
    });
    view();
    expect(screen.getByRole('group', { name: 'Armor Class 16' })).toHaveTextContent('AC');
    expect(screen.getByText('Poisoned')).toBeInTheDocument();
    expect(screen.getByText('Concentration: Fireball')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Temp HP' })).toBeInTheDocument();
    expect(screen.getByText('Elf · Wizard 5')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Spells' }));
    expect(screen.getByRole('button', { name: 'Fireball, Level 3' })).toHaveTextContent(
      'Bola de fuego',
    );
    expect(screen.getByText('8d6 Fire')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Sheet' }));
    await user.click(screen.getByRole('button', { name: /Wisdom Saving Throw/ }));
    expect(within(modalOf()).getByRole('heading', { name: 'Wisdom Saving Throw' })).toBeVisible();
    mutation('roll').mockResolvedValueOnce({
      eventId: 'e-s',
      kept: 10,
      rolls: [10],
      total: 11,
      critical: false,
    });
    await user.click(within(modalOf()).getByRole('button', { name: 'Roll in the app' }));
    expect(mutation('roll')).toHaveBeenCalledWith(
      expect.objectContaining({
        label: 'Salvación de Sabiduría',
        labelEn: 'Wisdom Saving Throw',
      }),
    );
  });

  /** La mesa entera con dos nombres; lo escrito a mano en la hoja va en inglés. */
  function setBilingual(over: ViewOver = {}) {
    const plain = { time: 'Acción', damage: null, damageType: null };
    setSheet({
      features: 'Arcane Recovery.',
      attacks: [
        { name: 'Dagger', bonus: 5, damage: '1d4+3', damageType: 'perforante', note: null },
      ],
      spells: [
        SPELL({ ...plain, nameEn: 'Fireball' }),
        SPELL({
          ...plain,
          id: 'sp3',
          nameEs: 'Bendición',
          nameEn: 'Bless',
          level: 1,
          concentration: true,
          resolution: 'none',
          saveAbility: null,
        }),
      ],
    });
    setView({
      combatants: [
        lyra({
          hpTemp: 5,
          concentration: 'Bendición',
          concentrationEn: 'Bless',
          conditions: [
            {
              conditionKey: 'poisoned',
              duration: { kind: 'rounds', rounds: 2 },
              description: 'Desventaja en ataques.',
            },
          ],
          pending: [
            { kind: 'concentration', dc: 10, spell: 'Bendición', spellEn: 'Bless' },
            {
              kind: 'condition',
              conditionId: 'c1',
              ability: 'con',
              dc: 12,
              name: 'Envenenado',
              nameEn: 'Poisoned',
            },
          ],
        }),
        mon('g1', 'Guerrero goblin A', 'herido', { nameEn: 'Goblin Warrior A' }),
        mon('g2', 'Guerrero goblin B', 'derrotado', { nameEn: 'Goblin Warrior B' }),
      ],
      ...over,
    });
    queryResults.set('combat:playerLog', [
      { version: 9, text: 'Lyra recibe 4 de daño.', textEn: 'Lyra takes 4 damage.', at: 1 },
    ]);
  }

  it('ninguna pestaña ni tarjeta mezcla idiomas', async () => {
    const user = userEvent.setup();
    setBilingual();
    view();
    expect(screen.getByText(/^Disadvantage on attack rolls/)).toBeInTheDocument();
    expect(spanishLeftovers()).toEqual([]);
    for (const name of ['Spells', 'Sheet', 'Actions', 'Table']) {
      await user.click(screen.getByRole('tab', { name }));
      expect(spanishLeftovers()).toEqual([]);
    }
    const list = screen.getByRole('list', { name: 'Initiative order' });
    const goblin = within(list).getByText('Goblin Warrior A').closest('li')!;
    expect(goblin).toHaveTextContent('Wounded');
    expect(goblin.querySelector('small')).toHaveTextContent('Guerrero goblin A');
    expect(screen.getByText('Lyra takes 4 damage.')).toBeInTheDocument();
  });

  it('la hoja del conjuro usa el texto en inglés y no parpadea en español', async () => {
    const user = userEvent.setup();
    setBilingual();
    view();
    await user.click(screen.getByRole('tab', { name: 'Spells' }));
    await user.click(screen.getByRole('button', { name: 'Fireball, Level 3' }));
    expect(within(modalOf()).getByText('Loading details…')).toBeInTheDocument();
    expect(within(modalOf()).queryByText('Quema todo.')).not.toBeInTheDocument();
    queryResults.set('catalog:spellTextEn', {
      time: 'Action',
      range: '150 feet',
      components: 'V, S, M',
      duration: 'Instantaneous',
      description: 'A bright streak.',
      scaling: null,
    });
    await user.click(within(modalOf()).getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('button', { name: 'Fireball, Level 3' }));
    expect(within(modalOf()).getByText('150 feet')).toBeInTheDocument();
    expect(within(modalOf()).getByText('A bright streak.')).toBeInTheDocument();
    // El segundo nombre del conjuro.
    expect(spanishLeftovers(['Bola de fuego'])).toEqual([]);
  });

  it('turno ajeno, muerte e iniciativa también van en inglés', () => {
    setBilingual({ current: 'g1' });
    const first = view();
    expect(screen.getByText("Goblin Warrior A's turn")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Waiting for Goblin Warrior A' })).toBeDisabled();
    expect(spanishLeftovers()).toEqual([]);
    first.unmount();

    setView({ combatants: [lyra({ hp: 0, pending: [{ kind: 'death' }] })] });
    const second = view();
    expect(screen.getByRole('button', { name: 'Roll Death Saving Throw' })).toBeInTheDocument();
    expect(spanishLeftovers()).toEqual([]);
    second.unmount();

    setView({ round: 0, combatants: [lyra({ initiative: undefined })] });
    view();
    expect(screen.getByRole('button', { name: 'Roll Initiative' })).toBeInTheDocument();
    expect(spanishLeftovers()).toEqual([]);
  });

  it('la confirmación de cambiar de concentración va en inglés', async () => {
    const user = userEvent.setup();
    setBilingual();
    view();
    await user.click(screen.getByRole('tab', { name: 'Spells' }));
    queryResults.set('catalog:spellTextEn', null);
    mutation('castSpell').mockRejectedValueOnce(
      new ConvexError({
        code: 'replaceConcentration',
        current: 'Bendición',
        currentEn: 'Bless',
        message: 'Lyra ya se concentra en Bendición.',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Bless, Level 1' }));
    await user.click(within(modalOf()).getByRole('button', { name: 'Cast' }));
    const dialog = await screen.findByRole('dialog', { name: 'End Concentration' });
    expect(dialog).toHaveTextContent('Lyra is already concentrating on Bless.');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('los avisos sin combate también van en inglés', () => {
    queryResults.set('combat:playerView', null);
    view();
    expect(screen.getByText('Combat hasn’t started yet.')).toBeInTheDocument();
    expect(spanishLeftovers()).toEqual([]);
  });

  it('en español el principal es el español, con el inglés debajo', async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ terms: 'es' });
    setBilingual();
    view();
    expect(screen.getByText('Concentrado: Bendición')).toBeInTheDocument();
    expect(screen.getByText('Desventaja en ataques.')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Mesa' }));
    const goblin = screen.getByText('Guerrero goblin A').closest('li')!;
    expect(goblin.querySelector('small')).toHaveTextContent('Goblin Warrior A');
    expect(screen.getByText('Lyra recibe 4 de daño.')).toBeInTheDocument();
  });
});

describe('reacciones (§6.11)', () => {
  const box = () => within(modalOf()).queryByRole('checkbox', { name: 'Usar mi reacción' });
  async function attack(user: ReturnType<typeof userEvent.setup>) {
    view();
    await user.click(screen.getByRole('button', { name: /Daga/ }));
  }

  it('en mi turno no hay casilla', async () => {
    const user = userEvent.setup();
    await attack(user);
    expect(box()).not.toBeInTheDocument();
  });

  it.each([
    ['otro', { current: 'g1' }],
    ['enemigo oculto', { current: null, enemyTurn: true }],
  ])('fuera de turno (%s) está marcada y manda useReaction', async (_, turn) => {
    const user = userEvent.setup();
    setView(turn);
    await attack(user);
    expect(box()).toBeChecked();
    await user.click(within(modalOf()).getByRole('button', { name: 'Sin objetivo' }));
    expect(box()).toBeChecked();
    mutation('roll').mockResolvedValueOnce({ eventId: 'a', kept: 9, rolls: [9], total: 14 });
    await user.click(within(modalOf()).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('roll')).toHaveBeenCalledWith(expect.objectContaining({ useReaction: true }));
    expect(box()).not.toBeInTheDocument();
  });

  it('a 0 PV avisa y empieza desmarcada; gastada no hay casilla', async () => {
    const user = userEvent.setup();
    setView({ current: 'g1', combatants: [lyra({ hp: 0 }), mon('g1', 'Goblin')] });
    await attack(user);
    expect(box()).not.toBeChecked();
    expect(modalOf()).toHaveTextContent('No puedes reaccionar');
    // Lo que elige se conserva aunque el estado cambie con el diálogo abierto.
    await user.click(box()!);
    setView({ current: 'g1', combatants: [lyra(), mon('g1', 'Goblin')] });
    act(() => useSettingsStore.setState({ terms: 'en' }));
    act(() => useSettingsStore.setState({ terms: 'es' }));
    await user.click(within(modalOf()).getByRole('button', { name: 'Sin objetivo' }));
    // Ya puede reaccionar, y la casilla sigue como la dejó.
    expect(box()).toBeChecked();
    expect(modalOf()).not.toHaveTextContent('No puedes reaccionar');
    setView({ current: 'g1', combatants: [lyra({ reactionUsed: true }), mon('g1', 'Goblin')] });
    // El mock no es reactivo: cambiar de idioma y volver repinta la pantalla.
    act(() => useSettingsStore.setState({ terms: 'en' }));
    act(() => useSettingsStore.setState({ terms: 'es' }));
    expect(box()).not.toBeInTheDocument();
    expect(modalOf()).toHaveTextContent('Ya usaste tu reacción');
  });

  it('el chip gasta la reacción; usada no se toca; en la ronda 0 no está', async () => {
    const user = userEvent.setup();
    const { unmount } = view();
    await user.click(screen.getByRole('button', { name: 'Reacción disponible' }));
    expect(mutation('setReaction')).toHaveBeenCalledWith({ combatantId: 'lyra', used: true });
    unmount();
    setView({ combatants: [lyra({ reactionUsed: true })] });
    const used = view();
    expect(screen.getByText('Reacción usada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reacción usada' })).not.toBeInTheDocument();
    used.unmount();
    setView({ round: 0 });
    view();
    expect(screen.queryByText('Reacción disponible')).not.toBeInTheDocument();
  });

  it('el conjuro lanzado fuera de turno la gasta y el diálogo no vuelve a preguntar', async () => {
    const user = userEvent.setup();
    setView({ current: 'g1' });
    view();
    await user.click(screen.getByRole('tab', { name: 'Hechizos' }));
    await user.click(screen.getByRole('button', { name: /Rayo de escarcha/ }));
    expect(box()).toBeChecked();
    mutation('castSpell').mockResolvedValueOnce({
      spell: {
        name: 'Rayo de escarcha',
        level: 0,
        resolution: 'attack',
        damage: '1d8',
        damageType: 'frío',
      },
    });
    await user.click(within(modalOf()).getByRole('button', { name: /^Lanzar/ }));
    expect(mutation('castSpell')).toHaveBeenCalledWith(
      expect.objectContaining({ useReaction: true }),
    );
    await screen.findByRole('heading', { name: '¿A quién atacas?' });
    expect(box()).not.toBeInTheDocument();
  });

  it.each([
    ['Acción', false],
    ['Reacción, que llevas a cabo al ser atacado', true],
  ])('en mi turno, un conjuro con tiempo "%s" muestra la casilla: %s', async (time, shown) => {
    const user = userEvent.setup();
    setSheet({ spells: [SPELL({ time })] });
    view();
    await user.click(screen.getByRole('tab', { name: 'Hechizos' }));
    await user.click(screen.getByRole('button', { name: /Bola de fuego/ }));
    expect(box() !== null).toBe(shown);
  });

  it('en inglés no mezcla idiomas', async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ terms: 'en' });
    setSheet({
      attacks: [
        { name: 'Dagger', bonus: 5, damage: '1d4+3', damageType: 'perforante', note: null },
      ],
      spells: [],
      features: '',
    });
    setView({ current: 'g1', combatants: [lyra({ hp: 0 }), mon('g1', 'Goblin')] });
    queryResults.set('combat:playerLog', []);
    view();
    expect(screen.getByRole('button', { name: 'Reaction available' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Dagger/ }));
    expect(within(modalOf()).getByRole('checkbox', { name: 'Use my Reaction' })).not.toBeChecked();
    expect(spanishLeftovers()).toEqual([]);
    useSettingsStore.setState({ terms: 'es' });
  });
});

describe('modo guía (§9.5)', () => {
  beforeEach(() => useSettingsStore.setState({ guide: true, guideCollapsed: false, terms: 'es' }));
  afterEach(() => useSettingsStore.setState({ guide: true, guideCollapsed: false, terms: 'es' }));

  const card = () => screen.getByRole('region', { name: 'Guía' });
  const marks = () => screen.queryAllByRole('button', { name: /^Qué (es|son) / });
  const help = (term: string, root: HTMLElement = document.body) =>
    within(root).getByRole('button', { name: `Qué es ${term}` });

  it('en mi turno: qué puedo hacer, con la velocidad en pies y la lista de acciones', async () => {
    const user = userEvent.setup();
    view();
    const head = within(card()).getByRole('button', { name: 'Es tu turno. Puedes:' });
    expect(head).toHaveAttribute('aria-expanded', 'true');
    expect(card()).toHaveTextContent('Moverte: hasta 30 pies.');
    expect(card()).toHaveTextContent('Una acción adicional: si algo te la da.');
    expect(card()).not.toHaveTextContent('Terminar turno');
    expect(within(card()).queryByRole('button', { name: /^Qué/ })).not.toBeInTheDocument();
    const actions = within(card()).getByRole('button', { name: 'Ver acciones' });
    const glossary = within(card()).getByRole('button', { name: 'Glosario' });
    expect(glossary.parentElement).toBe(actions.parentElement);
    expect(actions).toHaveAttribute('aria-expanded', 'false');
    await user.click(actions);
    expect(actions).toHaveAttribute('aria-expanded', 'true');
    expect(card()).toHaveTextContent('Destrabarse');
    await user.click(head);
    expect(head).toHaveAccessibleName('Guía');
  });

  it.each(['grappled', 'restrained'])('con %s no puede moverse', (conditionKey) => {
    setView({
      combatants: [lyra({ conditions: [{ conditionKey, duration: { kind: 'manual' } }] })],
    });
    view();
    expect(card()).toHaveTextContent('Moverte: ahora no: tu velocidad es 0.');
    expect(card()).not.toHaveTextContent('pies');
  });

  it('sin la hoja todavía no inventa la velocidad', () => {
    queryResults.delete('characters:get');
    view();
    expect(card()).toHaveTextContent('Moverte: hasta donde dé tu velocidad.');
  });

  it.each([
    ['ready', {}, 'No es tu turno. Si ocurre algo, puedes usar tu reacción.'],
    ['spent', { reactionUsed: true }, 'Ya usaste tu reacción. Vuelve cuando empiece tu turno.'],
    ['dying', { hp: 0 }, 'salvación contra muerte'],
    ['stable', { hp: 0, stable: true }, 'estás estable'],
    ['dead', { hp: 0, dead: true }, 'Tu personaje ha muerto.'],
    [
      'incapacitated',
      { conditions: [{ conditionKey: 'stunned', duration: { kind: 'manual' } }] },
      'Ahora no puedes hacer acciones ni reacciones.',
    ],
    // 0 PV manda sobre Incapacitado.
    [
      'dying',
      { hp: 0, conditions: [{ conditionKey: 'unconscious', duration: { kind: 'manual' } }] },
      'salvación contra muerte',
    ],
  ])('estado %s', (kind, over, text) => {
    setView({ current: 'thorin', combatants: [lyra(over), pc('thorin', 'Thorin')] });
    view();
    expect(card()).toHaveAttribute('data-guide', kind);
    expect(card()).toHaveTextContent(text);
    expect(within(card()).queryByRole('button', { name: 'Ver acciones' })).not.toBeInTheDocument();
    expect(within(card()).getByRole('button', { name: 'Guía' })).toBeInTheDocument();
    expect(within(card()).queryByRole('button', { name: /^Qué/ })).not.toBeInTheDocument();
  });

  it('el turno de un enemigo oculto es solo "no es tu turno"', () => {
    setView({ current: null, enemyTurn: true, combatants: [lyra()] });
    view();
    expect(card()).toHaveAttribute('data-guide', 'ready');
    expect(card().textContent).not.toMatch(/enemigo|oculto/i);
  });

  it('en la fase de iniciativa explica la iniciativa', () => {
    setView({ round: 0, current: null, combatants: [lyra({ initiative: undefined })] });
    view();
    expect(card()).toHaveAttribute('data-guide', 'initiative');
    expect(card()).toHaveTextContent('La iniciativa decide el orden de los turnos');
  });

  it('plegada se queda en una línea y lo recuerda', async () => {
    const user = userEvent.setup();
    const first = view();
    const head = within(card()).getByRole('button', { name: 'Es tu turno. Puedes:' });
    await user.click(head);
    expect(head).toHaveAttribute('aria-expanded', 'false');
    expect(head).toHaveAccessibleName('Guía');
    expect(card().textContent).not.toContain('Es tu turno');
    expect(useSettingsStore.getState().guideCollapsed).toBe(true);
    first.unmount();
    view();
    expect(card().textContent).not.toContain('Es tu turno');
  });

  it('glosario desde la tarjeta: orden alfabético, búsqueda sin acentos y foco devuelto', async () => {
    const user = userEvent.setup();
    view();
    const opener = within(card()).getByRole('button', { name: 'Glosario' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Glosario' });
    const terms = () =>
      within(dialog)
        .queryAllByRole('heading', { level: 3 })
        .map((h) => h.textContent!);
    expect(terms()).toEqual([...terms()].sort((a, b) => a.localeCompare(b, 'es')));
    const search = within(dialog).getByRole('searchbox', { name: 'Buscar en el glosario' });
    await user.type(search, 'CONCENTRACION');
    expect(terms()).toContain('Concentración');
    await user.clear(search);
    await user.type(search, 'zzz');
    expect(within(dialog).getByRole('status')).toHaveTextContent('No encontramos ningún término.');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('un término lleva al glosario completo y el foco vuelve a su "?"', async () => {
    const user = userEvent.setup();
    view();
    const mark = help('CA');
    await user.click(mark);
    const dialog = screen.getByRole('dialog', { name: 'CA (clase de armadura)' });
    expect(within(dialog).getByRole('button', { name: 'Cerrar' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Ver glosario completo' }));
    expect(screen.getByRole('dialog', { name: 'Glosario' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(mark).toHaveFocus();
  });

  it('los "?" de cabecera, hoja y conjuros nunca van dentro de otro control', async () => {
    const user = userEvent.setup();
    view();
    for (const term of ['CA', 'Iniciativa', 'CD', 'PV']) expect(help(term)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Hoja' }));
    for (const term of ['Competencia', 'el modificador', 'Salvación', 'Prueba de habilidad']) {
      expect(help(term)).toBeInTheDocument();
    }
    for (const mark of marks()) {
      expect(mark.parentElement!.closest('button, label, a')).toBeNull();
      expect(mark).toHaveAttribute('type', 'button');
    }
    await user.click(screen.getByRole('tab', { name: 'Hechizos' }));
    expect(screen.getAllByRole('button', { name: 'Qué es un espacio de conjuro' })).toHaveLength(1);
  });

  it('el chip de reacción la sigue gastando', async () => {
    const user = userEvent.setup();
    setView({ current: 'thorin' });
    view();
    await user.click(screen.getByRole('button', { name: 'Reacción disponible' }));
    expect(mutation('setReaction')).toHaveBeenCalledWith({ combatantId: 'lyra', used: true });
  });

  it('en el diálogo de dados el "?" no tira ni lo cierra, y Escape cierra solo la hoja', async () => {
    const user = userEvent.setup();
    view();
    await user.click(screen.getByRole('button', { name: /Daga/ }));
    const dice = screen.getByRole('dialog', { name: 'Daga' });
    await user.click(help('CA', dice));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'CA (clase de armadura)' })).toBeNull();
    expect(dice).toBeInTheDocument();

    await user.click(within(dice).getByRole('button', { name: 'Sin objetivo' }));
    const mark = help('Ventaja y desventaja', dice);
    await user.click(mark);
    expect(screen.getByRole('dialog', { name: 'Ventaja y desventaja' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(dice).toBeInTheDocument();
    expect(mark).toHaveFocus();
    expect(mutation('roll')).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('apagado no hay tarjeta, ni "?", ni envoltorios', async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ guide: false });
    view();
    expect(screen.queryByRole('region', { name: 'Guía' })).not.toBeInTheDocument();
    expect(marks()).toEqual([]);
    const ac = screen.getByRole('group', { name: 'Clase de armadura 16' });
    expect(ac.parentElement!.firstElementChild).toBe(ac);
    await user.click(screen.getByRole('tab', { name: 'Hoja' }));
    expect(marks()).toEqual([]);
    await user.click(screen.getByRole('tab', { name: 'Hechizos' }));
    expect(marks()).toEqual([]);
    await user.click(screen.getByRole('tab', { name: 'Acciones' }));
    await user.click(screen.getByRole('button', { name: /Daga/ }));
    expect(marks()).toEqual([]);
  });

  it('en inglés la tarjeta y el glosario van enteros en inglés', async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ terms: 'en' });
    setSheet({
      attacks: [{ name: 'Dagger', bonus: 5, damage: '1d4+3', damageType: 'perforante' }],
      spells: [],
      features: '',
    });
    setView({ combatants: [lyra()] });
    queryResults.set('combat:playerLog', []);
    view();
    const guide = screen.getByRole('region', { name: 'Guide' });
    expect(guide).toHaveTextContent('Move: up to 30 feet.');
    await user.click(within(guide).getByRole('button', { name: 'See actions' }));
    expect(screen.getByRole('button', { name: 'What is AC' })).toBeInTheDocument();
    await user.click(within(guide).getByRole('button', { name: 'Glossary' }));
    expect(screen.getByRole('dialog', { name: 'Glossary' })).toHaveAttribute('lang', 'en');
    expect(spanishLeftovers()).toEqual([]);
  });
});

describe('efectos de área (§6.12)', () => {
  type User = ReturnType<typeof userEvent.setup>;
  async function castSpellNamed(user: User, name: RegExp, result: Record<string, unknown>) {
    await user.click(screen.getByRole('tab', { name: 'Hechizos' }));
    await user.click(screen.getByRole('button', { name }));
    mutation('castSpell').mockResolvedValueOnce(result);
    await user.click(within(modalOf()).getByRole('button', { name: /^Lanzar/ }));
  }
  const fireball = (over: Record<string, unknown> = {}) => ({
    name: 'Bola de fuego',
    level: 3,
    resolution: 'save',
    saveAbility: 'dex',
    damage: '8d6',
    damageType: 'fuego',
    scaling: '1d6 más por nivel.',
    ...over,
  });
  const effect = (over: Partial<AreaEffect> = {}): AreaEffect => ({
    _id: 'fx1' as never,
    canManage: false,
    name: 'Bola de fuego',
    nameEn: 'Fireball',
    casterId: null,
    saveAbility: 'dex',
    dc: 15,
    damage: null,
    targets: [{ combatantId: 'lyra' as never, status: 'pending', isMine: true }],
    ...over,
  });
  const mine = (over: Partial<AreaEffect> = {}) => effect({ canManage: true, ...over });
  afterEach(() => useSettingsStore.setState({ terms: 'es' }));

  it('dados sumados, nota del nivel superior y objetivos con aliados y quien lanza', async () => {
    const user = userEvent.setup();
    setSheet({ slots: { '4': { total: 1, used: 0 } } });
    view();
    await castSpellNamed(user, /Bola de fuego/, {
      spell: fireball(),
      area: { dc: 16, saveAbility: 'dex', onSave: 'half' },
      damageFormula: '9d6',
      damageScaled: true,
    });
    expect(dialogProps().draft).toMatchObject({
      dc: 16,
      formula: '9d6',
      scaled: true,
      scalingNote: 'A nivel superior: 1d6 más por nivel.',
    });
    // Incluye a quien lanza y a los aliados, sin CA ni PV.
    const targets = dialogProps().targets;
    expect(targets.map((x) => x.id)).toEqual(['lyra', 'thorin', 'g1', 'g2']);
    expect(targets.every((x) => x.stats === undefined && x.hidden === undefined)).toBe(true);
    await user.click(screen.getByRole('button', { name: 'salir del área' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['es', 'Hechizos', /^Lanzar/, /no tiene característica de lanzamiento/],
    ['en', 'Spells', /^Cast/, /no spellcasting ability/],
  ] as const)(
    'sin característica de lanzamiento avisa y deja el diálogo de daño (%s)',
    async (lang, tab, cast, warning) => {
      const user = userEvent.setup();
      useSettingsStore.setState({ terms: lang });
      setSheet({ spellAbility: null });
      queryResults.set('catalog:spellTextEn', null);
      view();
      await user.click(screen.getByRole('tab', { name: tab }));
      await user.click(screen.getByRole('button', { name: /Bola de fuego|Fireball/ }));
      mutation('castSpell').mockResolvedValueOnce({
        spell: fireball(),
        area: { dc: null, saveAbility: 'dex', onSave: 'half' },
        damageFormula: '8d6',
        damageScaled: false,
      });
      await user.click(within(modalOf()).getByRole('button', { name: cast }));
      expect(await screen.findByText(warning)).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: 'area' })).not.toBeInTheDocument();
    },
  );

  it('una salvación sin daño no abre nada', async () => {
    const user = userEvent.setup();
    view();
    await castSpellNamed(user, /Bola de fuego/, {
      spell: fireball({ damage: undefined }),
      area: null,
      damageFormula: null,
      damageScaled: null,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    [true, '2d8', false],
    [null, '1d8', true],
  ])('conjuro de ataque (damageScaled %s): tira %s; nota: %s', async (scaled, formula, note) => {
    const user = userEvent.setup();
    view();
    await castSpellNamed(user, /Rayo de escarcha/, {
      spell: {
        name: 'Rayo de escarcha',
        level: 0,
        resolution: 'attack',
        damage: '1d8',
        damageType: 'frío',
        scaling: 'Mejora de truco.',
      },
      area: null,
      damageFormula: formula,
      damageScaled: scaled,
    });
    await user.click(await screen.findByRole('button', { name: 'Sin objetivo' }));
    expect(screen.queryByText(/A nivel superior: Mejora/) !== null).toBe(note);
    mutation('roll').mockResolvedValueOnce({ kept: 15, rolls: [15], total: 22, critical: false });
    await user.click(screen.getByRole('button', { name: 'Tirar en la app' }));
    mutation('roll').mockResolvedValueOnce({ eventId: 'r2', total: 7, formula });
    await user.click(await screen.findByRole('button', { name: 'Tirar daño en la app' }));
    expect(mutation('roll')).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'damage', formula }),
    );
  });

  it('solo con la consulta: la tarjeta es de quien puede gestionar y abre el efecto', async () => {
    const user = userEvent.setup();
    setView({ area: effect() });
    const { rerender } = view();
    expect(screen.queryByRole('button', { name: 'ver efecto' })).not.toBeInTheDocument();

    const fx = mine({ targets: [] });
    setView({ area: fx });
    rerender(<PlayerCombat encounterId={E} />);
    await user.click(screen.getByRole('button', { name: 'ver efecto' }));
    expect(dialogProps().draft).toBeNull();
    expect(dialogProps().effect).toEqual(fx);
  });

  it('solo pide las salvaciones pendientes de sus personajes', () => {
    setView({
      area: mine({
        targets: [
          { combatantId: 'lyra' as never, status: 'success', isMine: true },
          { combatantId: 'thorin' as never, status: 'pending', isMine: false },
        ],
      }),
    });
    view();
    expect(screen.queryByRole('button', { name: /^salvar/ })).not.toBeInTheDocument();
  });

  it('tira la salvación con la app y dice si supera', async () => {
    const user = userEvent.setup();
    setView({ area: effect() });
    view();
    await user.click(screen.getByRole('button', { name: 'salvar Lyra' }));
    expect(within(modalOf()).getByText('Salvación de Destreza · CD 15')).toBeInTheDocument();
    mutation('rollAreaSave').mockResolvedValueOnce({
      success: true,
      kept: 14,
      bonus: 2,
      total: 16,
      dc: 15,
    });
    await user.click(within(modalOf()).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('rollAreaSave')).toHaveBeenCalledWith({
      effectId: 'fx1',
      combatantId: 'lyra',
      source: 'app',
      mode: 'normal',
      physical: undefined,
    });
    expect(await within(modalOf()).findByText('Supera la CD 15')).toBeInTheDocument();
  });

  it('con dado físico y desventaja manda los dos d20 y dice si falla', async () => {
    const user = userEvent.setup();
    setView({ area: effect({ name: null, nameEn: null, dc: null }) });
    view();
    await user.click(screen.getByRole('button', { name: 'salvar Lyra' }));
    expect(
      within(modalOf()).getByRole('heading', { name: 'Salvación de Destreza' }),
    ).toBeInTheDocument();
    mutation('rollAreaSave').mockResolvedValueOnce({
      success: false,
      kept: 3,
      bonus: 2,
      total: 5,
      dc: 15,
    });
    await user.click(within(modalOf()).getByRole('button', { name: 'Desventaja' }));
    await user.type(within(modalOf()).getByLabelText('Primer d20 físico'), '3');
    await user.type(within(modalOf()).getByLabelText('Segundo d20 físico'), '12');
    await user.click(within(modalOf()).getByRole('button', { name: 'Usar dado físico' }));
    expect(mutation('rollAreaSave')).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'physical', mode: 'disadvantage', physical: [3, 12] }),
    );
    expect(await within(modalOf()).findByText('No supera la CD 15')).toBeInTheDocument();
  });

  const autoFail = { success: false, autoFail: true, kept: 0, bonus: 0, total: 0, dc: 15 };

  it.each([
    ['es', 'Tirar en la app', 'Falla sin tirar'],
    ['en', 'Roll in the app', 'Fails without rolling'],
  ] as const)(
    'si un estado la hace fallar, no enseña un dado con 0 (%s)',
    async (lang, roll, text) => {
      const user = userEvent.setup();
      useSettingsStore.setState({ terms: lang });
      setSheet({ attacks: [] });
      queryResults.set('combat:playerLog', []);
      setView({ area: effect() });
      view();
      await user.click(screen.getByRole('button', { name: 'salvar Lyra' }));
      mutation('rollAreaSave').mockResolvedValueOnce(autoFail);
      await user.click(within(modalOf()).getByRole('button', { name: roll }));
      expect(await within(modalOf()).findByText(text)).toBeInTheDocument();
      expect(within(modalOf()).queryByText('0')).not.toBeInTheDocument();
      if (lang === 'en') expect(within(modalOf()).queryByText(/Falla|Salvación/)).toBeNull();
    },
  );

  it('desde el diálogo de área va a tirar y vuelve a él', async () => {
    const user = userEvent.setup();
    setView({ area: mine() });
    view();
    await user.click(screen.getByRole('button', { name: 'ver efecto' }));
    await user.click(screen.getByRole('button', { name: 'tirar lyra' }));
    expect(screen.queryByRole('dialog', { name: 'area' })).not.toBeInTheDocument();
    await user.click(within(modalOf()).getByRole('button', { name: 'Cerrar' }));
    expect(screen.getByRole('dialog', { name: 'area' })).toBeInTheDocument();
  });

  it('si el efecto se cierra mientras tira, el diálogo de área no vuelve', async () => {
    const user = userEvent.setup();
    setView({ area: mine() });
    const { rerender } = view();
    await user.click(screen.getByRole('button', { name: 'ver efecto' }));
    await user.click(screen.getByRole('button', { name: 'tirar lyra' }));
    setView({ area: null });
    rerender(<PlayerCombat encounterId={E} />);
    await user.click(within(modalOf()).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
