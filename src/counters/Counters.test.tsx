import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConvexError } from 'convex/values';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStatusContext } from '../auth/status';
import { Inspect } from '../combat/Inspect';
import { SheetTab } from '../combat/player/Tabs';
import { PlayerRest } from '../rest/PlayerRest';
import { RestResult } from '../rest/RestResult';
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

const rage = {
  id: 'r',
  name: 'Furia',
  key: 'rage',
  total: 3,
  used: 1,
  recharge: 'shortOne' as const,
};
const wand = { id: 'w', name: 'Wand', total: 30, used: 0, recharge: 'manual' as const };

const character = (over: Record<string, unknown> = {}) => ({
  _id: 'c1',
  isOwner: true,
  name: 'Krag',
  species: 'Orco',
  classes: [{ name: 'Bárbaro', level: 6 }],
  level: 6,
  abilities: { str: 16, dex: 14, con: 15, int: 8, wis: 12, cha: 10 },
  saveProfs: [],
  skillProfs: {},
  hpMax: 44,
  hp: 30,
  hpTemp: 0,
  ac: 14,
  speed: 9,
  initMod: 2,
  hitDice: {},
  deathSaves: { successes: 0, failures: 0 },
  spellAbility: null,
  slots: {},
  features: '',
  status: 'complete',
  editorStep: 8,
  exhaustion: 0,
  token: null,
  attacks: [],
  spells: [],
  counters: [rage, wand],
  inCombat: false,
  ...over,
});

beforeEach(() => {
  resetConvexMock();
  queryResults.set('profiles:me', { userId: 'u1', displayName: 'Ana', email: 'a@b.c' });
});

function renderAt(path: string, over: Record<string, unknown> = {}) {
  queryResults.set('characters:get', character(over));
  render(
    <AuthStatusContext.Provider value={{ isLoading: false, isAuthenticated: true }}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </AuthStatusContext.Provider>,
  );
}
const sheet = (over?: Record<string, unknown>) => renderAt('/personajes/c1', over);
const editor = (over?: Record<string, unknown>) => renderAt('/personajes/c1/editar?paso=7', over);
const mutation = (name: string) => mutationMocks.get(name)!;
const english = () => useSettingsStore.getState().setTerms('en');
const button = (name: string) => screen.getByRole('button', { name });

describe('ficha', () => {
  it('filas con texto, gasto con nombre accesible y sin doble envío', async () => {
    const user = userEvent.setup();
    sheet();
    expect(await screen.findByText('2 de 3')).toBeInTheDocument();
    expect(screen.getByText('1 en el corto, todos en el largo')).toBeInTheDocument();
    await user.dblClick(button('Usar Furia'));
    expect(mutation('characters:changeCounter')).toHaveBeenCalledTimes(1);
    expect(mutation('characters:changeCounter')).toHaveBeenCalledWith({
      characterId: 'c1',
      counterId: 'r',
      delta: 1,
    });
  });

  it('con más de 10 usos se escribe cuántos', async () => {
    const user = userEvent.setup();
    sheet();
    await user.click(await screen.findByRole('button', { name: 'Usar Wand' }));
    const input = screen.getByRole('spinbutton', { name: 'Cuántos usos de Wand gastas' });
    await user.type(input, '31{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('entre 1 y 30');
    await user.clear(input);
    await user.type(input, '12{Enter}');
    expect(mutation('characters:changeCounter')).toHaveBeenCalledWith({
      characterId: 'c1',
      counterId: 'w',
      delta: 12,
    });
    expect(button('Devolver Wand')).toBeDisabled();
  });

  it('sin usos, en combate, el error del servidor y el aviso de nivel', async () => {
    const user = userEvent.setup();
    sheet({ counters: [{ ...rage, used: 3 }] });
    expect(await screen.findByText('Sin usos')).toBeInTheDocument();
    expect(button('Usar Furia')).toBeDisabled();
    // Nivel 6: tocan 4 usos.
    expect(screen.getByText('Furia: por tu nivel serían 4 usos.')).toBeInTheDocument();
    mutationMocks
      .get('characters:changeCounter')!
      .mockRejectedValueOnce(new ConvexError('No se pudo.'));
    await user.click(button('Devolver Furia'));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo.');
    await user.click(button('Actualizar Furia'));
    expect(mutation('characters:saveCounters')).toHaveBeenCalledWith({
      characterId: 'c1',
      counters: [{ id: 'r', name: 'Furia', key: 'rage', total: 4, recharge: 'shortOne' }],
    });
  });

  it('con combate activo no deja gastar; el Master solo lee; vacía enlaza al editor', async () => {
    sheet({ inCombat: true });
    expect(await screen.findByRole('button', { name: 'Usar Furia' })).toBeDisabled();
    expect(screen.getByText(/gasta y devuelve los usos desde el combate/)).toBeInTheDocument();
  });

  it('el Master no tiene botones ni aviso', async () => {
    sheet({ isOwner: false });
    expect(await screen.findByText('2 de 3')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Usar|Actualizar/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/por tu nivel/)).not.toBeInTheDocument();
  });

  it('sin contadores, una línea que lleva al editor', async () => {
    sheet({ counters: [] });
    expect(await screen.findByRole('link', { name: 'Añadirlos en el editor' })).toHaveAttribute(
      'href',
      '/personajes/c1/editar?paso=7',
    );
  });
});

describe('editor, paso 7', () => {
  it('sugiere lo que falta, añade todos, propio con Intro sin pasar de paso, y quita', async () => {
    const user = userEvent.setup();
    editor({ counters: [rage] });
    const suggested = await screen.findByRole('group', { name: 'Sugeridos para tu personaje' });
    expect(within(suggested).queryByText('Furia')).not.toBeInTheDocument();
    await user.click(within(suggested).getByRole('button', { name: 'Añadir todos' }));
    expect(mutation('characters:saveCounters')).toHaveBeenCalledWith({
      characterId: 'c1',
      counters: [
        { id: 'r', name: 'Furia', key: 'rage', total: 3, recharge: 'shortOne' },
        { key: 'adrenaline-rush', name: 'Descarga de adrenalina', total: 3, recharge: 'short' },
        { key: 'relentless-endurance', name: 'Aguante incansable', total: 1, recharge: 'long' },
      ],
    });
    await act(() => new Promise((r) => setTimeout(r, 450)));
    await user.click(button('Añadir otro'));
    await user.type(screen.getByRole('textbox', { name: 'Nombre del contador' }), 'Poción{Enter}');
    expect(mutation('characters:saveCounters')).toHaveBeenLastCalledWith({
      characterId: 'c1',
      counters: [
        expect.objectContaining({ id: 'r' }),
        { name: 'Poción', total: 1, recharge: 'long' },
      ],
    });
    expect(mutation('characters:saveStep')).not.toHaveBeenCalled();
    await act(() => new Promise((r) => setTimeout(r, 450)));
    await user.click(button('Quitar Furia'));
    expect(mutation('characters:saveCounters')).toHaveBeenLastCalledWith({
      characterId: 'c1',
      counters: [],
    });
  });

  it('editar en inglés manda el nombre de la tabla y la clave', async () => {
    english();
    const user = userEvent.setup();
    editor();
    await user.click(await screen.findByRole('button', { name: 'Edit Rage' }));
    expect(screen.getByRole('textbox', { name: 'Counter name' })).toHaveValue('Rage');
    await user.click(button('Save counter'));
    expect(mutation('characters:saveCounters')).toHaveBeenCalledWith({
      characterId: 'c1',
      counters: [
        { id: 'r', name: 'Rage', key: 'rage', total: 3, recharge: 'shortOne' },
        { id: 'w', name: 'Wand', total: 30, recharge: 'manual' },
      ],
    });
  });
});

const me = { _id: 'k1', name: 'Krag' };

describe('en inglés no queda español (§9.3)', () => {
  beforeEach(english);

  it('ficha', async () => {
    sheet({ inCombat: true });
    await screen.findByText('Rage: at your level it would be 4 uses.');
    expect(spanishLeftovers()).toEqual([]);
  });

  it('editor', async () => {
    const user = userEvent.setup();
    editor({ counters: [rage] });
    await user.click(await screen.findByRole('button', { name: 'Add another' }));
    expect(screen.getByText('Suggested for your character')).toBeInTheDocument();
    expect(spanishLeftovers()).toEqual([]);
  });

  it('pestaña "Hoja": los usos van primero y se gastan en combate', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SheetTab
          me={me as never}
          sheet={character() as never}
          blocked={false}
          openDice={vi.fn()}
          openArea={vi.fn()}
          inRounds
          isMine={false}
        />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('heading')[0]).toHaveTextContent('Feature uses');
    await user.click(button('Use Rage'));
    expect(mutation('combat:changeCounter')).toHaveBeenCalledWith({
      combatantId: 'k1',
      counterId: 'r',
      delta: 1,
    });
    expect(spanishLeftovers()).toEqual([]);
  });

  it('inspección del Master', async () => {
    const user = userEvent.setup();
    const combatant = {
      ...me,
      kind: 'pc',
      initMod: 0,
      initiative: 10,
      hp: 20,
      hpMax: 30,
      hpTemp: 0,
      ac: 14,
      hidden: false,
      defeated: false,
      deathSaves: { successes: 0, failures: 0 },
      conditions: [],
      tokenView: null,
      sub: 'Orco · Bárbaro 6',
      attacks: [],
      traits: { resist: [], vuln: [], immune: [] },
      reactions: [],
      saveActions: [],
      classes: [{ name: 'Bárbaro', level: 6 }],
      counters: [rage],
    };
    const view = { encounter: { currentCombatantId: null }, combatants: [combatant], area: null };
    render(
      <Inspect
        view={view as never}
        combatant={combatant as never}
        onDice={vi.fn()}
        onMove={vi.fn()}
        onArea={vi.fn()}
        onViewArea={vi.fn()}
      />,
    );
    await user.click(button('Restore Rage'));
    expect(mutation('combat:changeCounter')).toHaveBeenCalledWith({
      combatantId: 'k1',
      counterId: 'r',
      delta: -1,
    });
    const section = screen.getByRole('region', { name: 'Feature uses' });
    expect(section).toHaveTextContent('2 of 3');
  });

  const change = { kind: 'counter' as const, name: 'Furia', key: 'rage', withClass: false, n: 1 };

  it('resultado y descanso corto', () => {
    const { unmount } = render(
      <RestResult
        kind="short"
        rows={[{ name: 'Krag', skipped: false, atMax: false, changes: [change] }]}
        onContinue={vi.fn()}
      />,
    );
    expect(screen.getByText('You regained 1 use of Rage.')).toBeInTheDocument();
    expect(spanishLeftovers()).toEqual([]);
    unmount();
    const rest = (kind: 'short' | 'long') => ({
      restId: 'x',
      kind,
      others: [],
      me: {
        characterId: 'c1',
        name: 'Krag',
        token: null,
        ready: false,
        hp: 10,
        hpMax: 30,
        projected: 10,
        conMod: 2,
        dice: [],
        spent: [],
        warlock: 'none',
        pactSlots: [],
        preview: [change],
      },
    });
    const short = render(<PlayerRest rest={rest('short') as never} />);
    expect(screen.getByRole('group', { name: 'You also regain' })).toHaveTextContent('1 use: Rage');
    expect(spanishLeftovers()).toEqual([]);
    short.unmount();
    render(<PlayerRest rest={rest('long') as never} />);
    expect(screen.getByText('You regain 1 use of Rage')).toBeInTheDocument();
    expect(spanishLeftovers()).toEqual([]);
  });
});
