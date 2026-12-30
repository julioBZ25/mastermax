import { ConvexError } from 'convex/values';
import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useCombatPhrases, type CombatPhrases } from '../content/phrases/combat';
import { errorMessage } from '../pages/personajes/shared';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useToast } from '../ui/Toast';

/** Opciones que una acción recibe al reintentarse tras una confirmación. */
export type ActionOptions = {
  replaceConcentration?: boolean;
  /** Texto propio de la confirmación (el del servidor llega en español, §9.3). */
  confirmText?: (currentEn: string | undefined) => string;
};

type ReplaceError = { code: 'replaceConcentration'; message: string; currentEn?: string };

export function isReplaceConcentration(data: unknown): data is ReplaceError {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { code?: unknown }).code === 'replaceConcentration' &&
    typeof (data as { message?: unknown }).message === 'string'
  );
}

/** El error del servidor tal cual; si no trae mensaje, el aviso genérico en el idioma elegido. */
export const errorText = (e: unknown, p: CombatPhrases) =>
  (e instanceof ConvexError && typeof e.data === 'string') || (e instanceof Error && e.message)
    ? errorMessage(e)
    : p.saveFailed;

/**
 * Ejecuta una acción de juego y muestra sus errores como aviso arriba (DISENO §9).
 * Si el servidor pide confirmar que termina una concentración (`replaceConcentration`,
 * §6.7), abre un diálogo y, al confirmar, repite la acción con `replaceConcentration: true`.
 *
 * Devuelve `run` (con el resultado, o `undefined` si falló) y `dialog`, que hay que pintar.
 */
export function useGameAction() {
  const toast = useToast();
  const p = useCombatPhrases();
  const [confirm, setConfirm] = useState<{
    message: string;
    fn: (o: ActionOptions) => Promise<unknown>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // El resultado de la acción repetida tras confirmar se entrega a quien llamó.
  const resolver = useRef<((value: unknown) => void) | null>(null);

  const run = useCallback(
    async <T,>(
      fn: (options: ActionOptions) => Promise<T>,
      options: ActionOptions = {},
    ): Promise<T | undefined> => {
      try {
        return await fn(options);
      } catch (e) {
        if (
          e instanceof ConvexError &&
          isReplaceConcentration(e.data) &&
          !options.replaceConcentration
        ) {
          return await new Promise<T | undefined>((resolve) => {
            resolver.current = resolve as (v: unknown) => void;
            const data = e.data as ReplaceError;
            setConfirm({ message: options.confirmText?.(data.currentEn) ?? data.message, fn });
          });
        }
        toast(errorText(e, p));
        return undefined;
      }
    },
    [toast, p],
  );

  const settle = (value: unknown) => {
    resolver.current?.(value);
    resolver.current = null;
  };

  const dialog: ReactNode =
    confirm === null ? null : (
      <ConfirmDialog
        title={p.concentrationTitle}
        text={confirm.message}
        confirmLabel={p.concentrationConfirm}
        cancelLabel={p.cancel}
        busyLabel={p.applying}
        error={error}
        onConfirm={async () => {
          setError(null);
          try {
            const value = await confirm.fn({ replaceConcentration: true });
            setConfirm(null);
            settle(value);
          } catch (e) {
            setError(errorText(e, p));
          }
        }}
        onCancel={() => {
          setConfirm(null);
          setError(null);
          settle(undefined);
        }}
      />
    );

  return { run, dialog };
}
