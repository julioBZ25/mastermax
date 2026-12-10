import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStatusContext } from '../../auth/status';
import { routes } from '../../routes';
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
