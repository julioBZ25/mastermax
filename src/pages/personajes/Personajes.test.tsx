import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DAMAGE_TYPES } from '../../../convex/rules/sheet';
import { AuthStatusContext } from '../../auth/status';
import { CHARACTER_PHRASES } from '../../content/phrases/characters';
import { TOKEN_PHRASES } from '../../content/phrases/tokens';
import { routes } from '../../routes';
import { useSettingsStore } from '../../store/settings';
import { mutationMocks, queryResults, resetConvexMock } from '../../test/convexMock';

vi.mock('convex/react', async () => {
  const m = await import('../../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});
vi.mock('../../convex', () => ({ hasBackend: true }));
vi.mock('@convex-dev/auth/react', () => ({ useAuthActions: () => ({ signOut: vi.fn() }) }));

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthStatusContext.Provider value={{ isLoading: false, isAuthenticated: true }}>
      <RouterProvider router={router} />
    </AuthStatusContext.Provider>,
  );
  return router;
}

const character = (over: Record<string, unknown> = {}) => ({
  _id: 'c1',
  isOwner: true,
  name: 'Thorek',
  species: 'Enano',
  classes: [{ name: 'Guerrero', level: 5 }],
  level: 5,
  abilities: { str: 16, dex: 14, con: 15, int: 8, wis: 12, cha: 10 },
  saveProfs: ['str', 'con'],
  skillProfs: { atletismo: 2, percepcion: 1 },
  hpMax: 44,
  hp: 30,
  hpTemp: 0,
  ac: 18,
  speed: 9,
  initMod: 2,
  hitDice: { d10: { total: 5, used: 1 } },
  deathSaves: { successes: 0, failures: 0 },
  spellAbility: null,
  slots: {},
  features: 'Estilo de combate.',
  status: 'draft',
  editorStep: 3,
  token: { kind: 'pool', key: 'fighter', color: 'azul' },
  attacks: [{ name: 'Hacha', bonus: 6, damage: '1d12+3', damageType: 'cortante', note: null }],
  spells: [],
  ...over,
});

beforeEach(() => {
  resetConvexMock();
  queryResults.set('profiles:me', { userId: 'u1', displayName: 'Ana', email: 'a@b.c' });
  queryResults.set('campaigns:listMine', []);
});

describe('Inicio: mis personajes', () => {
  it('muestra tarjetas con token, clases, nivel y la insignia Borrador', async () => {
    queryResults.set('characters:listMine', [
      {
        _id: 'c1',
        name: 'Thorek',
        species: 'Enano',
        classes: [{ name: 'Guerrero', level: 5 }],
        level: 5,
        status: 'draft',
        token: { kind: 'pool', key: 'fighter', color: 'azul' },
      },
      {
        _id: 'c2',
        name: 'Lyra',
        species: null,
        classes: [{ name: 'Mago', level: 3 }],
        level: 3,
        status: 'complete',
        token: null,
      },
    ]);
    const router = renderAt('/');
    const thorek = await screen.findByRole('link', { name: /Thorek/ }, { timeout: 10_000 });
    expect(thorek).toHaveTextContent('Enano · Guerrero · Nivel 5');
    expect(within(thorek).getByText('Borrador')).toBeInTheDocument();
    const lyra = screen.getByRole('link', { name: /Lyra/ });
    expect(within(lyra).queryByText('Borrador')).not.toBeInTheDocument();
    // Un borrador se retoma en el editor; uno terminado abre la hoja.
    expect(thorek).toHaveAttribute('href', '/personajes/c1/editar');
    expect(lyra).toHaveAttribute('href', '/personajes/c2');
    await userEvent.click(screen.getByRole('link', { name: 'Nuevo personaje' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/personajes/nuevo'));
    expect(await screen.findByRole('heading', { name: 'Identidad' })).toBeInTheDocument();
  }, 30_000);
});

describe('Inicio: firma', () => {
  it('firma al pie con el enlace del autor', async () => {
    queryResults.set('characters:listMine', []);
    renderAt('/');
    await screen.findByTestId('credit', undefined, { timeout: 10_000 });
    const credit = screen.getByTestId('credit');
    expect(credit).toHaveTextContent('© 2026 Hyus. Todos los derechos reservados.');
    const link = within(credit).getByRole('link', { name: 'Hyus' });
    expect(link).toHaveAttribute('href', 'https://hyus.dev');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  }, 30_000);
});

describe('editor: pasos', () => {
  it('retoma en el paso guardado y muestra el indicador', async () => {
    queryResults.set('characters:get', character({ editorStep: 3 }));
    renderAt('/personajes/c1/editar');
    expect(await screen.findByText('Paso 3 de 8: Combate')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Combate' })).toBeInTheDocument();
    // Bono de competencia derivado del nivel 5.
    expect(screen.getByLabelText('Bono de competencia')).toHaveTextContent('+3');
  });

  it('"Guardar y seguir" guarda el paso y avanza; "Atrás" vuelve', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ editorStep: 2 }));
    const router = renderAt('/personajes/c1/editar');
    await screen.findByText('Paso 2 de 8: Características');

    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    await waitFor(() => expect(router.state.location.search).toBe('?paso=3'));
    expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith({
      characterId: 'c1',
      data: {
        step: 2,
        abilities: { str: 16, dex: 14, con: 15, int: 8, wis: 12, cha: 10 },
      },
    });
    expect(await screen.findByText('Paso 3 de 8: Combate')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Atrás' }));
    expect(await screen.findByText('Paso 2 de 8: Características')).toBeInTheDocument();
  });

  it.each([
    ['sin tocarla', null, 10],
    ['25 pies', '25', 7.5],
  ])('velocidad en pies, %s: se guarda en metros', async (_, typed, saved) => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ speed: 10 }));
    renderAt('/personajes/c1/editar');
    const speed = await screen.findByLabelText(/^Velocidad \(pies\)/);
    expect(speed).toHaveValue(33);
    if (typed !== null) {
      await user.clear(speed);
      await user.type(speed, typed);
    }
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    await waitFor(() =>
      expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ speed: saved }) }),
      ),
    );
  });

  it('la velocidad solo admite múltiplos de 5 pies', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character());
    renderAt('/personajes/c1/editar');
    const speed = await screen.findByLabelText(/^Velocidad \(pies\)/);
    await user.clear(speed);
    await user.type(speed, '32');
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La velocidad va de 0 a 330 pies, en múltiplos de 5.',
    );
  });

  it('se puede saltar a cualquier paso con el selector', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character());
    renderAt('/personajes/c1/editar');
    await screen.findByText('Paso 3 de 8: Combate');
    await user.selectOptions(screen.getByLabelText('Ir al paso'), '8');
    expect(await screen.findByText('Paso 8 de 8: Dados de golpe')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Terminar' })).toBeInTheDocument();
  });

  it('Terminar guarda los dados, marca el personaje completo y abre la hoja', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character());
    const router = renderAt('/personajes/c1/editar?paso=8');
    await user.click(await screen.findByRole('button', { name: 'Terminar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/personajes/c1'));
    expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith({
      characterId: 'c1',
      data: { step: 8, hitDice: { d10: 5 } },
    });
    expect(mutationMocks.get('characters:complete')).toHaveBeenCalledWith({ characterId: 'c1' });
  });

  it.each([
    [4, ['Competencia', 'Pericia']],
    [5, ['Bono de ataque', 'Dados de daño']],
  ])('paso %i: los "?" de la guía no envían ni marcan nada', async (step, terms) => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ editorStep: step }));
    renderAt('/personajes/c1/editar');
    await screen.findByText(new RegExp(`Paso ${step} de 8`));
    const checked = () =>
      [...document.querySelectorAll('input')].map((i) => `${i.checked}:${i.value}`);
    const before = checked();
    for (const term of terms) {
      const mark = screen.getByRole('button', { name: `Qué es ${term}` });
      expect(mark.parentElement!.closest('button, label')).toBeNull();
      await user.click(mark);
      await user.keyboard('{Escape}');
    }
    expect(checked()).toEqual(before);
    expect(mutationMocks.get('characters:saveStep')).not.toHaveBeenCalled();
  });

  it('un error de validación local se muestra y no guarda', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ editorStep: 5 }));
    renderAt('/personajes/c1/editar');
    await screen.findByText('Paso 5 de 8: Ataques');
    const damage = attackGroup(1).getByLabelText('Daño');
    await user.clear(damage);
    await user.type(damage, 'mucho');
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('el daño debe ser como 1d8+3 o 2d6');
    expect(mutationMocks.get('characters:saveStep')).not.toHaveBeenCalled();
  });

  const attackGroup = (n: number) => within(screen.getByRole('group', { name: `Ataque ${n}` }));
  const findAttackGroup = async (n: number) =>
    within(await screen.findByRole('group', { name: `Ataque ${n}` }));
  const attack = (damageType: string) =>
    character({
      editorStep: 5,
      attacks: [{ name: 'Hacha', bonus: 6, damage: '1d12+3', damageType, note: null }],
    });
  const savedType = (damageType: string) => ({
    characterId: 'c1',
    data: expect.objectContaining({
      step: 5,
      attacks: [expect.objectContaining({ damageType })],
    }),
  });

  it('paso 5: cada ataque es un grupo con etiquetas sin número y ayudas', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', attack('cortante'));
    renderAt('/personajes/c1/editar');
    await user.click(await screen.findByRole('button', { name: /Añadir ataque/ }));

    for (const n of [1, 2]) {
      const group = attackGroup(n);
      expect(group.getByRole('heading', { name: `Ataque ${n}` })).toBeVisible();
      for (const label of ['Nombre', 'Bono de ataque', 'Daño', 'Tipo de daño', 'Nota']) {
        expect(group.getByLabelText(label)).toBeInTheDocument();
      }
      expect(group.getByLabelText('Bono de ataque')).toHaveAccessibleDescription(
        'Lo que sumas al d20 para acertar: característica + competencia.',
      );
      expect(group.getByLabelText('Daño')).toHaveAccessibleDescription(
        'Dados + característica, sin la competencia. Ej.: 1d8+3.',
      );
      expect(group.getByRole('button', { name: `Quitar ataque ${n}` })).toBeInTheDocument();
    }
  });

  it('paso 5: un ataque nuevo empieza en "cortante" y ofrece todos los tipos del SRD', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ editorStep: 5, attacks: [] }));
    renderAt('/personajes/c1/editar');
    await user.click(await screen.findByRole('button', { name: /Añadir ataque/ }));
    const select = attackGroup(1).getByLabelText('Tipo de daño');
    expect(select).toHaveValue('cortante');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([...DAMAGE_TYPES, 'Otro…']);
  });

  it('paso 5: elegir un tipo de la lista y guardarlo', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', attack('cortante'));
    renderAt('/personajes/c1/editar');
    await user.selectOptions((await findAttackGroup(1)).getByLabelText('Tipo de daño'), 'fuego');
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    await waitFor(() =>
      expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith(savedType('fuego')),
    );
  });

  it('paso 5: "Otro…" exige texto y guarda el tipo propio', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', attack('cortante'));
    renderAt('/personajes/c1/editar');
    await user.selectOptions((await findAttackGroup(1)).getByLabelText('Tipo de daño'), 'Otro…');
    expect(attackGroup(1).getByLabelText('Escribe el tipo de daño')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Hacha: escribe el tipo de daño.');
    expect(mutationMocks.get('characters:saveStep')).not.toHaveBeenCalled();

    await user.type(attackGroup(1).getByLabelText('Escribe el tipo de daño'), 'sombra');
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    await waitFor(() =>
      expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith(savedType('sombra')),
    );
  });

  it('paso 5: edita un tipo propio ya guardado', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', attack('sombra'));
    renderAt('/personajes/c1/editar');
    expect((await findAttackGroup(1)).getByLabelText('Tipo de daño')).toHaveDisplayValue('Otro…');
    const own = attackGroup(1).getByLabelText('Escribe el tipo de daño');
    expect(own).toHaveValue('sombra');
    await user.clear(own);
    await user.type(own, 'vacío');
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    await waitFor(() =>
      expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith(savedType('vacío')),
    );
  });

  it('paso 5: "Cortante" guardado selecciona "cortante" sin cambiar lo guardado', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', attack('Cortante'));
    renderAt('/personajes/c1/editar');
    expect((await findAttackGroup(1)).getByLabelText('Tipo de daño')).toHaveValue('cortante');
    expect(attackGroup(1).queryByLabelText('Escribe el tipo de daño')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    await waitFor(() =>
      expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith(savedType('Cortante')),
    );
  });

  it('paso 1 nuevo: crea el borrador con la identidad y el token de galería', async () => {
    const user = userEvent.setup();
    mutationMocks.set(
      'characters:create',
      vi.fn(async () => 'nuevo1'),
    );
    const router = renderAt('/personajes/nuevo');
    await user.type(await screen.findByLabelText('Nombre'), 'Mira');
    await user.selectOptions(screen.getByLabelText('Especie'), 'Mediano');
    await user.selectOptions(screen.getByLabelText('Clase 1'), 'Pícaro');
    await user.clear(screen.getByLabelText('Nivel 1'));
    await user.type(screen.getByLabelText('Nivel 1'), '4');
    await user.click(screen.getByRole('button', { name: 'Pícaro' }));
    await user.click(screen.getByRole('button', { name: 'Verde' }));
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/personajes/nuevo1/editar'));
    expect(mutationMocks.get('characters:create')).toHaveBeenCalledWith({
      name: 'Mira',
      species: 'Mediano',
      classes: [{ name: 'Pícaro', level: 4 }],
    });
    expect(mutationMocks.get('characters:setToken')).toHaveBeenCalledWith({
      characterId: 'nuevo1',
      token: { kind: 'pool', key: 'rogue', color: 'verde' },
    });
    expect(router.state.location.search).toBe('?paso=2');
  });

  it('paso 1: "Otra…" permite escribir especie y clase propias', async () => {
    const user = userEvent.setup();
    mutationMocks.set(
      'characters:create',
      vi.fn(async () => 'nuevo1'),
    );
    renderAt('/personajes/nuevo');
    await user.type(await screen.findByLabelText('Nombre'), 'Mira');
    expect(screen.queryByLabelText('Escribe tu especie')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Especie'), 'Otra…');
    expect(screen.getByLabelText('Escribe tu especie')).toHaveFocus();
    await user.keyboard('Hada');
    await user.selectOptions(screen.getByLabelText('Clase 1'), 'Otra…');
    expect(screen.getByLabelText('Escribe tu clase 1')).toHaveFocus();
    await user.keyboard('Alquimista');
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    await waitFor(() =>
      expect(mutationMocks.get('characters:create')).toHaveBeenCalledWith({
        name: 'Mira',
        species: 'Hada',
        classes: [{ name: 'Alquimista', level: 1 }],
      }),
    );
  });

  it('paso 1: un personaje con especie y clase propias se abre en "Otra…"', async () => {
    const user = userEvent.setup();
    queryResults.set(
      'characters:get',
      character({ species: 'Hada', classes: [{ name: 'guerrero', level: 2 }] }),
    );
    renderAt('/personajes/c1/editar?paso=1');
    expect(await screen.findByLabelText('Especie')).toHaveDisplayValue('Otra…');
    expect(screen.getByLabelText('Escribe tu especie')).toHaveValue('Hada');
    expect(screen.getByLabelText('Escribe tu especie')).not.toHaveFocus();
    // La comparación con la lista es exacta: "guerrero" no es "Guerrero".
    expect(screen.getByLabelText('Clase 1')).toHaveDisplayValue('Otra…');
    expect(screen.getByLabelText('Escribe tu clase 1')).toHaveValue('guerrero');
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    await waitFor(() =>
      expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith({
        characterId: 'c1',
        data: {
          step: 1,
          name: 'Thorek',
          species: 'Hada',
          classes: [{ name: 'guerrero', level: 2 }],
        },
      }),
    );
  });

  it('paso 1: especie "Otra…" vacía se guarda sin especie; clase "Otra…" vacía da error', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character());
    renderAt('/personajes/c1/editar?paso=1');
    await user.selectOptions(await screen.findByLabelText('Especie'), 'Otra…');
    await user.selectOptions(screen.getByLabelText('Clase 1'), 'Otra…');
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cada clase necesita un nombre.');
    expect(mutationMocks.get('characters:saveStep')).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText('Clase 1'), 'Mago');
    expect(screen.queryByLabelText('Escribe tu clase 1')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    await waitFor(() =>
      expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith({
        characterId: 'c1',
        data: {
          step: 1,
          name: 'Thorek',
          species: undefined,
          classes: [{ name: 'Mago', level: 5 }],
        },
      }),
    );
  });

  it('paso 1: el selector de token del jugador no ofrece monstruos', async () => {
    renderAt('/personajes/nuevo');
    await screen.findByLabelText('Nombre');
    expect(screen.queryByRole('button', { name: 'Goblin' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dragón' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Paladín' })).toBeInTheDocument();
  });

  it('característica: el modificador se calcula al escribir', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ editorStep: 2 }));
    renderAt('/personajes/c1/editar');
    const str = await screen.findByLabelText('Fuerza', { selector: 'input' });
    await user.clear(str);
    await user.type(str, '8');
    expect(screen.getByLabelText('Modificador de Fuerza')).toHaveTextContent('−1');
  });

  it('paso 4: el bono de la habilidad cambia con competencia y pericia', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ editorStep: 4 }));
    renderAt('/personajes/c1/editar');
    await screen.findByText('Paso 4 de 8: Salvaciones y habilidades');
    // FUE +3, bono de competencia +3 (nivel 5): pericia en Atletismo = +9.
    expect(screen.getByLabelText('Bono de Atletismo')).toHaveTextContent('+9');
    await user.click(screen.getByRole('radio', { name: 'Atletismo: competente' }));
    expect(screen.getByLabelText('Bono de Atletismo')).toHaveTextContent('+6');
    await user.click(screen.getByRole('radio', { name: 'Atletismo: sin competencia' }));
    expect(screen.getByLabelText('Bono de Atletismo')).toHaveTextContent('+3');
    expect(screen.getByLabelText('Bono de salvación de Fuerza')).toHaveTextContent('+6');
  });

  it('paso 6: calcula el bono de ataque y la CD de conjuros', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ editorStep: 6 }));
    queryResults.set('catalog:listSpells', { total: 0, items: [] });
    renderAt('/personajes/c1/editar');
    await screen.findByText('Paso 6 de 8: Conjuros');
    await user.selectOptions(screen.getByLabelText('Característica de lanzamiento'), 'wis');
    expect(screen.getByLabelText('Bono de ataque de conjuros')).toHaveTextContent('+4');
    expect(screen.getByLabelText('CD de conjuros')).toHaveTextContent('12');
  });

  it('paso 6: añade un conjuro del catálogo y lo guarda como preparado', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ editorStep: 6 }));
    queryResults.set('catalog:listSpells', {
      total: 1,
      items: [{ id: 's1', source: 'srd', nameEs: 'Bola de fuego', level: 3 }],
    });
    renderAt('/personajes/c1/editar');
    await screen.findByText('Paso 6 de 8: Conjuros');
    await user.click(screen.getByRole('button', { name: /Añadir conjuro/ }));
    await user.click(screen.getByRole('button', { name: 'Añadir Bola de fuego' }));
    await user.click(screen.getByRole('checkbox', { name: 'Bola de fuego: preparado' }));
    await user.click(screen.getByRole('button', { name: 'Guardar y seguir' }));
    await waitFor(() =>
      expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith({
        characterId: 'c1',
        data: expect.objectContaining({
          step: 6,
          spells: [{ source: 'srd', id: 's1', prepared: true }],
        }),
      }),
    );
  });
});

describe('hoja de solo lectura', () => {
  it('muestra cabecera, bonos calculados y botones Editar / Borrar', async () => {
    queryResults.set('characters:get', character({ status: 'complete' }));
    renderAt('/personajes/c1');
    expect(await screen.findByRole('heading', { name: 'Thorek', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Puntos de golpe: 30 de 44/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Editar/ })).toHaveAttribute(
      'href',
      '/personajes/c1/editar',
    );
    expect(screen.getByText('Hacha')).toBeInTheDocument();
    // Percepción pasiva: 10 + SAB +1 + competencia +3.
    expect(screen.getByText(/Percepción pasiva 14/)).toBeInTheDocument();
  });

  it('Borrar pide confirmación y borra al confirmar', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ status: 'complete' }));
    const router = renderAt('/personajes/c1');
    await user.click(await screen.findByRole('button', { name: 'Borrar' }));
    const dialog = screen.getByRole('dialog');
    expect(mutationMocks.get('characters:remove')).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Borrar' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Borrar personaje' }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(mutationMocks.get('characters:remove')).toHaveBeenCalledWith({ characterId: 'c1' });
  });

  it('muestra el Cansancio junto a la vida solo si es mayor que 0', async () => {
    queryResults.set('characters:get', character({ status: 'complete', exhaustion: 2 }));
    renderAt('/personajes/c1');
    expect(await screen.findByText('Cansancio 2')).toBeInTheDocument();
  });

  it('sin Cansancio no dice nada', async () => {
    queryResults.set('characters:get', character({ status: 'complete', exhaustion: 0 }));
    renderAt('/personajes/c1');
    await screen.findByRole('heading', { name: 'Thorek' });
    expect(screen.queryByText(/Cansancio/)).not.toBeInTheDocument();
  });

  it('un personaje inexistente o ajeno muestra un aviso', async () => {
    queryResults.set('characters:get', null);
    renderAt('/personajes/zzz');
    expect(await screen.findByRole('alert')).toHaveTextContent('No encontramos este personaje.');
  });
});

describe('términos en inglés (§9.3)', () => {
  beforeEach(() => useSettingsStore.setState({ terms: 'en' }));
  afterEach(() => useSettingsStore.setState({ terms: 'es' }));

  it('la Ficha muestra siglas, nombres y los dos nombres de cada conjuro', async () => {
    queryResults.set(
      'characters:get',
      character({
        status: 'complete',
        species: 'Elfo',
        classes: [{ name: 'Mago', level: 5 }],
        spellAbility: 'int',
        spells: [
          {
            source: 'srd',
            id: 's1',
            nameEs: 'Bola de fuego',
            nameEn: 'Fireball',
            level: 3,
            damage: '8d6',
            prepared: true,
          },
        ],
      }),
    );
    renderAt('/personajes/c1');
    expect(await screen.findByText(/Elf · Wizard 5/)).toBeInTheDocument();
    expect(screen.getByText('AC')).toBeInTheDocument();
    expect(screen.getByText('Spell Save DC')).toBeInTheDocument();
    expect(screen.getByText(/Proficiency \+3 · Passive Perception/)).toBeInTheDocument();
    expect(screen.getByText('Athletics')).toBeInTheDocument();
    expect(screen.getAllByText('Strength').length).toBeGreaterThan(0);
    expect(screen.getByText(/1d12\+3 slashing/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Hit Points: 30 of 44' })).toBeInTheDocument();
    expect(screen.getByText('Fireball')).toBeInTheDocument();
    expect(screen.getByText('Bola de fuego')).toBeInTheDocument();
  });

  it('el editor muestra especie, clase y daño en inglés y envía el valor en español', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ editorStep: 1 }));
    renderAt('/personajes/c1/editar?paso=1');
    const species = await screen.findByLabelText('Species');
    expect(species).toHaveDisplayValue('Dwarf');
    expect(screen.getByLabelText('Class 1')).toHaveDisplayValue('Fighter');
    await user.selectOptions(species, 'Elf');
    await user.selectOptions(screen.getByLabelText('Class 1'), 'Wizard');
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ species: 'Elfo', classes: [{ name: 'Mago', level: 5 }] }),
      }),
    );
  });

  it('al guardar un ataque se envía el tipo de daño en español', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', character({ editorStep: 5 }));
    renderAt('/personajes/c1/editar?paso=5');
    const type = await screen.findByLabelText('Damage Type');
    expect(type).toHaveDisplayValue('slashing');
    await user.selectOptions(type, 'fire');
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(mutationMocks.get('characters:saveStep')).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          attacks: [expect.objectContaining({ damageType: 'fuego' })],
        }),
      }),
    );
  });
});

/** Palabras del juego en español que no deben aparecer con "Inglés" (§9.3). */
const SPANISH = new RegExp(
  `(?<![\\p{L}])(${[
    'PV|CA|CD|VD|FUE|DES|SAB|CAR|Nv|sin|mod',
    'Fuerza|Destreza|Constitución|Inteligencia|Sabiduría|Carisma',
    'Acrobacias|Atletismo|Sigilo|Percepción|Engaño|Historia|Medicina',
    'Enano|Guerrero|Elfo|Mago|cortante|fuego',
    'Identidad|Características?|Combate|Salvaci[oó]n(es)?|Habilidad(es)?|Ataques?|Conjuros?',
    'Rasgos?|Dados?|golpe|Nombre|Especie|Clases?|Nivel|Nota|Daño|Bono|Tipo|Cantidad',
    'Iniciativa|Velocidad|Competencia|competente|Pericia|Preparado|preparado|Truco',
    'Espacios|Ninguna|Todos|Propio|Otra|Otro|modificador|armadura|máximos',
  ].join('|')})(?![\\p{L}])`,
  'iu',
);

/** Cada frase `es` que difiere de la inglesa, como patrón (los datos, comodín). */
function spanishPhrases(es: object, en: object): RegExp[] {
  const HOLE = '§';
  const render = (v: unknown) =>
    typeof v === 'function' ? String(v(...Array.from({ length: v.length }, () => HOLE))) : v;
  return Object.entries(es).flatMap(([key, value]) => {
    const other = (en as Record<string, unknown>)[key];
    if (Array.isArray(value)) {
      return spanishPhrases({ ...value }, { ...(other as string[]) });
    }
    if (typeof value === 'object') return spanishPhrases(value as object, other as object);
    const text = render(value) as string;
    if (text === render(other)) return [];
    const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(HOLE, '.+');
    return [new RegExp(`(?<![\\p{L}])${escaped}(?![\\p{L}])`, 'u')];
  });
}
const PHRASES = [
  ...spanishPhrases(CHARACTER_PHRASES.es, CHARACTER_PHRASES.en),
  ...spanishPhrases(TOKEN_PHRASES.es, TOKEN_PHRASES.en),
];

/** Todo lo legible de la pantalla: textos y nombres accesibles. */
function readable(): string[] {
  const root = document.body.cloneNode(true) as HTMLElement;
  // Aparte: el segundo nombre del SRD (§9.3).
  root.querySelectorAll('[class*="dualName"] small').forEach((el) => el.remove());
  const out: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) out.push(walker.currentNode.textContent ?? '');
  for (const el of root.querySelectorAll('*')) {
    for (const attr of ['aria-label', 'title', 'placeholder']) {
      const v = el.getAttribute(attr);
      if (v) out.push(v);
    }
  }
  return out.map((s) => s.trim()).filter((s) => s !== '');
}
const expectNoSpanish = () =>
  expect(readable().filter((s) => SPANISH.test(s) || PHRASES.some((r) => r.test(s)))).toEqual([]);

describe('barrido en inglés: ninguna frase mezcla idiomas', () => {
  beforeEach(() => useSettingsStore.setState({ terms: 'en' }));
  afterEach(() => useSettingsStore.setState({ terms: 'es' }));

  const hero = (over: Record<string, unknown> = {}) =>
    character({
      spellAbility: 'wis',
      slots: { '1': { total: 3, used: 1 } },
      features: '',
      attacks: [{ name: 'Axe', bonus: 6, damage: '1d12+3', damageType: 'cortante', note: null }],
      spells: [
        {
          source: 'srd',
          id: 's0',
          nameEs: 'Luz',
          nameEn: 'Light',
          level: 0,
          damage: null,
          prepared: true,
        },
      ],
      ...over,
    });

  it('la Ficha', async () => {
    queryResults.set('characters:get', hero({ status: 'complete', hpTemp: 5 }));
    renderAt('/personajes/c1');
    await screen.findByText('Spell Save DC');
    for (const title of ['Abilities', 'Saving Throws', 'Skills', 'Attacks', 'Spells', 'Traits']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
    expect(screen.getByText('Cantrip')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Hit Points: 30 of 44, plus 5 temporary' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Hit Dice: 4\/5 d10/)).toBeInTheDocument();
    expectNoSpanish();
  });

  it('la Ficha con Cansancio', async () => {
    queryResults.set('characters:get', hero({ status: 'complete', exhaustion: 2 }));
    renderAt('/personajes/c1');
    await screen.findByText('Exhaustion 2');
    expectNoSpanish();
  });

  it('la Ficha vacía', async () => {
    queryResults.set('characters:get', hero({ attacks: [], spells: [], spellAbility: null }));
    renderAt('/personajes/c1');
    await screen.findByText('No attacks.');
    expectNoSpanish();
  });

  it('el barrido reconoce las frases españolas', () => {
    for (const text of ['Guardar y seguir', 'Mostrando 1 de 40. Afina la búsqueda.', 'Borrador']) {
      expect(PHRASES.some((r) => r.test(text))).toBe(true);
    }
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('el paso %i del editor', async (step) => {
    const user = userEvent.setup();
    queryResults.set('characters:get', hero({ editorStep: 8 }));
    queryResults.set('catalog:listSpells', {
      total: 40,
      items: [{ id: 's1', source: 'custom', nameEs: 'Rayo', nameEn: 'Ray', level: 1 }],
    });
    renderAt(`/personajes/c1/editar?paso=${step}`);
    await screen.findByText(new RegExp(`^Step ${step} of 8:`));
    if (step === 6) await user.click(screen.getByRole('button', { name: 'Add spell' }));
    expectNoSpanish();
  });

  it('el personaje nuevo, con "Other…", "No species" y "Choose a class"', async () => {
    const user = userEvent.setup();
    renderAt('/personajes/nuevo');
    const species = await screen.findByLabelText('Species');
    expect(species).toHaveDisplayValue('No species');
    expect(screen.getByLabelText('Class 1')).toHaveDisplayValue('Choose a class');
    await user.selectOptions(species, 'Other…');
    await user.selectOptions(screen.getByLabelText('Class 1'), 'Other…');
    expectNoSpanish();
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The character needs a name.');
    expectNoSpanish();
  });

  it('las validaciones salen en inglés', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', hero({ editorStep: 5 }));
    renderAt('/personajes/c1/editar?paso=5');
    await user.clear(await screen.findByLabelText('Attack Bonus'));
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Axe, bonus: enter a whole number.');
    expectNoSpanish();
    expect(mutationMocks.get('characters:saveStep')).not.toHaveBeenCalled();
  });

  it('el diálogo de borrado, la hoja ajena y el personaje que no existe', async () => {
    const user = userEvent.setup();
    queryResults.set('characters:get', hero({ status: 'complete' }));
    renderAt('/personajes/c1');
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('button', { name: 'Delete character' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expectNoSpanish();
  });

  it('la hoja de otro jugador', async () => {
    queryResults.set('characters:get', hero({ isOwner: false }));
    renderAt('/personajes/c1');
    await screen.findByText(/^Read only/);
    expectNoSpanish();
  });

  it.each(['/personajes/c1', '/personajes/c1/editar'])('no encontrado en %s', async (path) => {
    queryResults.set('characters:get', null);
    renderAt(path);
    await screen.findByRole('alert');
    expectNoSpanish();
  });

  it('la subida de imagen y su error', async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderAt('/personajes/nuevo');
    await user.click(await screen.findByRole('tab', { name: 'Upload image' }));
    await user.upload(
      screen.getByLabelText('Choose image', { selector: 'input' }),
      new File(['x'], 'a.gif', { type: 'image/gif' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Unsupported format.');
    expectNoSpanish();
  });
});
