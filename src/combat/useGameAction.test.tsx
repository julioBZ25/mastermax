import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConvexError } from 'convex/values';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../ui/Toast';
import { useGameAction, type ActionOptions } from './useGameAction';

function Harness({ fn }: { fn: (o: ActionOptions) => Promise<unknown> }) {
  const { run, dialog } = useGameAction();
  return (
    <>
      <button type="button" onClick={() => void run(fn)}>
        Lanzar
      </button>
      {dialog}
    </>
  );
}

const renderHarness = (fn: (o: ActionOptions) => Promise<unknown>) =>
  render(
    <ToastProvider>
      <Harness fn={fn} />
    </ToastProvider>,
  );

describe('useGameAction', () => {
  it('un error del servidor sale como aviso', async () => {
    const user = userEvent.setup();
    renderHarness(() => Promise.reject(new ConvexError('Solo el Master puede hacer esto.')));
    await user.click(screen.getByRole('button', { name: 'Lanzar' }));
    expect(await screen.findByText('Solo el Master puede hacer esto.')).toBeInTheDocument();
  });

  it('replaceConcentration pide confirmar y repite la acción con la confirmación', async () => {
    const user = userEvent.setup();
    const message =
      'Lyra ya se concentra en Bendición. Confirma para terminarla y lanzar Escudo de fe.';
    const fn = vi
      .fn<(o: ActionOptions) => Promise<unknown>>()
      .mockRejectedValueOnce(
        new ConvexError({ code: 'replaceConcentration', current: 'Bendición', message }),
      )
      .mockResolvedValueOnce({ ok: true });
    renderHarness(fn);
    await user.click(screen.getByRole('button', { name: 'Lanzar' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(message);
    expect(fn).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Terminar y continuar' }));
    await waitFor(() => expect(fn).toHaveBeenCalledTimes(2));
    expect(fn).toHaveBeenLastCalledWith({ replaceConcentration: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Cancelar no repite la acción', async () => {
    const user = userEvent.setup();
    const fn = vi
      .fn<(o: ActionOptions) => Promise<unknown>>()
      .mockRejectedValue(new ConvexError({ code: 'replaceConcentration', message: 'Confirma.' }));
    renderHarness(fn);
    await user.click(screen.getByRole('button', { name: 'Lanzar' }));
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
