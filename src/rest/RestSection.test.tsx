import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConvexError } from 'convex/values';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Id } from '../../convex/_generated/dataModel';
import { mutationMocks, resetConvexMock } from '../test/convexMock';
import type { MasterRestView, PartyMember } from './contract';
import { RestSection } from './RestSection';

vi.mock('convex/react', async () => {
  const m = await import('../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});

const member = (name: string, over: Partial<PartyMember> = {}): PartyMember => ({
  characterId: name as Id<'characters'>,
  name,
  token: null,
  hp: 10,
  hpMax: 20,
  canRest: true,
  canStabilize: false,
  dead: false,
  ...over,
});

const party = [
  member('Lyra'),
  member('Bram', { hp: 0, canRest: false, canStabilize: true }),
  member('Kira', { hp: 0, canRest: false, dead: true }),
  member('Odo'),
];

const view = (over: Partial<MasterRestView> = {}): MasterRestView => ({
  role: 'master',
  combatActive: false,
  party,
  open: null,
  last: null,
  ...over,
});

const sessionId = 's1' as Id<'sessions'>;
const setup = (v = view()) => render(<RestSection sessionId={sessionId} view={v} />);
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const box = (name: RegExp) => screen.getByRole('checkbox', { name });
const last = { restId: 'r1' as Id<'rests'>, kind: 'short' as const, results: [], canUndo: true };

beforeEach(resetConvexMock);

describe('RestSection', () => {
  it('marca a quien puede y explica al resto', async () => {
    setup();
    await click('Descanso largo');
    expect(box(/Lyra/)).toBeChecked();
    expect(box(/Bram/)).toBeDisabled();
    expect(box(/Kira/)).toBeDisabled();
    expect(box(/Kira/)).not.toBeChecked();
    expect(screen.getByText('Ha muerto: no descansa.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Dejar con 1 PV/ })).toHaveLength(1);
    await click('Dejar con 1 PV a Bram');
    expect(mutationMocks.get('rests:stabilize')).toHaveBeenCalledWith({
      sessionId,
      characterId: 'Bram',
    });
  });

  it('empieza con los marcados y no envía dos veces', async () => {
    setup();
    await click('Descanso corto');
    await userEvent.click(box(/Odo/));
    const start = mutationMocks.get('rests:start')!;
    start.mockReturnValue(new Promise(() => {}));
    await userEvent.dblClick(screen.getByRole('button', { name: 'Empezar descanso corto' }));
    expect(start).toHaveBeenCalledExactlyOnceWith({
      sessionId,
      kind: 'short',
      characterIds: ['Lyra'],
    });
  });

  it('sin nadie marcado no deja empezar, y enseña el error del servidor', async () => {
    setup();
    await click('Descanso corto');
    await userEvent.click(box(/Lyra/));
    await userEvent.click(box(/Odo/));
    const confirm = screen.getByRole('button', { name: 'Empezar descanso corto' });
    expect(confirm).toBeDisabled();
    await userEvent.click(box(/Lyra/));
    mutationMocks
      .get('rests:start')!
      .mockRejectedValue(new ConvexError('Ya hay un descanso abierto.'));
    await userEvent.click(confirm);
    expect(screen.getByRole('alert')).toHaveTextContent('Ya hay un descanso abierto.');
  });

  it('sin jugadores lo dice', () => {
    setup(view({ party: [] }));
    expect(screen.getByText(/No hay jugadores/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('con combate activo no aparece', () => {
    const { container } = setup(view({ combatActive: true }));
    expect(container).toBeEmptyDOMElement();
  });

  it('deshace tras confirmar y dice a quién no se tocó', async () => {
    setup(view({ last }));
    expect(screen.getByText('Último descanso: corto')).toBeInTheDocument();
    mutationMocks.get('rests:undoLast')!.mockResolvedValue({ skipped: ['Lyra', 'Odo'] });
    await click('Deshacer');
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Deshacer' }));
    expect(mutationMocks.get('rests:undoLast')).toHaveBeenCalledWith({ sessionId });
    expect(screen.getByRole('status')).toHaveTextContent('No se tocó la ficha de Lyra y Odo');
  });
});
