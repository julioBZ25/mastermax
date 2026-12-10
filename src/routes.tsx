import type { RouteObject } from 'react-router-dom';
import { PublicOnly, RequireAuth } from './auth/guards';
import { Acceso } from './pages/Acceso';
import { Ajustes } from './pages/Ajustes';
import { EnlaceAcceso } from './pages/EnlaceAcceso';
import { Inicio } from './pages/Inicio';
import { NoEncontrada } from './pages/NoEncontrada';
import { Unirse } from './pages/Unirse';

export const routes: RouteObject[] = [
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <Inicio /> },
      { path: '/ajustes', element: <Ajustes /> },
      { path: '/unirse', element: <Unirse /> },
    ],
  },
  {
    element: <PublicOnly />,
    children: [{ path: '/acceso', element: <Acceso /> }],
  },
  // El enlace del correo: no es "solo público", porque al terminar ya hay sesión.
  { path: '/acceso/enlace', element: <EnlaceAcceso /> },
  { path: '*', element: <NoEncontrada /> },
];
