import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { routes } from './routes';

function renderAt(path: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

describe('rutas', () => {
  it('Inicio muestra el título MasterMax y la compatibilidad', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1, name: 'MasterMax' })).toBeInTheDocument();
    expect(screen.getByText('Compatible con la quinta edición')).toBeInTheDocument();
  });

  it('/acceso muestra la pantalla de acceso', () => {
    renderAt('/acceso');
    expect(screen.getByRole('heading', { name: 'Acceso' })).toBeInTheDocument();
  });

  it('una ruta desconocida muestra la página 404', () => {
    renderAt('/no-existe');
    expect(screen.getByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/');
  });
});
