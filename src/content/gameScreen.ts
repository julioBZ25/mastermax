/**
 * ¿Es una pantalla del juego o de la app? (§9.3). Con "Inglés", las del juego salen
 * enteras en inglés y las de la app siguen en español. Para lo que se monta fuera de
 * las pantallas (la cinta de conexión).
 */
import { useEffect } from 'react';
import { matchPath } from 'react-router-dom';
import { create } from 'zustand';

/** Hoja y editor de personaje, catálogo, bestiario, encuentros y combate. */
const GAME_ROUTES = ['/personajes/*', '/catalogo/*', '/bestiario/*', '/campanas/:id/encuentros/*'];

export const isGameScreen = (pathname: string): boolean =>
  GAME_ROUTES.some((pattern) => matchPath(pattern, pathname) !== null);

/** El combate del jugador vive en `/sesion/:id`, la misma ruta que el lobby: se avisa aquí. */
export const useGameScreenMark = create<{ marked: boolean }>(() => ({ marked: false }));

export function useMarkGameScreen(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    useGameScreenMark.setState({ marked: true });
    return () => useGameScreenMark.setState({ marked: false });
  }, [active]);
}
