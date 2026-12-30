import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStatusContext } from '../../auth/status';
import { routes } from '../../routes';
import { useSettingsStore } from '../../store/settings';
import { mutationMocks, queryArgs, queryResults, resetConvexMock } from '../../test/convexMock';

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

const spellRow = (over = {}) => ({
  id: 's1',
  source: 'srd',
  nameEs: 'Bola de fuego',
  nameEn: 'Fireball',
  level: 3,
  school: 'Evocación',
  concentration: false,
  ritual: false,
  damage: '8d6',
  ...over,
});

beforeEach(() => {
  resetConvexMock();
  queryResults.set('profiles:me', { userId: 'u1', displayName: 'Ana', email: 'a@b.c' });
  queryResults.set('catalog:listSpells', {
    total: 2,
    items: [
      spellRow(),
      spellRow({ id: 'c1', source: 'custom', nameEs: 'Lluvia de chispas', damage: '4d6' }),
    ],
  });
  queryResults.set('catalog:listMonsters', {
    total: 1,
    types: ['Humanoide'],
    items: [
      {
        id: 'm1',
        source: 'srd',
        nameEs: 'Guerrero goblin',
        type: 'Humanoide',
        size: 'Pequeño',
        cr: '1/4',
        ac: 15,
        hp: 10,
        category: 'monster',
      },
    ],
  });
  queryResults.set('catalog:listConditions', [
    { id: 'k1', nameEs: 'Cegado', nameEn: 'Blinded', hasLevels: false },
  ]);
});

describe('Catálogo', () => {
  it('Inicio enlaza al catálogo', () => {
    renderAt('/');
    expect(screen.getByRole('link', { name: 'Catálogo de reglas' })).toHaveAttribute(
      'href',
      '/catalogo',
    );
  });

  it('mezcla conjuros del SRD y propios con su etiqueta', () => {
    renderAt('/catalogo');
    expect(screen.getByText('Bola de fuego')).toBeInTheDocument();
    expect(screen.getByText('Lluvia de chispas')).toBeInTheDocument();
    expect(screen.getAllByText('SRD 5.2.1').length).toBeGreaterThan(0);
    expect(screen.getByText('Propio')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nuevo conjuro' })).toHaveAttribute(
      'href',
      '/catalogo/conjuros/nuevo',
    );
  });

  it('el filtro de nivel llega a la consulta', async () => {
    renderAt('/catalogo');
    await userEvent.selectOptions(screen.getByLabelText('Nivel'), '3');
    expect(queryArgs.get('catalog:listSpells')).toMatchObject({ level: 3 });
  });

  it('pestañas de monstruos y estados', async () => {
    renderAt('/catalogo');
    await userEvent.click(screen.getByRole('tab', { name: 'Monstruos' }));
    expect(screen.getByText('Guerrero goblin')).toBeInTheDocument();
    expect(screen.getByText(/VD 1\/4/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Estados' }));
    expect(screen.getByText('Cegado')).toBeInTheDocument();
  });

  it('"Mostrar más" aparece solo si hay más resultados', () => {
    renderAt('/catalogo');
    expect(screen.queryByRole('button', { name: 'Mostrar más' })).toBeNull();
    queryResults.set('catalog:listSpells', { total: 100, items: [spellRow()] });
    renderAt('/catalogo');
    expect(screen.getByRole('button', { name: 'Mostrar más' })).toBeInTheDocument();
  });

  it('el formulario valida dados y envía el conjuro nuevo', async () => {
    mutationMocks.set(
      'spells:createCustom',
      vi.fn(async () => 'c9'),
    );
    renderAt('/catalogo/conjuros/nuevo');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar conjuro' }));
    expect(screen.getByRole('alert')).toHaveTextContent('El nombre es obligatorio');
    await userEvent.type(screen.getByLabelText('Nombre'), 'Lluvia de chispas');
    await userEvent.type(screen.getByLabelText('Alcance'), '18 m');
    await userEvent.type(screen.getByLabelText('Dados de daño'), '2d');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar conjuro' }));
    expect(screen.getByRole('alert')).toHaveTextContent('formato 2d6');
    await userEvent.clear(screen.getByLabelText('Dados de daño'));
    await userEvent.type(screen.getByLabelText('Dados de daño'), '1d10+3');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar conjuro' }));
    const fn = mutationMocks.get('spells:createCustom')!;
    expect(fn).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Lluvia de chispas',
        level: 1,
        damage: '1d10+3',
        range: '18 m',
      }),
    );
  });

  async function fillSpell() {
    await userEvent.type(screen.getByLabelText('Nombre'), 'Lluvia de chispas');
    await userEvent.type(screen.getByLabelText('Alcance'), '18 m');
    await userEvent.type(screen.getByLabelText('Dados de daño'), '1d10');
  }
  const ownSpell = (damageType: string) => ({
    id: 'c1',
    source: 'custom',
    mine: true,
    nameEs: 'Lluvia de chispas',
    level: 3,
    school: 'Evocación',
    time: 'Acción',
    range: '18 m',
    components: 'V, S',
    duration: 'Instantáneo',
    concentration: false,
    ritual: false,
    resolution: 'none',
    saveAbility: null,
    damage: '4d6',
    damageType,
    scaling: null,
    description: 'Chispas.',
    classes: [],
  });

  it.each([
    ['fuego', 'fuego', null],
    ['Otro…', 'sombra', 'sombra'],
    ['Sin tipo', undefined, null],
  ])('conjuro nuevo: el tipo de daño "%s" se envía como %s', async (option, sent, typed) => {
    mutationMocks.set(
      'spells:createCustom',
      vi.fn(async () => 'c9'),
    );
    renderAt('/catalogo/conjuros/nuevo');
    await fillSpell();
    await userEvent.selectOptions(screen.getByLabelText('Tipo de daño'), option);
    if (typed) await userEvent.type(screen.getByLabelText('Escribe el tipo de daño'), typed);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar conjuro' }));
    expect(mutationMocks.get('spells:createCustom')).toHaveBeenCalledWith(
      expect.objectContaining({ damageType: sent }),
    );
  });

  it('editar un conjuro con tipo propio lo muestra en "Otro…" y deja cambiarlo', async () => {
    queryResults.set('catalog:getSpell', ownSpell('sombra'));
    renderAt('/catalogo/conjuros/propio/c1/editar');
    expect(screen.getByLabelText('Tipo de daño')).toHaveDisplayValue('Otro…');
    const own = screen.getByLabelText('Escribe el tipo de daño');
    expect(own).toHaveValue('sombra');
    await userEvent.clear(own);
    await userEvent.type(own, 'vacío');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar conjuro' }));
    expect(mutationMocks.get('spells:updateCustom')).toHaveBeenCalledWith(
      expect.objectContaining({ spellId: 'c1', damageType: 'vacío' }),
    );
  });

  it('el alcance se muestra en pies y, sin tocarlo, se guarda como estaba', async () => {
    queryResults.set('catalog:getSpell', ownSpell('fuego'));
    renderAt('/catalogo/conjuros/propio/c1/editar');
    expect(screen.getByLabelText('Alcance')).toHaveValue('60 pies');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar conjuro' }));
    expect(mutationMocks.get('spells:updateCustom')).toHaveBeenCalledWith(
      expect.objectContaining({ range: '18 m', description: 'Chispas.' }),
    );
  });

  it('editar un conjuro con "Cortante" selecciona "cortante"', () => {
    queryResults.set('catalog:getSpell', ownSpell('Cortante'));
    renderAt('/catalogo/conjuros/propio/c1/editar');
    expect(screen.getByLabelText('Tipo de daño')).toHaveValue('cortante');
    expect(screen.queryByLabelText('Escribe el tipo de daño')).not.toBeInTheDocument();
  });

  it('el detalle de un conjuro propio ofrece editar y borrar', () => {
    queryResults.set('catalog:getSpell', {
      id: 'c1',
      source: 'custom',
      mine: true,
      nameEs: 'Lluvia de chispas',
      nameEn: null,
      level: 3,
      school: 'Evocación',
      time: 'Acción',
      range: '18 m',
      components: 'V, S',
      duration: 'Instantáneo',
      concentration: false,
      ritual: false,
      resolution: 'save',
      saveAbility: 'dex',
      damage: '4d6',
      damageType: 'fuego',
      scaling: null,
      description: 'Chispas.',
      classes: [],
    });
    renderAt('/catalogo/conjuros/propio/c1');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Lluvia de chispas' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Salvación de Destreza')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Editar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Borrar' })).toBeInTheDocument();
  });
});

describe('términos en inglés y nombre en inglés (§9.3)', () => {
  beforeEach(() => useSettingsStore.setState({ terms: 'en' }));
  afterEach(() => useSettingsStore.setState({ terms: 'es' }));

  it('el catálogo muestra los dos nombres, la escuela en inglés y pide ordenar por inglés', () => {
    renderAt('/catalogo?pestana=conjuros');
    const link = screen.getByRole('link', { name: /Bola de fuego/ });
    expect(link).toHaveTextContent('Bola de fuego');
    expect(link).toHaveTextContent('Evocation');
    expect(queryArgs.get('catalog:listSpells')).toMatchObject({ lang: 'en' });
    const school = within(screen.getByLabelText('School')).getByRole('option', {
      name: 'Evocation',
    });
    expect(school).toHaveValue('Evocación');
  });

  it('el formulario propio guarda el nombre en inglés y los valores en español', async () => {
    const user = userEvent.setup();
    renderAt('/catalogo/conjuros/nuevo');
    await user.type(screen.getByLabelText('Name'), 'Lanza');
    await user.type(screen.getByLabelText('English name'), ' Ember Lance ');
    await user.type(screen.getByLabelText('Range'), '9 m');
    await user.selectOptions(screen.getByLabelText('School'), 'Necromancy');
    await user.click(screen.getByRole('button', { name: 'Save spell' }));
    expect(mutationMocks.get('spells:createCustom')).toHaveBeenCalledWith(
      expect.objectContaining({ nameEn: 'Ember Lance', school: 'Nigromancia' }),
    );
  });

  it('vaciar el nombre en inglés al editar envía el texto vacío', async () => {
    const user = userEvent.setup();
    queryResults.set('catalog:getSpell', {
      id: 'c1',
      source: 'custom',
      mine: true,
      nameEs: 'Lluvia de chispas',
      nameEn: 'Sparks',
      level: 1,
      school: 'Evocación',
      time: 'Acción',
      range: '18 m',
      components: 'V, S',
      duration: 'Instantáneo',
      concentration: false,
      ritual: false,
      resolution: 'none',
      saveAbility: null,
      damage: null,
      damageType: null,
      scaling: null,
      description: '',
      classes: [],
    });
    renderAt('/catalogo/conjuros/propio/c1/editar');
    await user.clear(screen.getByLabelText('English name'));
    await user.click(screen.getByRole('button', { name: 'Save spell' }));
    expect(mutationMocks.get('spells:updateCustom')).toHaveBeenCalledWith(
      expect.objectContaining({ nameEn: '' }),
    );
  });
});
