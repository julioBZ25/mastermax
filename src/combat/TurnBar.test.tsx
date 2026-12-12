import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TurnBar } from './TurnBar';
import type { MasterView } from './model';

const person = (id: string) => ({
  _id: id,
  name: id,
  kind: 'pc',
  hp: 10,
  hpMax: 10,
  hidden: false,
  defeated: false,
  tokenView: null,
});
const view = {
  encounter: { currentCombatantId: 'a', round: 1 },
  combatants: ['a', 'b', 'c'].map(person),
  lastUndoable: null,
} as unknown as MasterView;

// Cada retrato mide 100 px: a en 0-100, b en 100-200, c en 200-300.
function layout() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const i = ['a', 'b', 'c'].indexOf(this.dataset.cid ?? '');
    const order = [...document.querySelectorAll('[data-cid]')].map(
      (el) => (el as HTMLElement).dataset.cid,
    );
    const slot = i < 0 ? 0 : order.indexOf(this.dataset.cid);
    return {
      left: slot * 100,
      right: slot * 100 + 100,
      top: 0,
      bottom: 80,
      width: 100,
      height: 80,
      x: slot * 100,
      y: 0,
      toJSON: () => ({}),
    };
  });
}

afterEach(() => vi.restoreAllMocks());

describe('reordenar arrastrando', () => {
  it('arrastrar un retrato sobre otro guarda el orden nuevo', () => {
    layout();
    const onReorder = vi.fn();
    const onSelect = vi.fn();
    render(
      <TurnBar
        view={view}
        selectedId="a"
        onSelect={onSelect}
        onNext={vi.fn()}
        onUndo={vi.fn()}
        onReorder={onReorder}
      />,
    );
    const strip = screen.getByRole('list', { name: 'Orden de iniciativa' });
    const a = screen.getByRole('button', { name: /^a/ });
    fireEvent.pointerDown(a, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 50,
      clientY: 10,
    });
    fireEvent.pointerMove(strip, { pointerId: 1, pointerType: 'mouse', clientX: 80, clientY: 10 });
    fireEvent.pointerMove(strip, { pointerId: 1, pointerType: 'mouse', clientX: 250, clientY: 10 });
    fireEvent.pointerUp(strip, { pointerId: 1, pointerType: 'mouse', clientX: 250, clientY: 10 });
    expect(onReorder).toHaveBeenCalledWith(['b', 'c', 'a']);
  });

  it('un clic sin arrastre solo selecciona, y un movimiento mínimo no reordena', () => {
    layout();
    const onReorder = vi.fn();
    const onSelect = vi.fn();
    render(
      <TurnBar
        view={view}
        selectedId="a"
        onSelect={onSelect}
        onNext={vi.fn()}
        onUndo={vi.fn()}
        onReorder={onReorder}
      />,
    );
    const strip = screen.getByRole('list', { name: 'Orden de iniciativa' });
    const b = screen.getByRole('button', { name: /^b/ });
    fireEvent.pointerDown(b, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 150,
      clientY: 10,
    });
    fireEvent.pointerMove(strip, { pointerId: 1, pointerType: 'mouse', clientX: 152, clientY: 10 });
    fireEvent.pointerUp(strip, { pointerId: 1, pointerType: 'mouse', clientX: 152, clientY: 10 });
    fireEvent.click(b);
    expect(onReorder).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('soltar en su sitio no manda nada', () => {
    layout();
    const onReorder = vi.fn();
    render(
      <TurnBar
        view={view}
        selectedId="a"
        onSelect={vi.fn()}
        onNext={vi.fn()}
        onUndo={vi.fn()}
        onReorder={onReorder}
      />,
    );
    const strip = screen.getByRole('list', { name: 'Orden de iniciativa' });
    const b = screen.getByRole('button', { name: /^b/ });
    fireEvent.pointerDown(b, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 150,
      clientY: 10,
    });
    fireEvent.pointerMove(strip, { pointerId: 1, pointerType: 'mouse', clientX: 180, clientY: 10 });
    fireEvent.pointerUp(strip, { pointerId: 1, pointerType: 'mouse', clientX: 180, clientY: 10 });
    expect(onReorder).not.toHaveBeenCalled();
  });

  it('un toque que se mueve antes de la pulsación larga es un desplazamiento, no un arrastre', () => {
    layout();
    const onReorder = vi.fn();
    render(
      <TurnBar
        view={view}
        selectedId="a"
        onSelect={vi.fn()}
        onNext={vi.fn()}
        onUndo={vi.fn()}
        onReorder={onReorder}
      />,
    );
    const strip = screen.getByRole('list', { name: 'Orden de iniciativa' });
    const a = screen.getByRole('button', { name: /^a/ });
    fireEvent.pointerDown(a, { pointerId: 2, pointerType: 'touch', clientX: 50, clientY: 10 });
    fireEvent.pointerMove(strip, { pointerId: 2, pointerType: 'touch', clientX: 250, clientY: 10 });
    fireEvent.pointerUp(strip, { pointerId: 2, pointerType: 'touch', clientX: 250, clientY: 10 });
    expect(onReorder).not.toHaveBeenCalled();
  });
});
