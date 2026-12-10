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

## Acceso (Convex Auth)

Enlace mágico por correo y Google (ESPECIFICACION §10.2). Las variables se fijan en el despliegue con `npx convex env set`, nunca en el repo:

| Variable                               | Para qué                                                                                                                                                                                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SITE_URL`                             | Origen del front (los enlaces del correo apuntan a `SITE_URL/acceso/enlace`). Local: `http://localhost:5173`. Obligatoria.                                                                                                                                               |
| `AUTH_RESEND_KEY`, `AUTH_RESEND_FROM`  | Envío real con Resend (producción). `AUTH_RESEND_FROM` por defecto `MasterMax <onboarding@resend.dev>`; en producción usa una dirección de un dominio verificado.                                                                                                        |
| `MASTERMAX_DEV_EMAIL_LOG=1`            | SOLO en el despliegue local: sin `AUTH_RESEND_KEY`, el enlace se escribe en los logs de Convex (`[MasterMax][dev] Enlace de acceso para <correo>: <url>`). Sin esta variable, enviar el correo falla con un error claro: no puede activarse en producción por accidente. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Google. **Siempre deben existir** (el componente de Google las exige al desplegar): sin Google, ponlas vacías (`npx convex env set AUTH_GOOGLE_ID ""`) y el botón no aparece.                                                                                            |

Convex Auth 2.x no necesita claves JWT: firma con la clave del propio despliegue.

### Probar el acceso en local

```bash
npx convex env set SITE_URL http://localhost:5173
npx convex env set MASTERMAX_DEV_EMAIL_LOG 1
npx convex env set AUTH_GOOGLE_ID ""
npx convex env set AUTH_GOOGLE_SECRET ""
CONVEX_AGENT_MODE=anonymous npx convex dev      # terminal 1 (también muestra los logs)
npm run dev                                      # terminal 2
```

1. Abre `http://localhost:5173/acceso`, escribe un correo y pulsa "Enviarme un enlace".
2. Copia el enlace de los logs de Convex (terminal 1 o `npx convex logs`) y ábrelo **en el mismo navegador**.
3. Debes llegar a Inicio con "Hola, <parte local del correo>". En Ajustes puedes renombrarte, cerrar sesión o borrar la cuenta (escribe BORRAR).

Prueba automática del camino real contra el despliegue local (con `npx convex dev` en marcha): `node scripts/smoke-auth.mjs`. Pide el enlace por el cliente HTTP, lo lee de los logs, entra, comprueba que `requireUser` resuelve al usuario por la sesión verdadera, cierra sesión y borra la cuenta. Los tests `convex/auth.session.test.ts` hacen lo mismo con `convex-test` y los ayudantes públicos de `@convex-dev/auth/test`.

## Contenido SRD 5.2.1 (conjuros, monstruos, estados)

Los datos viven en `data/srd/*.json` (versión comprobada en el repositorio, sin PDFs). Los PDFs fuente (`srd-fuente/`, ES y EN) **no se suben** (están en `.gitignore`).

| Comando               | Qué hace                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run srd:extract` | Regenera `data/srd/` desde los dos PDFs (necesita `srd-fuente/`). Falla si algo no empareja.                                                            |
| `npm run srd:check`   | Valida los JSON contra los recuentos esperados (derivados del PDF). Con los dos PDFs como argumentos también comprueba que la reextracción es idéntica. |
| `npm run srd:import`  | Sube los JSON a Convex con mutations internas idempotentes (por lotes).                                                                                 |

### Probar la importación y el catálogo

```bash
CONVEX_AGENT_MODE=anonymous npx convex dev --once     # sube el esquema al despliegue local
CONVEX_AGENT_MODE=anonymous npm run srd:import        # 1.ª vez: inserta 15 estados, 339 conjuros, 330 monstruos
CONVEX_AGENT_MODE=anonymous npm run srd:import        # 2.ª vez: todo "unchanged" (idempotente)
CONVEX_AGENT_MODE=anonymous npx convex run srd:counts # recuentos por tabla
```

Contra producción: `npm run srd:import -- --prod`. Después entra (ver "Probar el acceso en local") y abre `/catalogo`, o el enlace "Catálogo de reglas" de Inicio: busca "bola de fuego" o "fireball", filtra por nivel/escuela/clase, abre un monstruo (p. ej. "goblin") y crea un conjuro propio con "Nuevo conjuro" (dados como `2d6` o `1d10+3`).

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
