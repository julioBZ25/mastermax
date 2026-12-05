# MasterMax

App para mesas presenciales de rol compatibles con la quinta edición. Reemplaza la hoja de personaje de papel: cada jugador usa su celular o laptop, el Master su pantalla, y el combate se sincroniza en vivo. Proyecto personal y gratuito; interfaz en español.

La documentación de producto y diseño está en `docs/` (empieza por `CLAUDE.md`).

## Requisitos

- Node 24 y npm 11 (o compatibles)
- Desde la tarea T02: la CLI de Supabase y Docker, necesarios para `supabase start` (Supabase local). No hacen falta para el esqueleto actual.

## Puesta en marcha

```bash
npm install
cp .env.example .env.local   # valores locales de Supabase (opcional por ahora)
npm run dev
```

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
