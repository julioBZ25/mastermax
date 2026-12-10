# MasterMax

App para mesas presenciales de rol compatibles con la quinta edición. Reemplaza la hoja de personaje de papel: cada jugador usa su celular o laptop, el Master su pantalla, y el combate se sincroniza en vivo. Proyecto personal y gratuito; interfaz en español.

La documentación de producto y diseño está en `docs/` (empieza por `CLAUDE.md`).

## Requisitos

- Node 24 y npm 11 (o compatibles)
- Backend: Convex (carpeta `convex/`). Se usa un despliegue **local** que no necesita cuenta ni Docker.

## Puesta en marcha

```bash
npm install
npx convex dev               # en otra terminal: crea/arranca el despliegue local y escribe .env.local
npm run dev
```

## Backend (Convex)

- `convex/schema.ts`: tablas e índices (ESPECIFICACION §11). `convex/lib/access.ts`: permisos; toda función pública los usa.
- Despliegue local sin cuenta: `CONVEX_AGENT_MODE=anonymous npx convex dev --once` (o `npx convex dev` y elegir despliegue local). Escribe `CONVEX_DEPLOYMENT` y `VITE_CONVEX_URL` en `.env.local` (no se sube a git). Sin `VITE_CONVEX_URL` la app arranca igualmente, sin backend.
- `convex/_generated/` se sube a git (lo recomienda Convex); se regenera con `npx convex dev` o `npx convex codegen`.
- Tests de funciones: `npm test` (convex-test en entorno `edge-runtime`; ver `convex/test.setup.ts` y `convex/test.mock.ts`).

## Comandos

| Comando             | Qué hace                                        |
| ------------------- | ----------------------------------------------- |
| `npm run dev`       | Servidor de desarrollo                          |
| `npm run build`     | Comprueba tipos y genera `dist/` (PWA incluida) |
| `npm run preview`   | Sirve la compilación                            |
| `npm test`          | Tests (Vitest)                                  |
| `npm run lint`      | ESLint                                          |
| `npm run typecheck` | TypeScript estricto                             |
| `npm run format`    | Prettier                                        |
| `npm run icons`     | Regenera los iconos PWA de `public/icons`       |
