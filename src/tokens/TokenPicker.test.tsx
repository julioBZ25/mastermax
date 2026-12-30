import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '../store/settings';
import { TokenPicker } from './TokenPicker';
import { HERO_KEYS, MONSTER_KEYS, PORTRAIT_LABELS, SWATCH_KEYS } from './keys';
import { Token } from './Token';

const galleryButtons = () =>
  screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
const portraitLabels = () =>
  galleryButtons()
    .map((b) => b.getAttribute('aria-label'))
    .slice(0, HERO_KEYS.length + MONSTER_KEYS.length);

describe('TokenPicker', () => {
  afterEach(() => useSettingsStore.setState({ terms: 'es' }));

  it('jugadores: solo los 12 héroes y los 6 colores, sin retratos de monstruos', () => {
    render(<TokenPicker allowed="heroes" value={null} onChange={() => {}} />);
    const labels = galleryButtons().map((b) => b.getAttribute('aria-label'));
    for (const key of HERO_KEYS) expect(labels).toContain(PORTRAIT_LABELS[key]);
    for (const key of MONSTER_KEYS) expect(labels).not.toContain(PORTRAIT_LABELS[key]);
    expect(galleryButtons()).toHaveLength(HERO_KEYS.length + SWATCH_KEYS.length);
    expect(screen.queryByText('Monstruos')).not.toBeInTheDocument();
  });

  it('Master ("all"): primero los monstruos y luego los héroes', () => {
    render(<TokenPicker allowed="all" value={null} onChange={() => {}} />);
    expect(portraitLabels()).toEqual([
      ...MONSTER_KEYS.map((k) => PORTRAIT_LABELS[k]),
      ...HERO_KEYS.map((k) => PORTRAIT_LABELS[k]),
    ]);
    const titles = screen.getAllByText(/^(Monstruos|Héroes)$/).map((e) => e.textContent);
    expect(titles).toEqual(['Monstruos', 'Héroes']);
  });

  it('en inglés nombra retratos y grupos en inglés y guarda la misma clave', async () => {
    useSettingsStore.setState({ terms: 'en' });
    const onChange = vi.fn();
    render(<TokenPicker allowed="all" value={null} onChange={onChange} />);
    const titles = screen.getAllByText(/^(Monsters|Heroes)$/).map((e) => e.textContent);
    expect(titles).toEqual(['Monsters', 'Heroes']);
    expect(screen.getByRole('button', { name: 'Skeleton' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Purple' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Gallery' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Token preview' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Wizard' }));
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'pool', key: 'mage', color: 'azul' });
  });

  it('elegir un retrato y un color informa de la selección', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<TokenPicker allowed="heroes" value={null} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Mago' }));
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'pool', key: 'mage', color: 'azul' });

    rerender(
      <TokenPicker
        allowed="heroes"
        value={{ kind: 'pool', key: 'mage', color: 'azul' }}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('button', { name: 'Mago' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Púrpura' }));
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'pool', key: 'mage', color: 'purpura' });
  });

  it('la pestaña de subida muestra el formato, el peso y el tamaño mínimo', async () => {
    const user = userEvent.setup();
    render(<TokenPicker allowed="heroes" value={null} onChange={() => {}} />);
    await user.click(screen.getByRole('tab', { name: 'Subir imagen' }));
    expect(screen.getByText(/PNG, JPG o WEBP · máx\. 5 MB · mínimo 128×128/)).toBeInTheDocument();
  });

  it('un formato no válido o un archivo grande se rechaza con su mensaje', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<TokenPicker allowed="heroes" value={null} onChange={() => {}} />);
    await user.click(screen.getByRole('tab', { name: 'Subir imagen' }));
    const input = screen.getByLabelText('Elegir imagen', { selector: 'input' });
    await user.upload(input, new File(['x'], 'a.gif', { type: 'image/gif' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Formato no válido. Usa PNG, JPG o WEBP.',
    );
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'b.png', { type: 'image/png' });
    await user.upload(input, big);
    expect(await screen.findByRole('alert')).toHaveTextContent('La imagen pesa más de 5 MB.');
  });
});

describe('Token', () => {
  it('dibuja un retrato del pool y una imagen subida', () => {
    const { container, rerender } = render(
      <Token token={{ kind: 'pool', key: 'dragon', color: 'rojo' }} size={64} label="Dragón" />,
    );
    const svg = within(container).getByRole('img', { name: 'Dragón' });
    expect(svg).toHaveAttribute('width', '64');
    expect(container.querySelector('image')).toBeNull();
    rerender(<Token token={{ kind: 'upload', url: 'https://x/y.webp' }} size={64} />);
    expect(container.querySelector('image')).toHaveAttribute('href', 'https://x/y.webp');
  });

  it('sin token usa el héroe por defecto y un key desconocido no rompe', () => {
    const { container, rerender } = render(<Token />);
    expect(container.querySelector('svg')).not.toBeNull();
    rerender(<Token token={{ kind: 'pool', key: 'zzz', color: 'zzz' }} />);
    expect(container.querySelector('svg')).not.toBeNull();
  });
});
