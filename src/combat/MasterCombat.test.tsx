import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConvexError } from 'convex/values';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStatusContext } from '../auth/status';
import { routes } from '../routes';
import { useSettingsStore } from '../store/settings';
import { mutationMocks, queryResults, resetConvexMock } from '../test/convexMock';
import { spanishLeftovers } from '../test/spanishSweep';

vi.mock('convex/react', async () => {
  const m = await import('../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});
vi.mock('../convex', () => ({ hasBackend: true }));
vi.mock('@convex-dev/auth/react', () => ({ useAuthActions: () => ({ signOut: vi.fn() }) }));

const PATH = '/campanas/k1/encuentros/e1/combate';

function renderAt(path = PATH) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthStatusContext.Provider value={{ isLoading: false, isAuthenticated: true }}>
      <RouterProvider router={router} />
    </AuthStatusContext.Provider>,
  );
  return router;
}

const mutation = (name: string) => {
  const fn = mutationMocks.get(`combat:${name}`);
  if (!fn) throw new Error(`no se llamó a useMutation(${name})`);
  return fn;
};

const token = { kind: 'pool', key: 'goblin', color: 'rojo' };
const NO_TRAITS = { resist: [], vuln: [], immune: [] };

function person(id: string, name: string, over: Record<string, unknown> = {}) {
  return {
    _id: id,
    kind: 'pc',
    name,
    initiative: 15,
    initMod: 2,
    hp: 20,
    hpMax: 30,
    hpTemp: 0,
    ac: 16,
    acRevealed: false,
    hidden: false,
    defeated: false,
    deathSaves: { successes: 0, failures: 0 },
    tokenView: { kind: 'pool', key: 'mage', color: 'azul' },
    sub: 'Elfo · Mago 5',
    attacks: [],
    traits: NO_TRAITS,
    conditions: [],
    reactionUsed: false,
    reactions: [],
    ...over,
  };
}
function monster(id: string, name: string, over: Record<string, unknown> = {}) {
  return person(id, name, {
    kind: 'monster',
    hp: 10,
    hpMax: 10,
    ac: 15,
    initiative: 10,
    tokenView: token,
    sub: 'Feérico · VD 1/4',
    attacks: [
      { name: 'Cimitarra', bonus: 4, damage: '1d6+2', damageType: 'cortante', note: null },
      { name: 'Arco corto', bonus: 4, damage: '1d6+2', damageType: 'perforante', note: null },
    ],
    ...over,
  });
}

type Over = { round?: number; current?: string; last?: unknown; combatants?: unknown[] };
function setView(over: Over = {}) {
  const combatants = over.combatants ?? [
    person('lyra', 'Lyra', { initiative: 19 }),
    person('thorin', 'Thorin', { initiative: 12, sub: 'Enano · Guerrero 3' }),
    monster('g1', 'Guerrero goblin A'),
    monster('g2', 'Guerrero goblin B'),
    monster('ogro', 'Ogro A', { hidden: true, hp: 59, hpMax: 59, ac: 11 }),
  ];
  const round = over.round ?? 2;
  queryResults.set('combat:masterView', {
    encounter: {
      _id: 'e1',
      campaignId: 'k1',
      name: 'Emboscada en la mina',
      status: 'active',
      round,
      version: 9,
      currentCombatantId: round === 0 ? undefined : (over.current ?? 'lyra'),
    },
    campaign: { _id: 'k1', name: 'La Mina Perdida', showMonsterAc: false },
    combatants,
    lastUndoable:
      over.last === undefined
        ? { eventId: 'ev9', type: 'damage', text: 'Lyra recibe 4 de daño.' }
        : over.last,
  });
}

beforeEach(() => {
  resetConvexMock();
  queryResults.set('profiles:me', { userId: 'u1', displayName: 'Ana', email: 'a@b.c' });
  queryResults.set('encounters:get', {
    encounter: {
      _id: 'e1',
      name: 'Emboscada en la mina',
      status: 'active',
      round: 2,
      campaignId: 'k1',
    },
    campaign: { _id: 'k1', name: 'La Mina Perdida' },
    openSession: { _id: 's1' },
    max: 25,
    combatants: [],
  });
  queryResults.set('combat:masterLog', [
    {
      eventId: 'ev9',
      version: 9,
      type: 'damage',
      round: 2,
      text: 'Lyra recibe 4 de daño.',
      undone: false,
      at: 1,
    },
    {
      eventId: 'ev8',
      version: 8,
      type: 'damage',
      round: 1,
      text: 'Thorin recibe 9 de daño.',
      undone: true,
      at: 0,
    },
  ]);
  queryResults.set('bestiary:list', {
    total: 1,
    max: 200,
    types: [],
    items: [
      {
        id: 'm1',
        name: 'Orco',
        ac: 13,
        hp: 15,
        token: { kind: 'pool', key: 'orc', color: 'rojo' },
      },
    ],
  });
  setView();
});

const strip = () => screen.getByRole('list', { name: 'Orden de iniciativa' });
const pick = async (user: ReturnType<typeof userEvent.setup>, name: RegExp | string) => {
  const list = await screen.findByRole('list', { name: 'Orden de iniciativa' });
  await user.click(within(list).getByRole('button', { name }));
};

describe('acceso', () => {
  it('quien no es el Master no ve el combate', async () => {
    queryResults.set('encounters:get', null);
    renderAt();
    expect(await screen.findByRole('alert')).toHaveTextContent('No encontramos este combate');
    expect(screen.queryByText('Siguiente turno')).not.toBeInTheDocument();
  });

  it('un encuentro terminado lo dice, y uno preparado vuelve al constructor', async () => {
    queryResults.set('encounters:get', {
      encounter: { _id: 'e1', name: 'x', status: 'ended', round: 3, campaignId: 'k1' },
      campaign: { _id: 'k1', name: 'c' },
    });
    renderAt();
    expect(await screen.findByRole('heading', { name: 'El combate terminó' })).toBeInTheDocument();
  });
});

describe('fase de iniciativa (ronda 0)', () => {
  const pending = () =>
    setView({
      round: 0,
      combatants: [
        person('lyra', 'Lyra', { initiative: undefined }),
        person('thorin', 'Thorin', { initiative: 12 }),
        monster('g1', 'Guerrero goblin A'),
      ],
    });

  it('mientras falte una iniciativa, "Empezar ronda 1" está desactivado y lo explica', async () => {
    pending();
    renderAt();
    expect(await screen.findByText('Esperando tirada…')).toBeInTheDocument();
    const start = screen.getByRole('button', { name: 'Empezar ronda 1' });
    expect(start).toBeDisabled();
    expect(screen.getByText('Falta la iniciativa de: Lyra.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Siguiente turno' })).not.toBeInTheDocument();
  });

  it('el Master escribe la iniciativa de un jugador con setInitiative', async () => {
    const user = userEvent.setup();
    pending();
    renderAt();
    await screen.findByText('Esperando tirada…');
    await user.type(screen.getByLabelText('Iniciativa de Lyra'), '17');
    const row = screen.getByLabelText('Iniciativa de Lyra').closest('li')!;
    await user.click(within(row).getByRole('button', { name: 'Fijar' }));
    expect(mutation('setInitiative')).toHaveBeenCalledWith({ combatantId: 'lyra', initiative: 17 });
  });

  it('una iniciativa que no es número se rechaza sin llamar al servidor', async () => {
    const user = userEvent.setup();
    pending();
    renderAt();
    await screen.findByText('Esperando tirada…');
    const row = screen.getByLabelText('Iniciativa de Lyra').closest('li')!;
    await user.click(within(row).getByRole('button', { name: 'Fijar' }));
    expect(within(row).getByRole('alert')).toHaveTextContent('Escribe un número entero.');
    expect(mutationMocks.get('combat:setInitiative')).not.toHaveBeenCalled();
  });

  it('con todos listos se activa y llama a beginRounds', async () => {
    const user = userEvent.setup();
    setView({
      round: 0,
      combatants: [person('lyra', 'Lyra'), monster('g1', 'Guerrero goblin A')],
    });
    renderAt();
    const start = await screen.findByRole('button', { name: 'Empezar ronda 1' });
    expect(start).toBeEnabled();
    await user.click(start);
    expect(mutation('beginRounds')).toHaveBeenCalledWith({ encounterId: 'e1' });
  });
});

describe('barra de turno', () => {
  it('muestra la ronda y a quien tiene el turno, con los ocultos marcados', async () => {
    renderAt();
    expect((await screen.findByText('Ronda')).nextElementSibling).toHaveTextContent('2');
    expect(within(strip()).getByRole('button', { name: 'Lyra, en turno' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(within(strip()).getByRole('button', { name: 'Ogro A, oculto' })).toBeInTheDocument();
  });

  it('"Siguiente turno" manda el combatiente esperado; la tecla N hace lo mismo, salvo dentro de un campo', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Siguiente turno' }));
    expect(mutation('nextTurn')).toHaveBeenCalledWith({
      encounterId: 'e1',
      expectedCombatantId: 'lyra',
    });
    await user.keyboard('n');
    expect(mutation('nextTurn')).toHaveBeenCalledTimes(2);
    await user.type(screen.getByLabelText('Cantidad'), 'n');
    expect(mutation('nextTurn')).toHaveBeenCalledTimes(2);
  });

  it('un error del servidor sale como aviso arriba', async () => {
    const user = userEvent.setup();
    renderAt();
    const button = await screen.findByRole('button', { name: 'Siguiente turno' });
    mutation('nextTurn').mockRejectedValueOnce(new ConvexError('El combate no está en curso.'));
    await user.click(button);
    expect(await screen.findByText('El combate no está en curso.')).toBeInTheDocument();
  });

  it('Deshacer lleva en su title el texto del evento y manda su id; Ctrl+Z también', async () => {
    const user = userEvent.setup();
    renderAt();
    const undo = await screen.findByRole('button', { name: 'Deshacer' });
    expect(undo).toHaveAttribute('title', 'Lyra recibe 4 de daño.');
    await user.click(undo);
    expect(mutation('undo')).toHaveBeenCalledWith({ encounterId: 'e1', eventId: 'ev9' });
    await user.keyboard('{Control>}z{/Control}');
    expect(mutation('undo')).toHaveBeenCalledTimes(2);
  });

  it('sin nada que deshacer, el botón está desactivado', async () => {
    setView({ last: null });
    renderAt();
    expect(await screen.findByRole('button', { name: 'Deshacer' })).toBeDisabled();
  });

  it('reordena por teclado: botón "Mover después" y Alt + flecha en la franja', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Mover Lyra después en el orden' }));
    expect(mutation('reorder')).toHaveBeenCalledWith({
      encounterId: 'e1',
      order: ['thorin', 'lyra', 'g1', 'g2', 'ogro'],
    });
    expect(screen.getByRole('button', { name: 'Mover Lyra antes en el orden' })).toBeDisabled();

    within(strip()).getByRole('button', { name: 'Thorin' }).focus();
    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');
    expect(mutation('reorder')).toHaveBeenLastCalledWith({
      encounterId: 'e1',
      order: ['thorin', 'lyra', 'g1', 'g2', 'ogro'],
    });
  });
});

describe('panel de inspección', () => {
  it('empieza en quien tiene el turno y cambia al elegir otro en la franja', async () => {
    const user = userEvent.setup();
    renderAt();
    expect(await screen.findByRole('heading', { name: 'Lyra' })).toBeInTheDocument();
    expect(screen.getByText('Elfo · Mago 5')).toBeInTheDocument();
    await pick(user, 'Guerrero goblin A');
    expect(screen.getByRole('heading', { name: 'Guerrero goblin A' })).toBeInTheDocument();
    expect(screen.getByText('Feérico · VD 1/4')).toBeInTheDocument();
    expect(screen.getByLabelText('Armadura 15')).toBeInTheDocument();
  });

  it('aplica daño y cura con la cantidad escrita', async () => {
    const user = userEvent.setup();
    renderAt();
    await pick(user, 'Guerrero goblin A');
    await user.type(screen.getByLabelText('Cantidad'), '7');
    await user.click(screen.getByRole('button', { name: 'Daño' }));
    expect(mutation('applyDamage')).toHaveBeenCalledWith({
      combatantId: 'g1',
      amount: 7,
      damageType: undefined,
      ignoreTraits: undefined,
    });
    // La cantidad se vacía tras aplicarla.
    await waitFor(() => expect(screen.getByLabelText('Cantidad')).toHaveValue(null));
    await user.type(screen.getByLabelText('Cantidad'), '3');
    await user.click(screen.getByRole('button', { name: 'Curar' }));
    expect(mutation('heal')).toHaveBeenCalledWith({ combatantId: 'g1', amount: 3 });
  });

  it('sin una cantidad válida no llama al servidor', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Daño' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe una cantidad entera mayor que 0.');
    expect(mutationMocks.get('combat:applyDamage')).not.toHaveBeenCalled();
  });

  it('avisa de la resistencia del objetivo y permite anularla a mano', async () => {
    const user = userEvent.setup();
    setView({
      combatants: [
        person('lyra', 'Lyra'),
        monster('g1', 'Guerrero goblin A', { traits: { resist: ['fuego'], vuln: [], immune: [] } }),
      ],
    });
    renderAt();
    await pick(user, 'Guerrero goblin A');
    await user.selectOptions(screen.getByLabelText('Tipo de daño'), 'fuego');
    await user.type(screen.getByLabelText('Cantidad'), '9');
    const note = screen.getByText(/tiene resistencia/).closest('div')!;
    expect(note).toHaveTextContent('resistencia');
    expect(note).toHaveTextContent('9 pasa a 4');
    await user.click(screen.getByRole('checkbox', { name: 'Anular a mano' }));
    await user.click(screen.getByRole('button', { name: 'Daño' }));
    expect(mutation('applyDamage')).toHaveBeenCalledWith({
      combatantId: 'g1',
      amount: 9,
      damageType: 'fuego',
      ignoreTraits: true,
    });
  });

  it('da PV temporales (regla del mayor) o los fija', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.type(await screen.findByLabelText('PV temporales'), '5');
    await user.click(screen.getByRole('button', { name: 'Dar PV temporales' }));
    expect(mutation('setTempHp')).toHaveBeenCalledWith({
      combatantId: 'lyra',
      amount: 5,
      replace: false,
    });
    await user.type(screen.getByLabelText('PV temporales'), '0');
    await user.click(screen.getByRole('button', { name: 'Fijar' }));
    expect(mutation('setTempHp')).toHaveBeenLastCalledWith({
      combatantId: 'lyra',
      amount: 0,
      replace: true,
    });
  });

  it('añade un estado con N rondas y lo quita con la ×', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByRole('heading', { name: 'Lyra' });
    await user.selectOptions(screen.getByLabelText('Estado'), 'poisoned');
    await user.selectOptions(screen.getByLabelText('Duración'), 'rounds');
    const rounds = screen.getByLabelText('Número de rondas');
    await user.clear(rounds);
    await user.type(rounds, '2');
    await user.click(screen.getByRole('button', { name: 'Añadir estado' }));
    expect(mutation('addCondition')).toHaveBeenCalledWith({
      combatantId: 'lyra',
      conditionKey: 'poisoned',
      level: undefined,
      duration: { kind: 'rounds', n: 2 },
      custom: undefined,
    });
  });

  it('añade Cansancio con nivel y un estado "hasta superar una salvación"', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByRole('heading', { name: 'Lyra' });
    await user.selectOptions(screen.getByLabelText('Estado'), 'exhaustion');
    await user.clear(screen.getByLabelText('Nivel de Cansancio'));
    await user.type(screen.getByLabelText('Nivel de Cansancio'), '3');
    await user.selectOptions(screen.getByLabelText('Duración'), 'untilSave');
    await user.selectOptions(screen.getByLabelText('Característica de la salvación'), 'wis');
    await user.clear(screen.getByLabelText('CD de la salvación'));
    await user.type(screen.getByLabelText('CD de la salvación'), '14');
    await user.click(screen.getByRole('button', { name: 'Añadir estado' }));
    expect(mutation('addCondition')).toHaveBeenCalledWith({
      combatantId: 'lyra',
      conditionKey: 'exhaustion',
      level: 3,
      duration: { kind: 'untilSave', ability: 'wis', dc: 14 },
      custom: undefined,
    });
  });

  it('"hasta el final del próximo turno de X" y un estado personalizado', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByRole('heading', { name: 'Lyra' });
    await user.selectOptions(screen.getByLabelText('Estado'), 'custom');
    await user.type(screen.getByLabelText('Nombre del estado personalizado'), 'Bendecido');
    await user.selectOptions(screen.getByLabelText('Duración'), 'untilEndOfTurn');
    await user.selectOptions(
      screen.getByLabelText('Criatura cuyo turno termina el estado'),
      'thorin',
    );
    await user.click(screen.getByRole('button', { name: 'Añadir estado' }));
    expect(mutation('addCondition')).toHaveBeenCalledWith(
      expect.objectContaining({
        conditionKey: 'custom',
        duration: { kind: 'untilEndOfTurn', combatantId: 'thorin' },
        custom: expect.objectContaining({ name: 'Bendecido' }),
      }),
    );
  });

  it('un valor de rondas no válido se rechaza antes de llamar al servidor', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByRole('heading', { name: 'Lyra' });
    await user.selectOptions(screen.getByLabelText('Duración'), 'rounds');
    await user.clear(screen.getByLabelText('Número de rondas'));
    await user.type(screen.getByLabelText('Número de rondas'), '0');
    await user.click(screen.getByRole('button', { name: 'Añadir estado' }));
    expect(screen.getByRole('alert')).toHaveTextContent('entre 1 y 100');
    expect(mutationMocks.get('combat:addCondition')).not.toHaveBeenCalled();
  });

  it('muestra los estados con su duración y los quita', async () => {
    const user = userEvent.setup();
    setView({
      combatants: [
        person('lyra', 'Lyra', {
          conditions: [
            { _id: 'c1', conditionKey: 'poisoned', duration: { kind: 'rounds', n: 2 } },
            {
              _id: 'c2',
              conditionKey: 'charmed',
              duration: { kind: 'none' },
              orphaned: true,
              sourceCombatantId: 'thorin',
            },
          ],
        }),
        person('thorin', 'Thorin'),
      ],
    });
    renderAt();
    expect(
      await screen.findByRole('button', { name: 'Quitar Envenenado a Lyra' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('2 rondas')).toHaveTextContent('2');
    expect(screen.getByRole('note')).toHaveTextContent('concentración de Thorin');
    await user.click(screen.getByRole('button', { name: 'Quitar Envenenado a Lyra' }));
    expect(mutation('removeCondition')).toHaveBeenCalledWith({ conditionId: 'c1' });
  });

  it('concentración: "Romper" la termina', async () => {
    const user = userEvent.setup();
    setView({
      combatants: [
        person('lyra', 'Lyra', { concentration: 'Bendición' }),
        person('thorin', 'Thorin'),
      ],
    });
    renderAt();
    expect(await screen.findByText('Concentrado: Bendición')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Romper' }));
    expect(mutation('endConcentration')).toHaveBeenCalledWith({ combatantId: 'lyra' });
  });

  it('las tiradas pendientes se resuelven en el diálogo de dados', async () => {
    const user = userEvent.setup();
    setView({
      combatants: [
        person('lyra', 'Lyra', {
          pending: [{ kind: 'concentration', dc: 12, spell: 'Bendición' }],
        }),
        person('thorin', 'Thorin'),
      ],
    });
    renderAt();
    await user.click(
      await screen.findByRole('button', { name: /Tirar: Salvación de concentración/ }),
    );
    const dialog = screen.getByRole('dialog');
    mutation('resolvePending').mockResolvedValueOnce({
      eventId: 'e',
      kept: 14,
      total: 16,
      dc: 12,
      success: true,
    });
    await user.click(within(dialog).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('resolvePending')).toHaveBeenCalledWith({
      combatantId: 'lyra',
      kind: 'concentration',
      conditionId: undefined,
      source: 'app',
      mode: 'normal',
      physical: undefined,
    });
    expect(await within(dialog).findByText('Supera la CD 12')).toBeInTheDocument();
  });

  it('oculta las salvaciones contra muerte con PV y contadores a cero', async () => {
    renderAt();
    await screen.findByRole('heading', { name: 'Lyra' });
    expect(
      screen.queryByRole('region', { name: 'Salvaciones contra muerte' }),
    ).not.toBeInTheDocument();
  });

  it('muestra la franja con la letra de la instancia', async () => {
    renderAt();
    const list = await screen.findByRole('list', { name: 'Orden de iniciativa' });
    const names = [...list.querySelectorAll('li')].map((li) => li.textContent);
    expect(names.join('|')).toMatch(/GuerreroA.*GuerreroB.*OgroA/);
  });

  it('PJ: ajusta a mano las salvaciones contra muerte', async () => {
    const user = userEvent.setup();
    setView({
      combatants: [
        person('lyra', 'Lyra', { hp: 0, deathSaves: { successes: 1, failures: 0 } }),
        person('thorin', 'Thorin'),
      ],
    });
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Éxito 2' }));
    expect(mutation('setDeathSaves')).toHaveBeenCalledWith({ combatantId: 'lyra', successes: 2 });
    await user.click(screen.getByRole('button', { name: 'Éxito 1' }));
    expect(mutation('setDeathSaves')).toHaveBeenLastCalledWith({
      combatantId: 'lyra',
      successes: 0,
    });
    await user.click(screen.getByRole('button', { name: 'Marcar estable' }));
    expect(mutation('setDeathSaves')).toHaveBeenLastCalledWith({
      combatantId: 'lyra',
      stable: true,
    });
    await user.click(screen.getByRole('button', { name: 'Marcar muerto' }));
    expect(mutation('setDeathSaves')).toHaveBeenLastCalledWith({ combatantId: 'lyra', dead: true });
  });

  it('controles de monstruo: revelar, revelar CA y retirar', async () => {
    const user = userEvent.setup();
    renderAt();
    await pick(user, /Ogro A/);
    await user.click(screen.getByRole('button', { name: 'Revelar a los jugadores' }));
    expect(mutation('setHidden')).toHaveBeenCalledWith({ combatantId: 'ogro', hidden: false });
    await user.click(screen.getByRole('button', { name: 'Revelar CA' }));
    expect(mutation('setAcRevealed')).toHaveBeenCalledWith({ combatantId: 'ogro', revealed: true });
    await user.click(screen.getByRole('button', { name: 'Retirar' }));
    expect(mutation('retireCombatant')).toHaveBeenCalledWith({
      combatantId: 'ogro',
      retired: true,
    });
  });

  it('ajustes manuales: fijar PV e iniciativa', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByRole('heading', { name: 'Lyra' });
    await user.click(screen.getByText('Ajustes manuales'));
    await user.type(screen.getByLabelText('Fijar PV actuales'), '12');
    await user.click(screen.getByRole('button', { name: 'Fijar PV' }));
    expect(mutation('setHp')).toHaveBeenCalledWith({ combatantId: 'lyra', hp: 12 });
    await user.type(screen.getByLabelText('Fijar iniciativa'), '18');
    await user.click(screen.getByRole('button', { name: 'Fijar iniciativa' }));
    expect(mutation('setInitiative')).toHaveBeenCalledWith({ combatantId: 'lyra', initiative: 18 });
  });
});

describe('columna derecha', () => {
  it('el Bestiario añade al combate oculto y el registro marca lo deshecho', async () => {
    const user = userEvent.setup();
    renderAt();
    expect(await screen.findByText('CA 13 · 15 PV')).toBeInTheDocument();
    mutation('addCombatant').mockResolvedValueOnce({ initiative: 12 });
    await user.click(screen.getByRole('button', { name: 'Añadir Orco al combate' }));
    expect(mutation('addCombatant')).toHaveBeenCalledWith({
      encounterId: 'e1',
      kind: 'monster',
      monsterId: 'm1',
      hidden: true,
    });
    expect(await screen.findByText('Orco entra oculto, con 12 de iniciativa.')).toBeInTheDocument();

    const log = screen.getByRole('list', { name: 'Registro de combate' });
    expect(within(log).getByText('R2')).toBeInTheDocument();
    expect(within(log).getByText('Thorin recibe 9 de daño.').tagName).toBe('S');
    expect(within(log).getByText('(deshecho)')).toBeInTheDocument();
  });
});

describe('diálogo de dados', () => {
  const open = async (
    user: ReturnType<typeof userEvent.setup>,
    target: RegExp | null = /^Lyra/,
    attack = 'Cimitarra',
  ) => {
    await pick(user, 'Guerrero goblin A');
    await user.click(screen.getByRole('button', { name: `Tirar ${attack}` }));
    const dlg = screen.getByRole('dialog');
    if (target !== null) await user.click(within(dlg).getByRole('button', { name: target }));
    return dlg;
  };
  const attackRoll = (over: Record<string, unknown> = {}) => ({
    eventId: 'ev-a',
    kept: 15,
    rolls: [15],
    total: 19,
    critical: false,
    fumble: false,
    ...over,
  });

  it('primero pide el objetivo, sin preselección, con CA y PV; "Cambiar" vuelve a la lista', async () => {
    const user = userEvent.setup();
    renderAt();
    const dlg = await open(user, null);
    expect(within(dlg).getByRole('heading', { name: '¿A quién atacas?' })).toBeInTheDocument();
    expect(within(dlg).queryByRole('button', { name: 'Tirar en la app' })).not.toBeInTheDocument();
    const enemies = within(within(dlg).getByRole('group', { name: 'Enemigos' })).getAllByRole(
      'button',
    );
    expect(enemies.map((b) => b.textContent)).toEqual([
      'Lyra CA 16 · PV 20/30',
      'Thorin CA 16 · PV 20/30',
    ]);
    expect(enemies[0]).toHaveFocus();
    const allies = within(dlg).getByRole('group', { name: 'Aliados' });
    expect(within(allies).getByRole('button', { name: /^Ogro A/ })).toHaveTextContent(
      'CA 11 · PV 59/59 (oculto)',
    );
    expect(within(allies).queryByRole('button', { name: /goblin A/ })).not.toBeInTheDocument();

    await user.click(enemies[1]!);
    expect(within(dlg).getByText('Thorin').closest('span')).toHaveTextContent('Contra Thorin');
    await user.click(within(dlg).getByRole('button', { name: 'Cambiar' }));
    await user.click(within(dlg).getByRole('button', { name: /^Lyra/ }));
    expect(within(dlg).getByText('Lyra').closest('span')).toHaveTextContent('Contra Lyra');
    mutation('roll').mockResolvedValueOnce(attackRoll({ hit: true }));
    await user.click(within(dlg).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('roll')).toHaveBeenCalledWith(
      expect.objectContaining({ targetCombatantId: 'lyra' }),
    );
    expect(await within(dlg).findByText('Acierta')).toBeInTheDocument();
    expect(within(dlg).queryByRole('button', { name: 'Cambiar' })).not.toBeInTheDocument();
  });

  it('no lista muertos ni retirados, y sin enemigos lo dice', async () => {
    const user = userEvent.setup();
    setView({
      combatants: [
        person('lyra', 'Lyra', { dead: true }),
        person('thorin', 'Thorin', { retired: true }),
        monster('g1', 'Guerrero goblin A'),
      ],
    });
    renderAt();
    const dlg = await open(user, null);
    expect(within(dlg).getByText('No quedan enemigos en pie.')).toBeInTheDocument();
    expect(within(dlg).queryByRole('button', { name: /Lyra|Thorin/ })).not.toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Sin objetivo' })).toHaveFocus();
  });

  it('"Sin objetivo": no compara, y las filas salen al aplicar el daño', async () => {
    const user = userEvent.setup();
    renderAt();
    const dlg = await open(user, /^Sin objetivo$/);
    mutation('roll').mockResolvedValueOnce(attackRoll());
    await user.click(within(dlg).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('roll').mock.lastCall![0]).toHaveProperty('targetCombatantId', undefined);
    expect(within(dlg).queryByText(/Acierta|Falla/)).not.toBeInTheDocument();
    mutation('roll').mockResolvedValueOnce({ eventId: 'ev-d', total: 7, formula: '1d6+2' });
    await user.click(within(dlg).getByRole('button', { name: 'Tirar daño en la app' }));
    await user.click(await within(dlg).findByRole('button', { name: /^Thorin/ }));
    mutation('applyDamage').mockResolvedValueOnce({ adjusted: 7, effect: 'none' });
    await user.click(within(dlg).getByRole('button', { name: 'Aplicar 7 a Thorin' }));
    expect(mutation('applyDamage')).toHaveBeenCalledWith(
      expect.objectContaining({ combatantId: 'thorin' }),
    );
  });

  it('si falla ofrece Cerrar o tirar daño igualmente', async () => {
    const user = userEvent.setup();
    renderAt();
    const dlg = await open(user);
    mutation('roll').mockResolvedValueOnce(attackRoll({ hit: false }));
    await user.click(within(dlg).getByRole('button', { name: 'Tirar en la app' }));
    expect(await within(dlg).findByText('Falla')).toBeInTheDocument();
    expect(within(dlg).getAllByRole('button', { name: 'Cerrar' })).toHaveLength(1);
    expect(within(dlg).getByRole('button', { name: 'Cerrar' })).toHaveFocus();
    expect(
      within(dlg).queryByRole('button', { name: 'Tirar daño en la app' }),
    ).not.toBeInTheDocument();
    await user.click(within(dlg).getByRole('button', { name: 'Tirar daño igualmente' }));
    expect(within(dlg).getByRole('button', { name: 'Tirar daño en la app' })).toHaveFocus();
  });

  it('si el elegido cae antes de tirar, hay que elegir otra vez', async () => {
    const user = userEvent.setup();
    renderAt();
    const dlg = await open(user);
    setView({
      combatants: [
        person('lyra', 'Lyra', { retired: true }),
        person('thorin', 'Thorin'),
        monster('g1', 'Guerrero goblin A'),
      ],
      current: 'g1',
    });
    // El mock no es reactivo: cambiar de idioma y volver repinta la pantalla.
    act(() => useSettingsStore.setState({ terms: 'en' }));
    act(() => useSettingsStore.setState({ terms: 'es' }));
    expect(
      await within(dlg).findByRole('heading', { name: '¿A quién atacas?' }),
    ).toBeInTheDocument();
    expect(within(dlg).queryByText(/Contra/)).not.toBeInTheDocument();
  });

  it('ataque con el dado de la app, daño y aplicar daño al objetivo elegido', async () => {
    const user = userEvent.setup();
    renderAt();
    const dlg = await open(user);
    expect(within(dlg).getByRole('heading', { name: 'Cimitarra' })).toBeInTheDocument();
    expect(within(dlg).getByText('Guerrero goblin A')).toBeInTheDocument();
    expect(within(dlg).getByTestId('d20')).toHaveTextContent('?');

    mutation('roll').mockResolvedValueOnce(attackRoll());
    await user.click(within(dlg).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('roll')).toHaveBeenCalledWith({
      encounterId: 'e1',
      combatantId: 'g1',
      kind: 'attack',
      label: 'Cimitarra',
      labelEn: 'Cimitarra',
      bonus: 4,
      dc: undefined,
      targetCombatantId: 'lyra',
      source: 'app',
      mode: 'normal',
      physical: undefined,
      // El goblin ataca en el turno de Lyra: gasta su reacción (§6.11).
      useReaction: true,
    });
    expect(await within(dlg).findByText('(15 + 4 · dado de la app)')).toBeInTheDocument();
    expect(within(dlg).getByTestId('d20')).toHaveTextContent('15');

    mutation('roll').mockResolvedValueOnce({
      eventId: 'ev-d',
      total: 7,
      formula: '1d6+2',
      critical: false,
    });
    await user.click(within(dlg).getByRole('button', { name: 'Tirar daño en la app' }));
    expect(mutation('roll')).toHaveBeenLastCalledWith({
      encounterId: 'e1',
      combatantId: 'g1',
      kind: 'damage',
      label: 'Cimitarra',
      labelEn: 'Cimitarra',
      formula: '1d6+2',
      critical: false,
      damageType: 'cortante',
      source: 'app',
      physicalDice: undefined,
    });

    // "Cambiar objetivo" enseña las mismas filas y vuelve a aplicar.
    await user.click(await within(dlg).findByRole('button', { name: 'Cambiar objetivo' }));
    expect(within(dlg).queryByRole('button', { name: /^Guerrero goblin A/ })).toBeNull();
    expect(within(dlg).queryByRole('button', { name: 'Sin objetivo' })).toBeNull();
    await user.click(within(dlg).getByRole('button', { name: /^Thorin/ }));
    expect(within(dlg).getByRole('button', { name: 'Aplicar 7 a Thorin' })).toBeInTheDocument();
    await user.click(within(dlg).getByRole('button', { name: 'Cambiar objetivo' }));
    await user.click(within(dlg).getByRole('button', { name: /^Lyra/ }));
    expect(within(dlg).queryByRole('combobox')).not.toBeInTheDocument();
    // El objetivo cae con el golpe: el aviso lo sigue nombrando.
    mutation('applyDamage').mockImplementationOnce(async () => {
      setView({
        combatants: [
          person('lyra', 'Lyra', { dead: true }),
          person('thorin', 'Thorin'),
          monster('g1', 'Guerrero goblin A'),
        ],
      });
      return { adjusted: 7, effect: 'none' };
    });
    await user.click(within(dlg).getByRole('button', { name: 'Aplicar 7 a Lyra' }));
    expect(mutation('applyDamage')).toHaveBeenCalledWith({
      combatantId: 'lyra',
      rollEventId: 'ev-d',
      sourceCombatantId: 'g1',
    });
    expect(await within(dlg).findByText(/Daño aplicado a Lyra: 7/)).toBeInTheDocument();
    await user.click(within(dlg).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('dado físico: valida el d20 con un mensaje claro y manda el valor', async () => {
    const user = userEvent.setup();
    renderAt();
    const dlg = await open(user);
    const input = within(dlg).getByLabelText('Resultado del d20 físico');
    await user.click(within(dlg).getByRole('button', { name: 'Usar dado físico' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('Escribe el resultado del d20.');
    await user.type(input, '25');
    await user.click(within(dlg).getByRole('button', { name: 'Usar dado físico' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent(
      'El d20 debe dar un valor entre 1 y 20.',
    );
    expect(mutationMocks.get('combat:roll')).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, '14');
    mutation('roll').mockResolvedValueOnce(attackRoll({ kept: 14, rolls: [14], total: 18 }));
    await user.click(within(dlg).getByRole('button', { name: 'Usar dado físico' }));
    expect(mutation('roll')).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'physical', physical: [14], mode: 'normal' }),
    );
    expect(await within(dlg).findByText('(14 + 4 · dado físico)')).toBeInTheDocument();
  });

  it('con ventaja pide dos dados físicos y los manda con el modo', async () => {
    const user = userEvent.setup();
    renderAt();
    const dlg = await open(user);
    await user.click(within(dlg).getByRole('button', { name: 'Ventaja' }));
    expect(within(dlg).getByRole('button', { name: 'Ventaja' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.type(within(dlg).getByLabelText('Primer d20 físico'), '8');
    await user.click(within(dlg).getByRole('button', { name: 'Usar dado físico' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('escribe los dos d20');
    await user.type(within(dlg).getByLabelText('Segundo d20 físico'), '17');
    mutation('roll').mockResolvedValueOnce(attackRoll({ kept: 17, rolls: [8, 17], total: 21 }));
    await user.click(within(dlg).getByRole('button', { name: 'Usar dado físico' }));
    expect(mutation('roll')).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'physical', physical: [8, 17], mode: 'advantage' }),
    );
    expect(
      await within(dlg).findByText(/8 y 17 → 17 \+ 4 · dado físico · ventaja/),
    ).toBeInTheDocument();
  });

  it('con la app y desventaja manda el modo', async () => {
    const user = userEvent.setup();
    renderAt();
    const dlg = await open(user);
    await user.click(within(dlg).getByRole('button', { name: 'Desventaja' }));
    mutation('roll').mockResolvedValueOnce(attackRoll({ kept: 3, rolls: [9, 3], total: 7 }));
    await user.click(within(dlg).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('roll')).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'app', mode: 'disadvantage' }),
    );
  });

  it('un 20 natural es crítico: lo anuncia, duplica los dados y avisa en el dado físico', async () => {
    const user = userEvent.setup();
    renderAt();
    const dlg = await open(user);
    mutation('roll').mockResolvedValueOnce(
      attackRoll({ kept: 20, rolls: [20], total: 24, critical: true }),
    );
    await user.click(within(dlg).getByRole('button', { name: 'Tirar en la app' }));
    expect(await within(dlg).findByText('¡Crítico!')).toBeInTheDocument();
    expect(within(dlg).getByText(/Tira el doble de dados: 2d6\+2/)).toBeInTheDocument();

    // El rango válido con crítico es el de la fórmula duplicada (2..12 de dados).
    await user.type(within(dlg).getByLabelText('Suma de los dados físicos'), '30');
    await user.click(within(dlg).getByRole('button', { name: 'Usar dados físicos' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('entre 2 y 12');
    await user.clear(within(dlg).getByLabelText('Suma de los dados físicos'));
    await user.type(within(dlg).getByLabelText('Suma de los dados físicos'), '9');
    mutation('roll').mockResolvedValueOnce({
      eventId: 'ev-d',
      total: 11,
      formula: '2d6+2',
      critical: true,
    });
    await user.click(within(dlg).getByRole('button', { name: 'Usar dados físicos' }));
    expect(mutation('roll')).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'damage',
        critical: true,
        source: 'physical',
        physicalDice: 9,
      }),
    );
  });

  it('una pifia falla sola: no pide daño', async () => {
    const user = userEvent.setup();
    renderAt();
    const dlg = await open(user);
    mutation('roll').mockResolvedValueOnce(
      attackRoll({ kept: 1, rolls: [1], total: 5, fumble: true }),
    );
    await user.click(within(dlg).getByRole('button', { name: 'Tirar en la app' }));
    expect(
      await within(dlg).findByText(/Pifia: el ataque falla automáticamente/),
    ).toBeInTheDocument();
    expect(
      within(dlg).queryByRole('button', { name: 'Tirar daño en la app' }),
    ).not.toBeInTheDocument();
  });

  it('un error del servidor sale como aviso y deja el diálogo abierto', async () => {
    const user = userEvent.setup();
    renderAt();
    const dlg = await open(user);
    mutation('roll').mockRejectedValueOnce(
      new ConvexError('La CD debe ser un entero entre 1 y 40.'),
    );
    await user.click(within(dlg).getByRole('button', { name: 'Tirar en la app' }));
    expect(await screen.findByText('La CD debe ser un entero entre 1 y 40.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('Escape cierra el diálogo', async () => {
    const user = userEvent.setup();
    renderAt();
    await open(user);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('con el diálogo abierto, la tecla N no pasa el turno', async () => {
    const user = userEvent.setup();
    renderAt();
    await open(user);
    await user.keyboard('n');
    expect(mutationMocks.get('combat:nextTurn')).not.toHaveBeenCalled();
  });
});

describe('modo guía (§9.5)', () => {
  it('la vista del Master no lleva tarjeta ni "?", tampoco en el diálogo de dados', async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ guide: true, guideCollapsed: false });
    setView();
    renderAt();
    const guideless = () => {
      expect(screen.queryByRole('region', { name: 'Guía' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Qué es / })).not.toBeInTheDocument();
    };
    await screen.findByRole('list', { name: 'Orden de iniciativa' });
    guideless();
    await pick(user, /goblin A/);
    await user.click(screen.getByRole('button', { name: 'Tirar Cimitarra' }));
    guideless();
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Sin objetivo' }),
    );
    guideless();
  });
});

describe('terminar el combate', () => {
  it('pide confirmación, llama a endCombat y vuelve a la página del encuentro', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await user.click(await screen.findByRole('button', { name: 'Terminar combate' }));
    const dlg = screen.getByRole('dialog');
    expect(mutationMocks.get('combat:endCombat')).not.toHaveBeenCalled();
    await user.click(within(dlg).getByRole('button', { name: 'Terminar combate' }));
    expect(mutation('endCombat')).toHaveBeenCalledWith({ encounterId: 'e1' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/campanas/k1/encuentros/e1'));
  });

  it('Cancelar no termina nada', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Terminar combate' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mutationMocks.get('combat:endCombat')).not.toHaveBeenCalled();
  });
});

describe('atajos documentados', () => {
  it('el encabezado los explica en su title', async () => {
    renderAt();
    const hint = await screen.findByText('Atajos de teclado');
    expect(hint).toHaveAttribute('title', expect.stringContaining('N = siguiente turno'));
    expect(hint).toHaveAttribute('title', expect.stringContaining('Ctrl/Cmd + Z = deshacer'));
    void act;
  });
});

/** Un combate con monstruos de dos nombres, un PJ caído y un concentrador. */
function setBilingual(current = 'g1', round = 2) {
  const scimitar = { name: 'Cimitarra', bonus: 4, damage: '1d6+2', damageType: 'cortante' };
  const gob = (id: string, es: string, en: string, over: Record<string, unknown> = {}) =>
    monster(id, es, {
      nameEn: en,
      monsterId: 'mg',
      attacks: [{ ...scimitar, note: null }],
      ...over,
    });
  setView({
    round,
    current,
    last: {
      eventId: 'ev9',
      type: 'damage',
      text: 'Lyra recibe 4 de daño.',
      textEn: 'Lyra takes 4 damage.',
    },
    combatants: [
      person('lyra', 'Lyra', {
        nameEn: null,
        hp: 0,
        concentration: 'Bendición',
        concentrationEn: 'Bless',
        deathSaves: { successes: 1, failures: 0 },
        pending: [{ kind: 'death' }, { kind: 'concentration', spell: 'Bendición', dc: 10 }],
      }),
      gob('g1', 'Guerrero goblin A', 'Goblin Warrior A', {
        traits: { resist: ['fuego'], vuln: [], immune: [] },
        conditions: [
          { _id: 'x1', conditionKey: 'prone', duration: { kind: 'rounds', n: 2 } },
          {
            _id: 'x2',
            conditionKey: 'poisoned',
            duration: { kind: 'untilStartOfTurn', combatantId: 'g2' },
          },
        ],
      }),
      gob('g2', 'Jefe goblin A', 'Goblin Boss A', { hidden: true }),
    ],
  });
  queryResults.set('catalog:getMonster', {
    actions: [
      { name: 'Ataque múltiple', description: 'x' },
      { name: 'Cimitarra', description: 'y', bonus: 4 },
    ],
  });
  queryResults.set('catalog:monsterTextEn', {
    actions: [
      { name: 'Multiattack', text: 'Two attacks.' },
      { name: 'Scimitar', text: 'Melee attack.' },
    ],
  });
  queryResults.set('combat:masterLog', [
    {
      eventId: 'ev9',
      version: 9,
      type: 'damage',
      round: 2,
      text: 'Lyra recibe 4 de daño.',
      textEn: 'Lyra takes 4 damage.',
      undone: true,
      at: 1,
    },
  ]);
  queryResults.set('bestiary:list', {
    total: 1,
    max: 200,
    types: [],
    items: [
      {
        id: 'm1',
        name: 'Guerrero goblin',
        nameEn: 'Goblin Warrior',
        ac: 15,
        hp: 10,
        token: { kind: 'pool', key: 'goblin', color: 'rojo' },
      },
    ],
  });
}

/** Lo escrito a mano en este combate. */
const OWN = ['Emboscada en la mina', 'La Mina Perdida'];

describe('términos en inglés (§9.3)', () => {
  beforeEach(() => useSettingsStore.setState({ terms: 'en' }));
  afterEach(() => useSettingsStore.setState({ terms: 'es' }));

  const enStrip = () => screen.findByRole('list', { name: 'Initiative order' });

  it('el panel del monstruo va entero en inglés, con el nombre español debajo', async () => {
    const user = userEvent.setup();
    setBilingual();
    renderAt();
    const heading = await screen.findByRole('heading', { level: 2, name: /Goblin Warrior A/ });
    expect(heading.querySelector('small')).toHaveTextContent('Guerrero goblin A');
    expect(screen.getByText('Fey · CR 1/4')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Give Temp HP' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reveal AC' })).toBeInTheDocument();
    expect(screen.getByText('Scimitar')).toBeInTheDocument();
    expect(screen.getByText("until the start of Goblin Boss A's turn")).toBeInTheDocument();
    expect(screen.getByText('Lyra takes 4 damage.')).toBeInTheDocument();
    // La tira distingue dos monstruos que empiezan igual.
    const strip = await enStrip();
    expect(strip).toHaveTextContent('WarriorA');
    expect(strip).toHaveTextContent('BossA');
    expect(spanishLeftovers(OWN)).toEqual([]);

    await user.selectOptions(screen.getByLabelText('Damage Type'), 'Fire');
    await user.type(screen.getByLabelText('Amount'), '9');
    await user.click(screen.getByRole('button', { name: 'Damage' }));
    expect(mutation('applyDamage')).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 9, damageType: 'fuego' }),
    );
    expect(spanishLeftovers(OWN)).toEqual([]);
  });

  it('el PJ caído, sus tiradas pendientes y el diálogo de dados van en inglés', async () => {
    const user = userEvent.setup();
    setBilingual('lyra');
    renderAt();
    expect(await screen.findByText('Concentration: Bless')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Success 1' })).toBeInTheDocument();
    expect(spanishLeftovers(OWN)).toEqual([]);
    await user.click(screen.getByRole('button', { name: /^Roll: Concentration Saving Throw/ }));
    expect(
      screen.getByRole('heading', { name: 'Concentration Saving Throw (Bless)' }),
    ).toBeInTheDocument();
    expect(spanishLeftovers(OWN)).toEqual([]);
  });

  it('el ataque del monstruo se lee en inglés y envía las dos etiquetas', async () => {
    const user = userEvent.setup();
    setBilingual();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Roll Scimitar' }));
    expect(screen.getByRole('heading', { name: 'Who are you attacking?' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Enemies' })).toHaveTextContent('AC 16 · HP');
    expect(spanishLeftovers(OWN)).toEqual([]);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Lyra/ }));
    expect(spanishLeftovers(OWN)).toEqual([]);
    mutation('roll').mockResolvedValueOnce({
      eventId: 'e',
      kept: 10,
      rolls: [10],
      total: 14,
      hit: false,
    });
    await user.click(screen.getByRole('button', { name: 'Roll in the app' }));
    expect(mutation('roll')).toHaveBeenCalledWith(
      expect.objectContaining({ label: 'Cimitarra', labelEn: 'Scimitar' }),
    );
    expect(spanishLeftovers(OWN)).toEqual([]);
  });

  it('mientras llega el texto en inglés no enseña el español', async () => {
    setBilingual();
    queryResults.delete('catalog:monsterTextEn');
    renderAt();
    expect(await screen.findByRole('button', { name: 'Roll …' })).toBeDisabled();
    expect(screen.queryByText('Cimitarra')).not.toBeInTheDocument();
  });

  it('la fase de iniciativa va en inglés', async () => {
    setBilingual('g1', 0);
    renderAt();
    expect(await screen.findByRole('heading', { name: 'Initiative' })).toBeInTheDocument();
    expect(spanishLeftovers(OWN)).toEqual([]);
  });

  it('botones, atajos, avisos y confirmación de terminar también van en inglés', async () => {
    const user = userEvent.setup();
    setBilingual();
    renderAt();
    expect(await screen.findByRole('button', { name: 'Next turn' })).toBeInTheDocument();
    expect(screen.getByText('Keyboard shortcuts')).toHaveAttribute(
      'title',
      expect.stringContaining('N = next turn'),
    );
    await user.click(screen.getByRole('button', { name: 'End combat' }));
    const dialog = screen.getByRole('dialog', { name: 'End Combat' });
    expect(within(dialog).getByRole('button', { name: 'End combat' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(spanishLeftovers(OWN)).toEqual([]);
  });

  it('las pantallas sin combate también van en inglés', async () => {
    queryResults.set('encounters:get', null);
    renderAt();
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t find this combat');
    expect(spanishLeftovers()).toEqual([]);
  });

  it('en español el principal es el español, con el inglés debajo', async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ terms: 'es' });
    setBilingual();
    renderAt();
    const heading = await screen.findByRole('heading', { level: 2, name: /Guerrero goblin A/ });
    expect(heading.querySelector('small')).toHaveTextContent('Goblin Warrior A');
    expect(screen.getByText('Feérico · VD 1/4')).toBeInTheDocument();
    expect(screen.getByText('Lyra recibe 4 de daño.')).toBeInTheDocument();
    // La etiqueta en inglés se envía también con los términos en español.
    await user.click(screen.getByRole('button', { name: 'Tirar Cimitarra' }));
    await user.click(screen.getByRole('button', { name: 'Sin objetivo' }));
    mutation('roll').mockResolvedValueOnce({ eventId: 'e', kept: 10, rolls: [10], total: 14 });
    await user.click(screen.getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('roll')).toHaveBeenCalledWith(
      expect.objectContaining({ label: 'Cimitarra', labelEn: 'Scimitar' }),
    );
  });
});

describe('reacciones (§6.11)', () => {
  const view = (current: string, over: Record<string, unknown> = {}) =>
    setView({
      current,
      combatants: [
        person('lyra', 'Lyra'),
        monster('g1', 'Guerrero goblin A', {
          reactions: [{ name: 'Parada', text: 'Suma 2 a su CA.' }],
          ...over,
        }),
      ],
    });
  async function attack(user: ReturnType<typeof userEvent.setup>) {
    renderAt();
    await pick(user, /goblin A/);
    await user.click(screen.getByRole('button', { name: 'Tirar Cimitarra' }));
    return screen.getByRole('dialog');
  }
  const box = (dlg: HTMLElement) =>
    within(dlg).queryByRole('checkbox', { name: 'Usar su reacción' });
  const rollIt = async (user: ReturnType<typeof userEvent.setup>, dlg: HTMLElement) => {
    await user.click(within(dlg).getByRole('button', { name: 'Sin objetivo' }));
    await user.click(within(dlg).getByRole('button', { name: 'Tirar en la app' }));
  };

  it('en su turno no hay casilla', async () => {
    const user = userEvent.setup();
    view('g1');
    const dlg = await attack(user);
    expect(box(dlg)).not.toBeInTheDocument();
  });

  it('fuera de turno está marcada; desmarcada no manda useReaction', async () => {
    const user = userEvent.setup();
    view('lyra');
    const dlg = await attack(user);
    expect(box(dlg)).toBeChecked();
    await user.click(box(dlg)!);
    mutation('roll').mockResolvedValueOnce({ eventId: 'a', kept: 9, rolls: [9], total: 13 });
    await rollIt(user, dlg);
    expect(mutation('roll').mock.calls[0]![0].useReaction).toBeUndefined();
    expect(box(dlg)).not.toBeInTheDocument();
  });

  it.each([
    [{ reactionUsed: true }, 'Ya usó su reacción; vuelve al empezar su turno.', null],
    [
      { conditions: [{ _id: 'x', conditionKey: 'stunned', duration: { kind: 'none' } }] },
      'No puede reaccionar: tiene 0 PV o un estado que incluye Incapacitado.',
      false,
    ],
  ])('avisa sin bloquear (%#)', async (over, warning, checked) => {
    const user = userEvent.setup();
    view('lyra', over);
    const dlg = await attack(user);
    expect(within(dlg).getByText(warning)).toBeInTheDocument();
    if (checked === null) expect(box(dlg)).not.toBeInTheDocument();
    else expect(box(dlg)).not.toBeChecked();
    expect(within(dlg).getByRole('button', { name: 'Sin objetivo' })).toBeEnabled();
  });

  it('el chip del panel gasta y devuelve; la franja marca solo la usada', async () => {
    const user = userEvent.setup();
    view('g1');
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Reacción disponible' }));
    expect(mutation('setReaction')).toHaveBeenCalledWith({ combatantId: 'g1', used: true });
    expect(within(strip()).queryByRole('button', { name: /reacción usada/ })).toBeNull();
    view('g1', { reactionUsed: true });
    act(() => useSettingsStore.setState({ terms: 'en' }));
    act(() => useSettingsStore.setState({ terms: 'es' }));
    expect(within(strip()).getByRole('button', { name: /reacción usada/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reacción usada' }));
    expect(mutation('setReaction')).toHaveBeenLastCalledWith({ combatantId: 'g1', used: false });
  });

  it('"Usar" de una reacción de la ficha manda su nombre; sin reacciones no hay sección', async () => {
    const user = userEvent.setup();
    view('g1');
    renderAt();
    const section = await screen.findByRole('region', { name: 'Reacciones' });
    expect(section).toHaveTextContent('Suma 2 a su CA.');
    await user.click(within(section).getByRole('button', { name: 'Usar Parada' }));
    expect(mutation('setReaction')).toHaveBeenCalledWith({
      combatantId: 'g1',
      used: true,
      label: 'Parada',
      labelEn: undefined,
    });
    await pick(user, /Lyra/);
    expect(screen.queryByRole('region', { name: 'Reacciones' })).not.toBeInTheDocument();
  });

  it('en inglés no mezcla idiomas', async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ terms: 'en' });
    setBilingual();
    queryResults.set('catalog:monsterTextEn', {
      actions: [
        { name: 'Multiattack', text: 'Two attacks.' },
        { name: 'Scimitar', text: 'Melee attack.' },
      ],
      reactions: [{ name: 'Parry', text: 'Adds 2 to its AC.' }],
    });
    const combatants = (
      queryResults.get('combat:masterView') as { combatants: Record<string, unknown>[] }
    ).combatants;
    Object.assign(combatants[1]!, {
      reactions: [{ name: 'Parada', text: 'Suma 2 a su CA.' }],
      reactionUsed: true,
      monsterId: 'm1',
    });
    renderAt();
    const list = await screen.findByRole('list', { name: 'Initiative order' });
    await user.click(within(list).getByRole('button', { name: /Goblin Warrior A/ }));
    const section = screen.getByRole('region', { name: 'Reactions' });
    expect(section).toHaveTextContent('Adds 2 to its AC.');
    expect(screen.getByRole('button', { name: 'Reaction used' })).toBeInTheDocument();
    expect(spanishLeftovers(OWN)).toEqual([]);
    await user.click(within(section).getByRole('button', { name: 'Use Parry' }));
    expect(mutation('setReaction')).toHaveBeenCalledWith(
      expect.objectContaining({ label: 'Parada', labelEn: 'Parry' }),
    );
    useSettingsStore.setState({ terms: 'es' });
  });
});

describe('efectos de área (§6.12)', () => {
  const breath = {
    name: 'Aliento de ácido',
    nameEn: 'Acid Breath',
    ability: 'dex',
    dc: 18,
    formula: '12d8',
    damageType: 'ácido',
    onSave: 'half',
  };
  const open = {
    _id: 'fx1',
    canManage: true,
    name: 'Aliento de ácido',
    nameEn: 'Acid Breath',
    casterId: 'g1',
    saveAbility: 'dex',
    dc: 18,
    damage: { formula: '12d8', total: 54, damageType: 'ácido', onSave: 'half' },
    targets: [{ combatantId: 'lyra', status: 'pending', isMine: false }],
  };
  const view = (area: unknown = null, current = 'lyra') => {
    setView({
      current,
      combatants: [
        person('lyra', 'Lyra'),
        monster('g1', 'Dragón A', { saveActions: [breath] }),
        monster('ogro', 'Ogro A', { hidden: true }),
      ],
    });
    Object.assign(queryResults.get('combat:masterView') as object, { area });
  };
  async function panel(user: ReturnType<typeof userEvent.setup>) {
    renderAt();
    await pick(user, /Dragón A/);
    return screen.getByRole('region', { name: 'Acciones de área' });
  }

  it('lista la acción con característica, CD y dados', async () => {
    const user = userEvent.setup();
    view();
    const section = await panel(user);
    expect(section).toHaveTextContent('Aliento de ácido');
    expect(section).toHaveTextContent('Destreza');
    expect(section).toHaveTextContent('CD 18');
    expect(section).toHaveTextContent('12d8');
  });

  it('usarla abre el diálogo con los objetivos, ocultos incluidos, y la reacción', async () => {
    const user = userEvent.setup();
    view();
    const section = await panel(user);
    await user.click(within(section).getByRole('button', { name: 'Usar Aliento de ácido' }));
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByRole('checkbox', { name: /Ogro A/ })).toBeInTheDocument();
    expect(within(dlg).getByRole('checkbox', { name: /Dragón A/ })).toBeInTheDocument();
  });

  it('sin efecto abierto no hay tarjeta; con uno, "Ver" lo abre desde la consulta', async () => {
    const user = userEvent.setup();
    view(open);
    renderAt();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Ver' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Lyra');
  });

  it('con un efecto abierto, otra acción lo explica y ofrece verlo', async () => {
    const user = userEvent.setup();
    view(open);
    const section = await panel(user);
    await user.click(within(section).getByRole('button', { name: 'Usar Aliento de ácido' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(section).getByRole('status')).toHaveTextContent('Ya hay un efecto de área');
    await user.click(within(section).getByRole('button', { name: 'Ver el efecto abierto' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('tirar por un personaje abre los dados y al cerrar vuelve al efecto', async () => {
    const user = userEvent.setup();
    view(open);
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Ver' }));
    await user.click(screen.getByRole('button', { name: /Tirar.*Lyra/ }));
    const dice = screen.getByRole('dialog');
    expect(dice).toHaveTextContent('Aliento de ácido');
    mutation('rollAreaSave').mockResolvedValueOnce({
      success: true,
      kept: 17,
      bonus: 2,
      total: 19,
      dc: 18,
    });
    await user.click(within(dice).getByRole('button', { name: 'Tirar en la app' }));
    expect(mutation('rollAreaSave')).toHaveBeenCalledWith(
      expect.objectContaining({ effectId: 'fx1', combatantId: 'lyra', source: 'app' }),
    );
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Aplicar a todos' })).toBeDisabled();
  });

  it('en inglés la sección va entera en inglés', async () => {
    const user = userEvent.setup();
    useSettingsStore.setState({ terms: 'en' });
    view();
    renderAt();
    const list = await screen.findByRole('list', { name: 'Initiative order' });
    await user.click(within(list).getByRole('button', { name: /Dragón A/ }));
    const section = screen.getByRole('region', { name: 'Area actions' });
    expect(section).toHaveTextContent('Acid Breath');
    expect(section).toHaveTextContent('DC 18');
    expect(within(section).getByRole('button', { name: 'Use Acid Breath' })).toBeInTheDocument();
    useSettingsStore.setState({ terms: 'es' });
  });
});
