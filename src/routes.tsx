import type { RouteObject } from 'react-router-dom';
import { Inicio } from './pages/Inicio';
import { Acceso } from './pages/Acceso';
import { NoEncontrada } from './pages/NoEncontrada';

export const routes: RouteObject[] = [
  { path: '/', element: <Inicio /> },
  { path: '/acceso', element: <Acceso /> },
  { path: '*', element: <NoEncontrada /> },
];
