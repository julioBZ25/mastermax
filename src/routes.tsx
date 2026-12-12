import type { RouteObject } from 'react-router-dom';
import { PublicOnly, RequireAuth } from './auth/guards';
import { Acceso } from './pages/Acceso';
import { Ajustes } from './pages/Ajustes';
import { EnlaceAcceso } from './pages/EnlaceAcceso';
import { Inicio } from './pages/Inicio';
import { NoEncontrada } from './pages/NoEncontrada';
import { Unirse } from './pages/Unirse';
import { Campana } from './pages/campanas/Campana';
import { NuevaCampana } from './pages/campanas/NuevaCampana';
import { UnirseCampana } from './pages/campanas/UnirseCampana';
import { Catalogo } from './pages/catalog/Catalogo';
import { ConditionDetail } from './pages/catalog/ConditionDetail';
import { MonsterDetail } from './pages/catalog/MonsterDetail';
import { SpellDetail } from './pages/catalog/SpellDetail';
import { SpellFormPage } from './pages/catalog/SpellForm';

export const routes: RouteObject[] = [
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <Inicio /> },
      { path: '/ajustes', element: <Ajustes /> },
      { path: '/unirse', element: <Unirse /> },
      { path: '/unirse/campana/:codigo', element: <UnirseCampana /> },
      { path: '/campanas/nueva', element: <NuevaCampana /> },
      { path: '/campanas/:id', element: <Campana /> },
      // El lobby arrastra el generador de QR (se carga aparte): también bajo demanda.
      {
        path: '/sesion/:id',
        lazy: async () => ({ Component: (await import('./pages/sesion/Lobby')).Lobby }),
      },
      { path: '/catalogo', element: <Catalogo /> },
      { path: '/catalogo/conjuros/nuevo', element: <SpellFormPage /> },
      { path: '/catalogo/conjuros/propio/:id/editar', element: <SpellFormPage /> },
      { path: '/catalogo/conjuros/:source/:id', element: <SpellDetail /> },
      { path: '/catalogo/monstruos/:id', element: <MonsterDetail /> },
      { path: '/catalogo/estados/:id', element: <ConditionDetail /> },
      // El editor y la hoja se cargan bajo demanda para no engordar el paquete inicial.
      {
        path: '/personajes/nuevo',
        lazy: async () => ({ Component: (await import('./pages/personajes/Editor')).Editor }),
      },
      {
        path: '/personajes/:id/editar',
        lazy: async () => ({ Component: (await import('./pages/personajes/Editor')).Editor }),
      },
      // Bestiario y encuentros (T07): también bajo demanda, salvo la ficha, que reutiliza el catálogo.
      {
        path: '/bestiario',
        lazy: async () => ({ Component: (await import('./pages/bestiario/Bestiario')).Bestiario }),
      },
      {
        path: '/bestiario/nuevo',
        lazy: async () => ({
          Component: (await import('./pages/bestiario/MonsterEditor')).MonsterEditor,
        }),
      },
      { path: '/bestiario/:id', element: <MonsterDetail /> },
      {
        path: '/bestiario/:id/editar',
        lazy: async () => ({
          Component: (await import('./pages/bestiario/MonsterEditor')).MonsterEditor,
        }),
      },
      {
        path: '/campanas/:id/encuentros/:encId',
        lazy: async () => ({ Component: (await import('./pages/encuentros/Encuentro')).Encuentro }),
      },
      // La pantalla de combate del Master (T10) se carga aparte: no engorda el paquete inicial.
      {
        path: '/campanas/:campaignId/encuentros/:encounterId/combate',
        lazy: async () => ({
          Component: (await import('./combat/MasterCombat')).MasterCombat,
        }),
      },
      {
        path: '/personajes/:id',
        lazy: async () => ({ Component: (await import('./pages/personajes/Ficha')).Ficha }),
      },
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
