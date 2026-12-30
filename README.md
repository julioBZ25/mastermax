# MasterMax

App web para mesas **presenciales** de rol compatibles con la quinta edición: hoja de personaje, iniciativa y combate sincronizados en vivo entre los celulares de los jugadores y la pantalla del Master. Proyecto personal y gratuito, con la interfaz en español.

![Pantalla de combate del Master: barra de turnos, detalle del combatiente, bestiario y registro](docs/capturas/combate-master.png)

## Qué se quiere

**El problema.** En una mesa presencial cada quien lleva una hoja de papel llena de tachones, y el Master anota a mano los PV de los monstruos, la iniciativa y quién está derribado o concentrado. Se pierde el hilo y el juego se frena.

**El objetivo.** Que en todo momento cualquiera sepa de quién es el turno, quién sigue, cuánta vida tiene y qué estados le afectan; que atacar, aplicar daño y pasar turno cuesten uno o dos toques; y que los personajes y la preparación del Master se conserven de una sesión a otra.

**Principios.**

- **El servidor manda** y guarda la información oculta: a un jugador nunca le llegan los monstruos ocultos, los PV exactos de los monstruos ni la CA oculta, ni inspeccionando la red.
- **Dado de la app o dado físico**, a elección de quien tira.
- **Deshacer siempre:** cada cambio queda registrado con su inverso.
- **Celular para los jugadores, pantalla para el Master.**
- **Contenido del SRD 5.2.1 en español**, más el contenido propio de cada usuario.

**Fuera de alcance en la v1:** mapas y tablero virtual, automatizar todas las reglas (el criterio narrativo es del Master), contenido que no esté en el SRD y chat, voz o video.

La especificación completa está en [`docs/ESPECIFICACION.md`](docs/ESPECIFICACION.md).

## Qué hace hoy (fase 1)

- **Cuentas y personajes:** acceso con Google (sin contraseñas); editor de personaje por pasos que se guarda a medias; hoja completa; token de la galería o imagen subida.
- **Campañas e invitación:** el Master crea la campaña e invita con enlace o código; cada jugador vincula sus personajes.
- **Sesiones y lobby:** código de 6 caracteres y QR; se ve quién está conectado y con qué personaje.
- **Bestiario y catálogo:** monstruos propios o importados del SRD; consulta de conjuros, monstruos y estados; conjuros propios.
- **Encuentros:** se preparan antes de jugar, con cantidades, instancias con letra y monstruos ocultos o con la CA revelada.
- **Combate:**
  - iniciativa (cada jugador tira desde su celular), reordenación y turnos, con aviso de «Tu turno»;
  - daño y curación con resistencias, inmunidades y vulnerabilidades, y PV temporales;
  - estados con duración, concentración que se comprueba al recibir daño y salvaciones contra muerte;
  - espacios de conjuro;
  - registro de combate y **Deshacer**.
- **Información oculta:** se filtra en el servidor; los jugadores solo ven el estado cualitativo de los monstruos («Ileso», «Ensangrentado»…).
- **Tiempo real y reconexión:** todo se actualiza al momento; si alguien pierde la conexión o cierra la app, al volver ve el estado correcto.

La [prueba de aceptación de la fase 1](docs/ACEPTACION-FASE-1.md) (`npm run acceptance`) juega un combate de 3 rondas con un Master y 4 jugadores (5 clientes independientes en una máquina) y cumple **8 de 8 condiciones**.

## Capturas

Datos de demostración generados con `npm run screenshots`.

### Master

<table>
  <tr>
    <td align="center" valign="top"><img src="docs/capturas/dados.png" width="420" alt="Diálogo de dados con el ataque y el daño tirados"><br><sub>Tiradas: con el dado de la app o con el dado físico, y «Aplicar daño» al objetivo.</sub></td>
    <td align="center" valign="top"><img src="docs/capturas/encuentro.png" width="420" alt="Encuentro preparado con un ogro oculto"><br><sub>Encuentro preparado: monstruos con letra, PV, CA y el ogro oculto.</sub></td>
  </tr>
</table>

### Jugador en el celular

<table>
  <tr>
    <td align="center" valign="top"><img src="docs/capturas/jugador-turno.png" width="250" alt="Celular del jugador en su turno"><br><sub>«Tu turno»: orbe de PV, estados y concentración.</sub></td>
    <td align="center" valign="top"><img src="docs/capturas/jugador-hechizos.png" width="250" alt="Hoja de un conjuro abierta"><br><sub>Hechizos: detalle del conjuro en una hoja inferior.</sub></td>
    <td align="center" valign="top"><img src="docs/capturas/jugador-mesa.png" width="250" alt="Pestaña Mesa con la iniciativa"><br><sub>Mesa: los monstruos solo muestran su estado; el ogro oculto no existe aquí.</sub></td>
  </tr>
  <tr>
    <td align="center" valign="top"><img src="docs/capturas/jugador-muerte.png" width="250" alt="Salvaciones contra muerte"><br><sub>A 0 PV: salvaciones contra muerte.</sub></td>
    <td align="center" valign="top"><img src="docs/capturas/lobby.png" width="250" alt="Lobby de la sesión con código y QR"><br><sub>Lobby: código, QR y quién está conectado.</sub></td>
    <td align="center" valign="top"><img src="docs/capturas/inicio.png" width="250" alt="Inicio con personajes y campañas"><br><sub>Inicio: mis personajes y campañas.</sub></td>
  </tr>
</table>

El lobby está capturado desde la cuenta del Master, que es quien ve el código y el QR.

### Preparación

<table>
  <tr>
    <td align="center" valign="top"><img src="docs/capturas/campana.png" width="420" alt="Página de la campaña del Master"><br><sub>Campaña: sesión, invitación y jugadores.</sub></td>
    <td align="center" valign="top"><img src="docs/capturas/catalogo.png" width="420" alt="Ficha de un monstruo del catálogo SRD"><br><sub>Catálogo SRD 5.2.1 en español.</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td align="center" valign="top"><img src="docs/capturas/editor-personaje.png" width="250" alt="Paso de conjuros del editor de personaje"><br><sub>Editor de personaje por pasos.</sub></td>
  </tr>
</table>

## Qué viene

- **Fase 2, «toda la sesión»:** inventario y botín, descansos y recursos, Cansancio, asistente de creación de personaje con especies y clases del SRD, pantalla compartida, contenido propio compartido con la campaña y revelar campos sueltos de un monstruo.
- **Fase 3, «app nativa»:** iOS y Android con Capacitor, notificaciones push de «Tu turno» y modo sin conexión de solo lectura.

## Parte técnica

React 19, TypeScript y Vite (PWA) sobre Convex. La documentación de producto y diseño está en `docs/` (empieza por `CLAUDE.md`).

### Requisitos

- Node 24 y npm 11 (o compatibles)
- Backend: Convex (carpeta `convex/`). Se usa un despliegue **local** que no necesita cuenta ni Docker.

### Puesta en marcha

```bash
npm install
npx convex dev               # en otra terminal: crea/arranca el despliegue local y escribe .env.local
npm run dev
```

### Backend (Convex)

- `convex/schema.ts`: tablas e índices (ESPECIFICACION §11). `convex/lib/access.ts`: permisos; toda función pública los usa.
- Despliegue local sin cuenta: `CONVEX_AGENT_MODE=anonymous npx convex dev --once` (o `npx convex dev` y elegir despliegue local). Escribe `CONVEX_DEPLOYMENT` y `VITE_CONVEX_URL` en `.env.local` (no se sube a git). Sin `VITE_CONVEX_URL` la app arranca igualmente, sin backend.
- `convex/_generated/` se sube a git (lo recomienda Convex); se regenera con `npx convex dev` o `npx convex codegen`.
- Tests de funciones: `npm test` (convex-test en entorno `edge-runtime`; ver `convex/test.setup.ts` y `convex/test.mock.ts`).

### Acceso (Convex Auth)

En la app publicada se entra **solo con Google** (ESPECIFICACION §10.2); no se envían correos. El enlace mágico existe únicamente en el despliegue local, para desarrollo, scripts y tests. Las variables se fijan en el despliegue con `npx convex env set`, nunca en el repo:

| Variable                               | Para qué                                                                                                                                                                                                                            |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SITE_URL`                             | Origen exacto del front (Google devuelve a él; en local, los enlaces apuntan a `SITE_URL/acceso/enlace`). Local: `http://localhost:5173`. Obligatoria.                                                                              |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Google. **Obligatorias en producción**: sin ellas no hay forma de entrar. **Siempre deben existir** (el componente de Google las exige al desplegar): en local sin Google, ponlas vacías y el botón no aparece.                     |
| `MASTERMAX_DEV_EMAIL_LOG=1`            | SOLO en el despliegue local: activa el enlace mágico, que se escribe en los logs de Convex (`[MasterMax][dev] Enlace de acceso para <correo>: <url>`). Sin esta variable no se ofrece y pedirlo falla. No la definas en producción. |

En el front, `VITE_CONVEX_URL` es la URL del despliegue de Convex (en local la escribe `npx convex dev`; en Vercel se define en el proyecto y, si falta, la compilación falla).

Convex Auth 2.x no necesita claves JWT: firma con la clave del propio despliegue.

#### Probar el acceso en local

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

### Publicar

El front se compila en Vercel (`vercel.json`) y el backend se publica aparte con la CLI de Convex. Antes del primer despliegue hacen falta, en producción, `SITE_URL`, `AUTH_GOOGLE_ID` y `AUTH_GOOGLE_SECRET` (`npx convex env set --deployment <equipo>:<proyecto>:production <nombre> <valor>`; las claves de Google, mejor desde el panel de Convex), y en Google Cloud la URI de redirección `https://<despliegue>.convex.site/oauth/google/callback`. `.env.local` apunta al despliegue local, así que producción se indica siempre de forma explícita. El orden es:

1. **Backend:** `npx convex deploy --env-file <archivo>`, con un archivo fuera del repo que contenga `CONVEX_DEPLOYMENT=prod:<despliegue>`.
2. **SRD:** `npm run srd:import -- --deployment <equipo>:<proyecto>:production` (la primera vez y cuando cambie `data/srd/`).
3. **Front:** Vercel compila y publica cada push a `main`, con `VITE_CONVEX_URL=https://<despliegue>.convex.cloud`. Si un cambio toca `convex/`, publica antes el backend.

Mientras la app de Google esté en modo «Prueba», solo entran las cuentas añadidas en Google Auth Platform > Público > Usuarios de prueba (máximo 100).

`SITE_URL` debe coincidir con el origen desde el que se abre la app: desde otro dominio (por ejemplo, una vista previa de Vercel), Google no deja entrar.

### Contenido SRD 5.2.1 (conjuros, monstruos, estados)

Los datos viven en `data/srd/*.json` (versión comprobada en el repositorio, sin PDFs). Los PDFs fuente (`srd-fuente/`, ES y EN) **no se suben** (están en `.gitignore`).

| Comando               | Qué hace                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run srd:extract` | Regenera `data/srd/` desde los dos PDFs (necesita `srd-fuente/`). Falla si algo no empareja.                                                            |
| `npm run srd:check`   | Valida los JSON contra los recuentos esperados (derivados del PDF). Con los dos PDFs como argumentos también comprueba que la reextracción es idéntica. |
| `npm run srd:import`  | Sube los JSON a Convex con mutations internas idempotentes (por lotes).                                                                                 |

#### Probar la importación y el catálogo

```bash
CONVEX_AGENT_MODE=anonymous npx convex dev --once     # sube el esquema al despliegue local
CONVEX_AGENT_MODE=anonymous npm run srd:import        # 1.ª vez: inserta 15 estados, 339 conjuros, 330 monstruos
CONVEX_AGENT_MODE=anonymous npm run srd:import        # 2.ª vez: todo "unchanged" (idempotente)
CONVEX_AGENT_MODE=anonymous npx convex run srd:counts # recuentos por tabla
```

Contra producción: `npm run srd:import -- --prod`. Después entra (ver "Probar el acceso en local") y abre `/catalogo`, o el enlace "Catálogo de reglas" de Inicio: busca "bola de fuego" o "fireball", filtra por nivel/escuela/clase, abre un monstruo (p. ej. "goblin") y crea un conjuro propio con "Nuevo conjuro" (dados como `2d6` o `1d10+3`).

### Comandos

| Comando               | Qué hace                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`         | Servidor de desarrollo                                                                                             |
| `npm run build`       | Comprueba tipos y genera `dist/` (PWA incluida)                                                                    |
| `npm run preview`     | Sirve la compilación                                                                                               |
| `npm test`            | Tests (Vitest)                                                                                                     |
| `npm run lint`        | ESLint                                                                                                             |
| `npm run typecheck`   | TypeScript estricto                                                                                                |
| `npm run format`      | Prettier                                                                                                           |
| `npm run icons`       | Regenera los iconos PWA de `public/icons`                                                                          |
| `npm run latency`     | Mide la latencia del paso de turno contra el despliegue local                                                      |
| `npm run acceptance`  | Juega el escenario de aceptación de la fase 1 y reescribe [`docs/ACEPTACION-FASE-1.md`](docs/ACEPTACION-FASE-1.md) |
| `npm run screenshots` | Regenera las capturas de `docs/capturas/`                                                                          |

### Regenerar las capturas

Con el despliegue local en marcha, el SRD importado y `SITE_URL=http://localhost:5173`:

```bash
CONVEX_AGENT_MODE=anonymous npx convex dev      # terminal 1
npx vite --port 5173                            # terminal 2
CONVEX_AGENT_MODE=anonymous npm run screenshots # terminal 3
```

`scripts/screenshots.mjs` usa el Google Chrome instalado (otra ruta con `CHROME_PATH`) sin ventana y por CDP, sin paquetes extra. Crea cinco cuentas de demostración que entran con el enlace mágico de desarrollo, monta la partida con las mutations públicas y las borra al terminar. Solo funciona en local. El acceso admite unos 20 enlaces por hora y por IP (cada ejecución pide cinco): si se agota, el script espera y reintenta.

## Contenido y licencia

Esta obra incluye material procedente del documento de referencia del sistema 5.2.1 ("SRD 5.2.1") de Wizards of the Coast LLC, disponible en https://www.dndbeyond.com/srd. La licencia sobre el SRD 5.2.1 se concede de acuerdo con la licencia internacional de atribución/reconocimiento 4.0 de Creative Commons, disponible en https://creativecommons.org/licenses/by/4.0/legalcode.
