import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConvexError } from 'convex/values';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Id } from '../../convex/_generated/dataModel';
import { useSettingsStore } from '../store/settings';
import { mutationMocks, resetConvexMock } from '../test/convexMock';
import { spanishLeftovers } from '../test/spanishSweep';
import type { PartyRest } from './contract';
import { MasterRest } from './MasterRest';

vi.mock('convex/react', async () => {
  const m = await import('../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});

type P = PartyRest['participants'][number];

const member = (name: string, over: Partial<P> = {}): P => ({
  characterId: name as Id<'characters'>,
  name,
  token: null,
  ready: false,
  hp: 18,
  hpMax: 31,
  projected: 18,
  conMod: 2,
  dice: [],
  spent: [],
  warlock: 'none',
  pactSlots: [],
  preview: [],
  ...over,
});

const rest = (participants: P[], kind: PartyRest['kind'] = 'short'): PartyRest => ({
  restId: 'r1' as Id<'rests'>,
  kind,
  participants,
});

const lyra = member('Lyra', {
  ready: true,
  projected: 27,
  spent: [{ die: 'd10', roll: 7, healed: 9, source: 'app' }],
});

const setup = (r: PartyRest = rest([lyra, member('Bram')])) =>
  render(<MasterRest rest={r} code="ABC234" />);
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  resetConvexMock();
  useSettingsStore.setState({ terms: 'es' });
});

describe('MasterRest', () => {
  it('muestra código, PV, previstos, dados y estado en palabras', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Descanso corto' })).toBeInTheDocument();
    expect(screen.getByText('ABC234')).toBeInTheDocument();
    const [first, second] = screen.getAllByRole('listitem', { name: /Lyra|Bram/ });
    expect(within(first!).getByText('PV ahora: 18. Al terminar: 27 de 31')).toBeInTheDocument();
    expect(first).toHaveTextContent('1d10: 7 + 2 = 9 PV');
    expect(within(first!).getByText('Listo')).toBeInTheDocument();
    expect(within(second!).getByText('Sin dados gastados')).toBeInTheDocument();
    expect(within(second!).getByText('Descansando…')).toBeInTheDocument();
  });

  it('confirma nombrando a quien falta antes de terminar', async () => {
    setup();
    await click('Terminar descanso');
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Todavía no están listos: Bram.');
    expect(mutationMocks.get('rests:finish')).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Terminar descanso' }));
    expect(mutationMocks.get('rests:finish')).toHaveBeenCalledExactlyOnceWith({ restId: 'r1' });
  });

  it('con todos listos termina sin preguntar y no envía dos veces', async () => {
    setup(rest([lyra]));
    const finish = mutationMocks.get('rests:finish')!;
    finish.mockReturnValue(new Promise(() => {}));
    await userEvent.dblClick(screen.getByRole('button', { name: 'Terminar descanso' }));
    expect(finish).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('interrumpe solo tras confirmar y enseña el error del servidor', async () => {
    setup();
    mutationMocks.get('rests:interrupt')!.mockRejectedValue(new ConvexError('Ya no está.'));
    await click('Interrumpir');
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Interrumpir' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Ya no está.');
  });

  it('en inglés no queda nada en español', async () => {
    useSettingsStore.setState({ terms: 'en' });
    setup(
      rest([
        lyra,
        member('Bram', {
          conMod: -2,
          spent: [{ die: 'd6', roll: 1, healed: 1, source: 'physical' }],
          pactSlots: [{ level: 1, used: 2, chosen: 1 }],
        }),
      ]),
    );
    expect(spanishLeftovers(['Lyra', 'Bram'])).toEqual([]);
    await click('Finish rest');
    expect(spanishLeftovers(['Lyra', 'Bram'])).toEqual([]);
    await click('Keep waiting');
    await click('Interrupt');
    expect(spanishLeftovers(['Lyra', 'Bram'])).toEqual([]);
  });
});
