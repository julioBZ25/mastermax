import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConvexError } from 'convex/values';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Id } from '../../convex/_generated/dataModel';
import { useSettingsStore } from '../store/settings';
import { mutationMocks, resetConvexMock, useMutationMock as register } from '../test/convexMock';
import { spanishLeftovers } from '../test/spanishSweep';
import type { MyRest, RestResultRow } from './contract';
import { PlayerRest } from './PlayerRest';
import { RestResult } from './RestResult';
import { useRestDismissed } from './useRestDismissed';

vi.mock('convex/react', async () => {
  const m = await import('../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});

const restId = 'r1' as Id<'rests'>;

const mock = (name: string) => {
  const ref = { [Symbol.for('functionName')]: `rests:${name}` };
  register(ref as never);
  return mutationMocks.get(`rests:${name}`)!;
};

const me = (over: Partial<MyRest['me']> = {}): MyRest['me'] => ({
  characterId: 'c1' as Id<'characters'>,
  name: 'Lyra',
  token: null,
  ready: false,
  hp: 18,
  hpMax: 31,
  projected: 25,
  conMod: 2,
  dice: [{ die: 'd10', total: 3, left: 2, canSpend: true }],
  spent: [{ die: 'd10', roll: 5, healed: 7, source: 'app' }],
  warlock: 'none',
  pactSlots: [],
  preview: [],
  ...over,
});

const rest = (over: Partial<MyRest['me']> = {}, kind: MyRest['kind'] = 'short'): MyRest => ({
  restId,
  kind,
  me: me(over),
  others: [
    { name: 'Bram', ready: true },
    { name: 'Nix', ready: false },
  ],
});

const row = (over: Partial<RestResultRow> = {}): RestResultRow => ({
  name: 'Lyra',
  skipped: false,
  atMax: false,
  changes: [],
  ...over,
});

const everything: RestResultRow['changes'] = [
  { kind: 'hp', from: 18, to: 31 },
  { kind: 'diceRecovered', die: 'd10', n: 2 },
  { kind: 'diceSpent', die: 'd8', n: 1 },
  { kind: 'slots', level: 1, n: 2 },
  { kind: 'exhaustion', from: 2, to: 1 },
  { kind: 'hpTemp', lost: 4 },
];

beforeEach(() => {
  resetConvexMock();
  window.localStorage.clear();
  useSettingsStore.setState({ terms: 'es' });
});
afterEach(() => {
  vi.restoreAllMocks();
  useSettingsStore.setState({ terms: 'es' });
});

describe('PlayerRest: descanso corto', () => {
  it('muestra vida, dados, los gastados y a los demás en palabras', () => {
    render(<PlayerRest rest={rest()} />);
    expect(screen.getByRole('heading', { name: 'Descanso corto' })).toBeInTheDocument();
    expect(screen.getByText('PV actuales: 18. Al terminar: 25. Máximo: 31.')).toBeInTheDocument();
    expect(screen.getByText('Dados de golpe: quedan 2 de 3')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Dados gastados' })).toHaveTextContent(
      '1d10: 5 + 2 = 7 PV',
    );
    expect(screen.getByText('Bram').parentElement).toHaveTextContent('Listo');
    expect(screen.getByText('Nix').parentElement).toHaveTextContent('Descansando…');
  });

  it('gasta un dado de la app una sola vez con un doble toque', async () => {
    const spend = mock('spendDie');
    const user = userEvent.setup();
    render(<PlayerRest rest={rest()} />);
    await user.dblClick(screen.getByRole('button', { name: 'Gastar 1d10 + 2' }));
    expect(spend).toHaveBeenCalledTimes(1);
    expect(spend).toHaveBeenCalledWith({ restId, die: 'd10', source: 'app' });
  });

  it('valida el dado físico antes de enviarlo', async () => {
    const spend = mock('spendDie');
    const user = userEvent.setup();
    render(<PlayerRest rest={rest()} />);
    await user.click(screen.getByRole('button', { name: 'Mi dado físico (d10)' }));
    const input = screen.getByLabelText('Resultado del d10 (1 a 10)');
    for (const bad of ['11', '0', '2.5', 'x']) {
      await user.clear(input);
      await user.type(input, bad);
      await user.click(screen.getByRole('button', { name: 'Usar' }));
      expect(screen.getByRole('alert')).toHaveTextContent('Escribe un número entero entre 1 y 10.');
    }
    expect(spend).not.toHaveBeenCalled();
    await user.clear(input);
    await user.type(input, '7{Enter}');
    expect(spend).toHaveBeenCalledWith({ restId, die: 'd10', source: 'physical', physical: 7 });
  });

  it('dice por qué no se puede gastar más', () => {
    const { rerender } = render(
      <PlayerRest
        rest={rest({ projected: 31, dice: [{ die: 'd10', total: 3, left: 2, canSpend: false }] })}
      />,
    );
    expect(screen.getByText(/Ya llegas a tus PV máximos/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gastar 1d10 + 2' })).toBeDisabled();
    rerender(
      <PlayerRest rest={rest({ dice: [{ die: 'd10', total: 3, left: 0, canSpend: false }] })} />,
    );
    expect(screen.getByText('No te quedan dados de golpe.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Gastar/ })).not.toBeInTheDocument();
  });

  it('indica el mínimo de 1 PV por dado', () => {
    render(
      <PlayerRest
        rest={rest({ conMod: -3, spent: [{ die: 'd10', roll: 1, healed: 1, source: 'app' }] })}
      />,
    );
    expect(screen.getByText('1d10: 1 − 3 = 1 PV (mínimo 1)')).toBeInTheDocument();
  });

  it('brujo multiclase: los pasos envían todos los niveles', async () => {
    const pact = mock('setPactSlots');
    const user = userEvent.setup();
    render(
      <PlayerRest
        rest={rest({
          warlock: 'multi',
          pactSlots: [
            { level: 1, used: 2, chosen: 0 },
            { level: 2, used: 1, chosen: 1 },
          ],
        })}
      />,
    );
    expect(screen.getByRole('button', { name: 'Recuperar uno menos de nivel 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Recuperar uno más de nivel 2' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Recuperar uno más de nivel 1' }));
    expect(pact).toHaveBeenCalledWith({ restId, slots: { '1': 1, '2': 1 } });
  });

  it('brujo de una sola clase: solo se explica', () => {
    render(<PlayerRest rest={rest({ warlock: 'pure' })} />);
    expect(screen.getByText(/recuperas todos tus espacios/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Recuperar uno/ })).not.toBeInTheDocument();
  });

  it('"Listo" y "Cambiar" salen del estado del servidor', async () => {
    const ready = mock('setReady');
    const user = userEvent.setup();
    const { rerender } = render(<PlayerRest rest={rest()} />);
    await user.click(screen.getByRole('button', { name: 'Listo' }));
    expect(ready).toHaveBeenLastCalledWith({ restId, ready: true });
    rerender(<PlayerRest rest={rest({ ready: true })} />);
    expect(screen.getByRole('status')).toHaveTextContent('Listo. Esperando al Master…');
    expect(screen.queryByRole('button', { name: /Gastar/ })).not.toBeInTheDocument();
    const change = screen.getByRole('button', { name: 'Cambiar' });
    await waitFor(() => expect(change).toBeEnabled());
    await user.click(change);
    expect(ready).toHaveBeenLastCalledWith({ restId, ready: false });
  });

  it('muestra el error del servidor', async () => {
    mock('setReady').mockRejectedValueOnce(new ConvexError('Ese descanso ya no está abierto.'));
    const user = userEvent.setup();
    render(<PlayerRest rest={rest()} />);
    await user.click(screen.getByRole('button', { name: 'Listo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ese descanso ya no está abierto.');
  });
});

describe('PlayerRest: descanso largo', () => {
  it('lista lo que se va a recuperar', () => {
    render(<PlayerRest rest={rest({ preview: everything, projected: 31 }, 'long')} />);
    expect(screen.getByText('PV: de 18 a 31')).toBeInTheDocument();
    expect(screen.getByText('Recuperas 2 dados de golpe d10')).toBeInTheDocument();
    expect(screen.getByText('Cansancio: de 2 a 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Gastar/ })).not.toBeInTheDocument();
  });

  it('avisa si no hay nada que recuperar', () => {
    render(<PlayerRest rest={rest({}, 'long')} />);
    expect(screen.getByText(/No hay nada que recuperar/)).toBeInTheDocument();
  });
});

describe('RestResult', () => {
  it('una línea por cambio y "Seguir"', async () => {
    const onContinue = vi.fn();
    const user = userEvent.setup();
    render(
      <RestResult kind="long" rows={[row({ changes: everything })]} onContinue={onContinue} />,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByText('Recuperaste 13 PV: de 18 a 31.')).toBeInTheDocument();
    expect(screen.getByText('Gastaste 1 dado de golpe d8.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Seguir' }));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it('dice claramente que no se recuperó nada', () => {
    render(<RestResult kind="short" rows={[row({ atMax: true })]} onContinue={vi.fn()} />);
    expect(screen.getByText('No recuperaste nada: ya estabas al máximo.')).toBeInTheDocument();
  });

  it('con varias filas habla en tercera persona y explica a quien se saltó', () => {
    render(
      <RestResult
        kind="short"
        rows={[row({ atMax: true }), row({ name: 'Bram', skipped: true })]}
        onContinue={vi.fn()}
      />,
    );
    expect(screen.getByRole('group', { name: 'Lyra' })).toHaveTextContent(
      'No recuperó nada: ya estaba al máximo.',
    );
    expect(screen.getByRole('group', { name: 'Bram' })).toHaveTextContent(
      'No descansó: estaba a 0 PV',
    );
  });

  it('thirdPerson vale también con una sola fila', () => {
    render(<RestResult kind="short" rows={[row()]} onContinue={vi.fn()} thirdPerson />);
    expect(screen.getByText('No recuperó nada.')).toBeInTheDocument();
  });
});

describe('useRestDismissed', () => {
  const other = 'r2' as Id<'rests'>;

  it('recuerda el último descanso cerrado', () => {
    const first = renderHook(() => useRestDismissed(restId));
    expect(first.result.current.dismissed).toBe(false);
    act(() => first.result.current.dismiss());
    expect(first.result.current.dismissed).toBe(true);
    expect(renderHook(() => useRestDismissed(restId)).result.current.dismissed).toBe(true);
    expect(renderHook(() => useRestDismissed(other)).result.current.dismissed).toBe(false);
    expect(renderHook(() => useRestDismissed(null)).result.current.dismissed).toBe(false);
  });

  it('no se rompe sin almacenamiento', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    const hook = renderHook(() => useRestDismissed(other));
    act(() => hook.result.current.dismiss());
    expect(hook.result.current.dismissed).toBe(true);
  });
});

describe('en inglés no queda español (§9.3)', () => {
  beforeEach(() => useSettingsStore.setState({ terms: 'en' }));

  it('descanso corto con brujo multiclase, dado físico y error de validación', async () => {
    const user = userEvent.setup();
    render(
      <PlayerRest
        rest={rest({
          warlock: 'multi',
          pactSlots: [{ level: 1, used: 2, chosen: 1 }],
          conMod: -3,
          spent: [{ die: 'd10', roll: 1, healed: 1, source: 'physical' }],
          dice: [
            { die: 'd8', total: 1, left: 0, canSpend: false },
            { die: 'd10', total: 3, left: 2, canSpend: true },
          ],
        })}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'My physical die (d10)' }));
    await user.click(screen.getByRole('button', { name: 'Use' }));
    expect(screen.getByRole('alert')).toHaveTextContent('from 1 to 10');
    expect(spanishLeftovers(['Lyra', 'Bram', 'Nix'])).toEqual([]);
  });

  it('listo, sin dados y brujo puro', () => {
    render(<PlayerRest rest={rest({ ready: true, warlock: 'pure', dice: [], spent: [] })} />);
    expect(spanishLeftovers(['Lyra', 'Bram', 'Nix'])).toEqual([]);
  });

  it('descanso largo, con y sin cosas que recuperar', () => {
    const { unmount } = render(<PlayerRest rest={rest({ preview: everything }, 'long')} />);
    expect(spanishLeftovers(['Lyra', 'Bram', 'Nix'])).toEqual([]);
    unmount();
    render(<PlayerRest rest={rest({}, 'long')} />);
    expect(spanishLeftovers(['Lyra', 'Bram', 'Nix'])).toEqual([]);
  });

  it('resultados en segunda y tercera persona', () => {
    const rows = [
      row({ changes: everything }),
      row({ name: 'Bram', skipped: true }),
      row({ name: 'Nix', atMax: true }),
    ];
    const { unmount } = render(<RestResult kind="long" rows={rows} onContinue={vi.fn()} />);
    expect(spanishLeftovers(['Lyra', 'Bram', 'Nix'])).toEqual([]);
    unmount();
    for (const r of rows) {
      const view = render(<RestResult kind="short" rows={[r]} onContinue={vi.fn()} />);
      expect(spanishLeftovers(['Lyra', 'Bram', 'Nix'])).toEqual([]);
      view.unmount();
    }
  });
});
