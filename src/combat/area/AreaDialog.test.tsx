import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConvexError } from 'convex/values';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Id } from '../../../convex/_generated/dataModel';
import { useSettingsStore } from '../../store/settings';
import { mutationMocks, resetConvexMock, useMutationMock as register } from '../../test/convexMock';
import { spanishLeftovers } from '../../test/spanishSweep';
import type { DiceTarget } from '../DiceModal';
import { AreaCard } from './AreaCard';
import { AreaDialog } from './AreaDialog';
import { AreaSaveCard } from './AreaSaveCard';
import type { AreaDialogProps, AreaDraft, AreaEffect, AreaTarget } from './contract';

vi.mock('convex/react', async () => {
  const m = await import('../../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});

const id = (x: string) => x as Id<'combatants'>;
const effectId = 'ef1' as Id<'areaEffects'>;

const targets: DiceTarget[] = [
  { id: id('lyra'), name: 'Lyra', kind: 'pc' },
  { id: id('bram'), name: 'Bram', kind: 'pc' },
  { id: id('gob'), name: 'Goblin A', kind: 'monster', status: 'Ileso' },
  { id: id('dead'), name: 'Goblin B', kind: 'monster', defeated: true },
];

const draft: AreaDraft = {
  casterId: id('lyra'),
  casterName: 'Lyra',
  name: 'Bola de fuego',
  nameEn: 'Fireball',
  displayName: 'Bola de fuego',
  saveAbility: 'dex',
  dc: 15,
  formula: '8d6',
  scaled: false,
  damageType: 'fuego',
  onSave: 'half',
};

const row = (who: string, over: Partial<AreaTarget> = {}): AreaTarget => ({
  combatantId: id(who),
  status: 'pending',
  isMine: false,
  ...over,
});

const effect = (over: Partial<AreaEffect> = {}): AreaEffect => ({
  _id: effectId,
  canManage: true,
  name: 'Bola de fuego',
  nameEn: 'Fireball',
  casterId: id('lyra'),
  saveAbility: 'dex',
  dc: 15,
  damage: { formula: '8d6', total: 28, damageType: 'fuego', onSave: 'half' },
  targets: [row('gob', { status: 'fail' }), row('bram', { isMine: true })],
  ...over,
});

const mock = (name: string) => {
  // Registra la mutation antes del primer render para poder preparar su respuesta.
  const ref = { [Symbol.for('functionName')]: `combat:${name}` };
  register(ref as never);
  return mutationMocks.get(`combat:${name}`)!;
};

function setup(over: Partial<AreaDialogProps> = {}) {
  const props: AreaDialogProps = {
    encounterId: 'e1' as Id<'encounters'>,
    draft,
    effect: null,
    targets,
    onRollSave: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
  const view = render(<AreaDialog {...props} />);
  return {
    props,
    update: (next: Partial<AreaDialogProps>) =>
      view.rerender(<AreaDialog {...Object.assign(props, next)} />),
  };
}

const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const check = (name: RegExp) => userEvent.click(screen.getByRole('checkbox', { name }));

async function toDamage() {
  await check(/Goblin A/);
  await click('Seguir (1)');
}

beforeEach(() => {
  resetConvexMock();
  useSettingsStore.setState({ terms: 'es', guide: false });
});

describe('objetivos', () => {
  it('nadie marcado; enemigos, aliados y quien lanza; sin derrotados', () => {
    setup();
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes.map((b) => b.textContent)).toEqual([
      'Goblin A Ileso',
      'Bram ',
      'Lyra (quien lanza) ',
    ]);
    for (const b of boxes) expect(b).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: 'Seguir (0)' })).toBeDisabled();
    expect(boxes[0]).toHaveFocus();
  });

  it('marcar y desmarcar cambia la cuenta, también quien lanza', async () => {
    setup();
    await check(/Goblin A/);
    await check(/Lyra/);
    expect(screen.getByRole('button', { name: 'Seguir (2)' })).toBeEnabled();
    await check(/Goblin A/);
    expect(screen.getByRole('button', { name: 'Seguir (1)' })).toBeEnabled();
  });

  it('Escape y Cancelar cierran', async () => {
    const { props } = setup();
    await userEvent.keyboard('{Escape}');
    await click('Cancelar');
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });
});

describe('daño', () => {
  it('crea el efecto con la app', async () => {
    const create = mock('createArea').mockResolvedValue({ effectId });
    setup();
    await toDamage();
    expect(screen.getByRole('button', { name: 'Mitad' })).toHaveAttribute('aria-pressed', 'true');
    await click('Nada');
    await click('Tirar daño en la app');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        casterId: 'lyra',
        formula: '8d6',
        onSave: 'none',
        targetIds: ['gob'],
        dc: 15,
        physicalTotal: undefined,
        useReaction: undefined,
      }),
    );
  });

  it('el total físico es solo la suma de los dados y se valida', async () => {
    const create = mock('createArea').mockResolvedValue({ effectId });
    setup({ draft: { ...draft, formula: '8d6+4' } });
    await toDamage();
    const input = screen.getByRole('spinbutton', { name: 'Suma de los dados físicos' });
    await userEvent.type(input, '50');
    await click('Usar dados físicos');
    expect(screen.getByRole('alert')).toHaveTextContent('entre 8 y 48');
    expect(create).not.toHaveBeenCalled();
    await userEvent.clear(input);
    await userEvent.type(input, '30');
    await click('Usar dados físicos');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ physicalTotal: 30 }));
  });

  it('dados inválidos no se pueden tirar', async () => {
    setup();
    await toDamage();
    const input = screen.getByRole('textbox', { name: /Dados de daño/ });
    await userEvent.clear(input);
    await userEvent.type(input, 'mucho');
    expect(screen.getByRole('button', { name: 'Tirar daño en la app' })).toBeDisabled();
  });

  it('nota de nivel superior y reacción', async () => {
    const create = mock('createArea').mockResolvedValue({ effectId });
    setup({
      draft: { ...draft, scaled: null, scalingNote: 'Más dados a nivel 4.' },
      reaction: { used: false, unable: false },
      master: true,
    });
    await toDamage();
    expect(screen.getByText('Más dados a nivel 4.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Usar su reacción' })).toBeChecked();
    await click('Tirar daño en la app');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ useReaction: true }));
  });

  it('si hay otro efecto abierto muestra el mensaje y conserva lo elegido', async () => {
    mock('createArea').mockRejectedValue(new ConvexError('Ya hay un efecto de área abierto.'));
    const other = effect({ name: 'Rayo', casterId: id('bram') });
    setup({ effect: other });
    await toDamage();
    await click('Tirar daño en la app');
    expect(screen.getByRole('alert')).toHaveTextContent('Ya hay un efecto de área abierto.');
    await click('Volver');
    expect(screen.getByRole('checkbox', { name: /Goblin A/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});

describe('salvaciones y aplicar', () => {
  it('filas con palabras; el jugador tira la suya y no ve botones del Master', async () => {
    const { props } = setup({ draft: null, effect: effect() });
    const rows = screen.getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Goblin A');
    expect(rows[0]).toHaveTextContent('Falla');
    expect(rows[1]).toHaveTextContent('Esperando…');
    expect(screen.queryByRole('button', { name: /marcar/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Aplicar a todos' })).toBeDisabled();
    await click('Tirar la salvación de Bram');
    expect(props.onRollSave).toHaveBeenCalledWith('bram');
  });

  it('sin canManage no hay aplicar ni cancelar', () => {
    setup({ draft: null, effect: effect({ canManage: false, damage: null, name: null }) });
    expect(screen.queryByRole('button', { name: 'Aplicar a todos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar efecto' })).not.toBeInTheDocument();
  });

  it('el Master ve totales, cambia resultados y tira por un personaje', async () => {
    const set = mock('setAreaSave');
    const { props } = setup({
      draft: null,
      master: true,
      effect: effect({
        targets: [row('gob', { status: 'fail', roll: { total: 9, autoFail: false } }), row('bram')],
      }),
    });
    expect(screen.getByText('Total 9')).toBeInTheDocument();
    await click('Goblin A: marcar Supera');
    expect(set).toHaveBeenCalledWith({ effectId, combatantId: 'gob', success: true });
    await click('Tirar la salvación de Bram');
    expect(props.onRollSave).toHaveBeenCalledWith('bram');
  });

  it('tras crear pasa a las salvaciones y sigue la consulta', async () => {
    mock('createArea').mockResolvedValue({ effectId });
    const { update } = setup();
    await toDamage();
    await click('Tirar daño en la app');
    update({ effect: effect() });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    // Quien muere o se retira desaparece de la lista.
    update({ effect: effect({ targets: [row('gob', { status: 'fail' })] }) });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Aplicar a todos' })).toBeEnabled();
  });

  it('enseña los resultados aunque el efecto desaparezca', async () => {
    const apply = mock('applyArea');
    let resolve!: (v: unknown) => void;
    apply.mockReturnValue(new Promise((r) => (resolve = r)));
    const { update } = setup({
      draft: null,
      effect: effect({ targets: [row('gob', { status: 'fail' })] }),
    });
    await click('Aplicar a todos');
    update({ effect: null });
    expect(screen.queryByText(/ya no está abierto/)).not.toBeInTheDocument();
    resolve({
      applied: [
        { combatantId: id('gob'), success: false, dealt: null, skipped: false },
        { combatantId: id('bram'), success: true, dealt: null, skipped: false },
        { combatantId: id('lyra'), success: true, dealt: 14, skipped: false },
        { combatantId: id('dead'), success: false, dealt: null, skipped: true },
      ],
    });
    await waitFor(() => expect(screen.getByText('Recibe el daño')).toBeInTheDocument());
    const rows = screen.getAllByRole('listitem').map((r) => r.textContent);
    expect(rows[1]).toContain('Supera · Recibe la mitad');
    expect(rows[2]).toContain('Recibe 14 de daño');
    expect(rows[3]).toContain('ya no está en combate');
    expect(apply).toHaveBeenCalledWith({ effectId });
  });

  it('reabierto sin borrador, el resultado conserva el nombre del efecto', async () => {
    mock('applyArea').mockResolvedValue({
      applied: [{ combatantId: id('gob'), success: false, dealt: null, skipped: false }],
    });
    const { update } = setup({
      draft: null,
      effect: effect({ targets: [row('gob', { status: 'fail' })] }),
    });
    await click('Aplicar a todos');
    update({ effect: null });
    expect(await screen.findByText(/Recibe el daño/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bola de fuego' })).toBeInTheDocument();
    expect(screen.getByText('Lyra')).toBeInTheDocument();
  });

  it('si otro lo cierra, lo dice y ofrece Cerrar', async () => {
    const { update, props } = setup({ draft: null, effect: effect() });
    update({ effect: null });
    expect(screen.getByText(/ya no está abierto/)).toBeInTheDocument();
    await click('Cerrar');
    expect(props.onClose).toHaveBeenCalled();
  });

  it('cancelar pide confirmación; Escape cierra solo la confirmación', async () => {
    const cancel = mock('cancelArea');
    const { props } = setup({ draft: null, effect: effect() });
    await click('Cancelar efecto');
    await userEvent.keyboard('{Escape}');
    expect(props.onClose).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
    await click('Cancelar efecto');
    const confirm = screen.getAllByRole('dialog')[1]!;
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancelar efecto' }));
    expect(cancel).toHaveBeenCalledWith({ effectId });
    expect(props.onClose).toHaveBeenCalled();
  });
});

describe('tarjetas, guía e idioma', () => {
  it('AreaCard cuenta las que faltan', async () => {
    const onOpen = vi.fn();
    render(<AreaCard effect={effect({ targets: [row('gob'), row('bram')] })} onOpen={onOpen} />);
    expect(screen.getByText('Bola de fuego: faltan 2 salvaciones')).toBeInTheDocument();
    await click('Ver');
    expect(onOpen).toHaveBeenCalled();
  });

  it('AreaSaveCard pide la salvación, con "?" si la guía está encendida', async () => {
    useSettingsStore.setState({ guide: true });
    const onRoll = vi.fn();
    render(
      <AreaSaveCard
        effect={effect({ name: null, nameEn: null })}
        characterName="Bram"
        onRoll={onRoll}
      />,
    );
    expect(screen.getByText('Tira una salvación de Destreza')).toBeInTheDocument();
    expect(screen.getByText('Bram · CD 15')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Qué es/ })).toBeInTheDocument();
    await click('Tirar salvación');
    expect(onRoll).toHaveBeenCalled();
  });

  it('el Master no lleva "?"', () => {
    useSettingsStore.setState({ guide: true });
    setup({ draft: null, master: true, effect: effect() });
    expect(screen.queryByRole('button', { name: /Qué es/ })).not.toBeInTheDocument();
  });

  it('en inglés no queda nada en español', async () => {
    useSettingsStore.setState({ terms: 'en' });
    const english = { ...draft, displayName: 'Fireball', scaled: null };
    const { update } = setup({
      draft: english,
      targets: targets.map((x) => (x.status ? { ...x, status: 'Uninjured' } : x)),
    });
    expect(spanishLeftovers()).toEqual([]);
    await check(/Goblin A/);
    await click('Continue (1)');
    expect(spanishLeftovers()).toEqual([]);
    update({ effect: effect(), master: true });
    expect(spanishLeftovers()).toEqual([]);
    update({ effect: null });
    expect(spanishLeftovers()).toEqual([]);
  });
});
