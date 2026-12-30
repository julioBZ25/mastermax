import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SRD_ATTRIBUTION } from '../content/attribution';
import { SRD_ATTRIBUTION_EN } from '../content/catalog';
import { useSettingsStore } from '../store/settings';
import { mutationMocks, queryResults, resetConvexMock } from '../test/convexMock';
import { Ajustes } from './Ajustes';

const signOut = vi.fn(async () => {});
const navigate = vi.fn();
vi.mock('convex/react', async () => {
  const m = await import('../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});
vi.mock('@convex-dev/auth/react', () => ({ useAuthActions: () => ({ signOut }) }));
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}));

function setup() {
  render(
    <MemoryRouter>
      <Ajustes />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetConvexMock();
  signOut.mockClear();
  navigate.mockClear();
  localStorage.clear();
  useSettingsStore.setState({ vibration: true, sound: true, terms: 'es' });
  queryResults.set('profiles:me', { userId: 'u1', displayName: 'Ana', email: 'ana@example.com' });
});

describe('Ajustes', () => {
  it('la atribución del SRD coincide carácter por carácter con la especificación §9.1', () => {
    const spec = readFileSync(resolve(process.cwd(), 'docs/ESPECIFICACION.md'), 'utf8');
    const line = spec
      .split('\n')
      .find((l) => l.includes('**Español** (versión principal de la app):'))!;
    const expected = line.split('): *')[1]!.replace(/\*$/, '');
    expect(SRD_ATTRIBUTION).toBe(expected);

    setup();
    const paragraph = screen.getByTestId('srd-attribution');
    expect(paragraph.textContent).toBe(expected);
    const links = within(paragraph).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://www.dndbeyond.com/srd',
      'https://creativecommons.org/licenses/by/4.0/legalcode',
    ]);
  });

  it.each(['es', 'en'] as const)(
    'con los términos en "%s" se ve además la atribución oficial en inglés, literal (§9.1)',
    (terms) => {
      useSettingsStore.setState({ terms });
      const spec = readFileSync(resolve(process.cwd(), 'docs/ESPECIFICACION.md'), 'utf8');
      const line = spec.split('\n').find((l) => l.includes('**Inglés** (si hay interfaz'))!;
      const expected = line.split('): *')[1]!.replace(/\*$/, '');
      expect(SRD_ATTRIBUTION_EN).toBe(expected);
      setup();
      const paragraph = screen.getByTestId('srd-attribution-en');
      expect(paragraph.textContent).toBe(expected);
      expect(paragraph).toHaveAttribute('lang', 'en');
      expect(
        within(paragraph)
          .getAllByRole('link')
          .map((a) => a.getAttribute('href')),
      ).toEqual([
        'https://www.dndbeyond.com/srd',
        'https://creativecommons.org/licenses/by/4.0/legalcode',
      ]);
      expect(screen.getByLabelText('Términos del juego')).toHaveAccessibleDescription(
        'Para quien tiene el manual en inglés. Cambia al inglés la hoja, el combate, el catálogo, el bestiario y los encuentros; el resto de la app sigue en español.',
      );
    },
  );

  it('"Acerca de" firma la app y separa sus derechos de la licencia del SRD', () => {
    setup();
    const credit = screen.getByTestId('credit');
    expect(credit).toHaveTextContent('© 2026 Hyus. Todos los derechos reservados.');
    const link = within(credit).getByRole('link', { name: 'Hyus' });
    expect(link).toHaveAttribute('href', 'https://hyus.dev');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    const note = screen.getByText(
      'Los derechos son sobre la app. El contenido del SRD 5.2.1 conserva su propia licencia, indicada aquí.',
    );
    expect(credit.nextElementSibling).toBe(note);
    expect(
      screen.getByText('Las distancias del texto en español se han convertido de metros a pies.'),
    ).toBeInTheDocument();
  });

  it('Acerca de dice "Compatible con la quinta edición" y no nombra el juego', () => {
    setup();
    expect(screen.getByText(/Compatible con la quinta edición/)).toBeInTheDocument();
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/D&D|Dungeons/i);
    // "Wizards" solo aparece dentro de las dos atribuciones literales.
    const outside = text.replace(SRD_ATTRIBUTION, '').replace(SRD_ATTRIBUTION_EN, '');
    expect(outside).not.toMatch(/Wizards/);
  });

  it('Términos del juego: Español por defecto, se puede pasar a Inglés y se guarda', async () => {
    setup();
    const select = screen.getByLabelText('Términos del juego');
    expect(select).toBeEnabled();
    expect(select).toHaveValue('es');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Español', 'Inglés']);
    expect(select).toHaveAccessibleDescription(/Para quien tiene el manual en inglés/);
    await userEvent.selectOptions(select, 'en');
    expect(useSettingsStore.getState().terms).toBe('en');
    expect(JSON.parse(localStorage.getItem('mastermax.settings')!).state.terms).toBe('en');
  });

  it('Vibración y Sonido se guardan en localStorage', async () => {
    setup();
    const vibration = screen.getByRole('switch', { name: 'Vibración' });
    expect(vibration).toBeChecked();
    await userEvent.click(vibration);
    await userEvent.click(screen.getByRole('switch', { name: 'Sonido' }));
    expect(JSON.parse(localStorage.getItem('mastermax.settings')!).state).toEqual({
      vibration: false,
      sound: false,
      guide: true,
      guideCollapsed: false,
      terms: 'es',
    });
  });

  it('"Modo guía" viene encendido, con ayuda, y se puede apagar', async () => {
    useSettingsStore.setState({ guide: true });
    setup();
    const guide = screen.getByRole('switch', { name: 'Modo guía' });
    expect(guide).toBeChecked();
    expect(guide).toHaveAccessibleDescription(/qué puedes hacer/);
    await userEvent.click(guide);
    expect(useSettingsStore.getState().guide).toBe(false);
    useSettingsStore.setState({ guide: true });
  });

  it.each([
    ['es', 'Glosario', 'Cerrar', 'Buscar en el glosario'],
    ['en', 'Glossary', 'Close', 'Search the glossary'],
  ] as const)('el glosario sale entero en "%s"', async (terms, title, close, search) => {
    useSettingsStore.setState({ terms });
    setup();
    const opener = screen.getByRole('button', { name: 'Ver glosario' });
    await userEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: title });
    expect(dialog).toHaveAttribute('lang', terms);
    expect(within(dialog).getByRole('searchbox', { name: search })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: close }));
    expect(opener).toHaveFocus();
  });

  it('cambia el nombre visible recortado y valida el largo', async () => {
    setup();
    const input = screen.getByLabelText('Nombre visible');
    expect(input).toHaveValue('Ana');
    await userEvent.clear(input);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar nombre' }));
    expect(screen.getByRole('alert')).toHaveTextContent('entre 1 y 40');
    expect(mutationMocks.get('profiles:setDisplayName')).not.toHaveBeenCalled();

    await userEvent.type(input, '  Lía  ');
    mutationMocks.get('profiles:setDisplayName')!.mockResolvedValue('Lía');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar nombre' }));
    expect(mutationMocks.get('profiles:setDisplayName')).toHaveBeenCalledWith({
      displayName: 'Lía',
    });
    expect(await screen.findByText('Nombre guardado.')).toBeInTheDocument();
  });

  it('cerrar sesión', async () => {
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(signOut).toHaveBeenCalled();
  });

  describe('borrar mi cuenta', () => {
    async function openDialog() {
      setup();
      await userEvent.click(screen.getByRole('button', { name: 'Borrar mi cuenta' }));
      return screen.getByRole('dialog', { name: 'Borrar mi cuenta' });
    }

    it('el botón del diálogo solo se habilita al escribir BORRAR exacto', async () => {
      const dialog = await openDialog();
      const confirm = within(dialog).getByRole('button', { name: 'Borrar mi cuenta' });
      const input = within(dialog).getByLabelText(/Escribe BORRAR/);
      expect(confirm).toBeDisabled();
      await userEvent.type(input, 'borrar');
      expect(confirm).toBeDisabled();
      await userEvent.clear(input);
      await userEvent.type(input, 'BORRAR');
      expect(confirm).toBeEnabled();
    });

    it('confirmar llama al servidor, cierra la sesión local y vuelve a /acceso', async () => {
      const dialog = await openDialog();
      await userEvent.type(within(dialog).getByLabelText(/Escribe BORRAR/), 'BORRAR');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Borrar mi cuenta' }));
      expect(mutationMocks.get('account:deleteMyAccount')).toHaveBeenCalledWith({
        confirmation: 'BORRAR',
      });
      await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/acceso', { replace: true }));
      expect(signOut).toHaveBeenCalled();
    });

    it('cancelar no borra nada', async () => {
      const dialog = await openDialog();
      await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(mutationMocks.get('account:deleteMyAccount')).not.toHaveBeenCalled();
    });

    it('sin escribir BORRAR, Enter no envía', async () => {
      const dialog = await openDialog();
      await userEvent.type(within(dialog).getByLabelText(/Escribe BORRAR/), 'nada{Enter}');
      expect(mutationMocks.get('account:deleteMyAccount')).not.toHaveBeenCalled();
    });
  });
});
