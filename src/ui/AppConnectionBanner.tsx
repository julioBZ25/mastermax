import { useSyncExternalStore, type ComponentProps } from 'react';
import type { createBrowserRouter } from 'react-router-dom';
import { isGameScreen, useGameScreenMark } from '../content/gameScreen';
import { CONNECTION_PHRASES } from '../content/phrases/connection';
import { useTerms } from '../content/terms';
import { ConnectionBanner } from './ConnectionBanner';

export type AppRouter = Pick<ReturnType<typeof createBrowserRouter>, 'state' | 'subscribe'>;

type Props = Omit<ComponentProps<typeof ConnectionBanner>, 'labels'> & { router: AppRouter };

/**
 * La cinta se monta fuera del router: sigue la ruta suscribiéndose a él y sale en el
 * idioma de la pantalla (§9.3) sin volver a montarse.
 */
export function AppConnectionBanner({ router, ...props }: Props) {
  const pathname = useSyncExternalStore(
    (onChange) => router.subscribe(onChange),
    () => router.state.location.pathname,
  );
  const marked = useGameScreenMark((s) => s.marked);
  const { lang } = useTerms();
  const game = marked || isGameScreen(pathname);
  return <ConnectionBanner {...props} labels={CONNECTION_PHRASES[game ? lang : 'es']} />;
}
