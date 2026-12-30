import { describe, expect, it } from 'vitest';
import { isGameScreen } from './gameScreen';

describe('isGameScreen (§9.3)', () => {
  it.each([
    '/personajes/nuevo',
    '/personajes/c1',
    '/personajes/c1/editar',
    '/catalogo',
    '/catalogo/conjuros/srd/s1',
    '/catalogo/monstruos/m1',
    '/catalogo/estados/k1',
    '/bestiario',
    '/bestiario/nuevo',
    '/bestiario/m1/editar',
    '/campanas/a/encuentros/e',
    '/campanas/a/encuentros/e/combate',
  ])('%s es una pantalla del juego', (path) => expect(isGameScreen(path)).toBe(true));

  it.each([
    '/',
    '/ajustes',
    '/acceso',
    '/acceso/enlace',
    '/unirse',
    '/unirse/campana/XYZ',
    '/campanas/nueva',
    '/campanas/a',
    '/sesion/s1',
    '/no-existe',
  ])('%s es una pantalla de la app', (path) => expect(isGameScreen(path)).toBe(false));
});
