# MasterMax · Plan de la fase 1 ("jugar un combate completo")

Tareas en orden. Cada una se entrega en su propia rama y se revisa antes de empezar la siguiente. Las referencias `§` apuntan a `ESPECIFICACION.md`; `D§` a `DISENO.md`.

## T01 · Esqueleto del proyecto
- Vite + React 19 + TypeScript (estricto), React Router, Zustand, Vitest, ESLint/Prettier.
- Manifest PWA y service worker básico. Fuentes y tokens de color de D§ como variables CSS globales.
- Backend inicializado. (Se hizo con Supabase; T02 lo sustituye por Convex.)
- **Acepta:** `npm run dev`, `npm test` y `npm run build` funcionan; bundle inicial < 250 KB gzip; la página vacía usa el fondo y las fuentes del diseño.

## T02 · Convex: esquema, acceso a datos y permisos
- Quitar Supabase: carpeta `supabase/`, `@supabase/supabase-js`, `src/lib/supabase.ts`, `src/lib/database.types.ts`, variables `VITE_SUPABASE_*` y menciones en README.
- Instalar Convex e inicializar con `npx convex dev` en un **despliegue local** (no necesita cuenta). Si la CLI exige iniciar sesión, parar y avisar: el dueño creará la cuenta. `ConvexProvider` (o `ConvexAuthProvider`) en `main.tsx`.
- `convex/schema.ts` con todas las tablas e índices de §11. Límites de §15 validados en las mutations.
- Ayudantes de permisos en `convex/lib/access.ts` (`requireUser`, `requireMaster(campaignId)`, `requireMember(campaignId)`, `requireCharacterOwner`), usados por toda función.
- Queries de combate por rol según §10.3 y §7: `combat.masterView` y `combat.playerView` (sin monstruos ocultos, sin PV exactos ni CA oculta, con `showMonsterAc` de la campaña y `acRevealed` por monstruo), y `combat.playerLog` (solo texto público, sin eventos de ocultos).
- Tests con `convex-test` + Vitest (entorno `edge-runtime` para `convex/`).
- **Acepta:** tests prueban que un jugador no recibe monstruos ocultos, PV exactos ni la CA oculta, que no puede leer campañas ajenas ni escribir en personajes ajenos, y que los límites de §15 se rechazan en el servidor.

## T03 · Acceso y perfil
- Convex Auth con enlace mágico y Google (§10.2); Apple queda para la fase 3. Pantallas Acceso, Inicio y Ajustes (§13 1, 2, 10), con la atribución del SRD en "Acerca de" y borrar la cuenta (§12).
- Los tests de T02 sustituyen `getAuthUserId` con un mock (`convex/test.mock.ts`). En T03, añadir al menos un test o prueba manual documentada del camino real: iniciar sesión, que `requireUser` resuelva el usuario por la sesión verdadera y cerrar sesión.
- **Acepta:** registro, entrada, salida y borrado de cuenta funcionan; borrar elimina todo su contenido; el camino real de sesión está probado.

## T04 · Contenido SRD
- Importador (script local que llama a una mutation interna, o una action) del SRD 5.2.1 en español: estados, conjuros y monstruos, a `spellsSrd` y `monsters` con `source: "srd"` (§9).
- Conjuros propios (`spellsCustom`) con el formulario de §9.
- **Acepta:** el catálogo se puede buscar; un conjuro propio con dados y tipo de daño se crea y aparece junto a los del SRD.

## T05 · Personajes y tokens
- Editor por pasos (§4.2), ataques y conjuros del personaje.
- Tokens (§8, D§15): galería de 12 héroes para jugadores, 20 retratos para el Master, colores, y subida con recorte circular a 512×512 (§8), sin EXIF, en el almacenamiento de archivos de Convex (§12).
- **Acepta:** un jugador crea un personaje completo con token subido y otro con token de galería; el jugador no ve retratos de monstruos.

## T06 · Campañas, sesiones y lobby
- Crear campaña, invitar, vincular personajes (§13 4). Abrir sesión con código y QR; el jugador entra y elige personaje; lobby con conectados (§13 5).
- **Acepta:** con dos navegadores, el jugador se une por código y aparece conectado en menos de 500 ms; el límite de 6 jugadores se respeta.

## T07 · Bestiario y encuentros
- Bestiario del Master (propio + importados del SRD), límite de 200. Preparar encuentros con monstruos ocultos o visibles, límite de 25 combatientes.
- **Acepta:** el Master prepara el encuentro de la prueba de aceptación (4 goblins + ogro oculto).

## T08 · Motor de combate en el servidor
- Reglas puras en `convex/rules/` (sin base de datos): daño con resistencias, vulnerabilidades e inmunidades, PV temporales, curación, crítico, iniciativa y desempates, duraciones de estados, concentración (CD máx(10, daño/2) con tope 30), 0 PV, salvaciones contra muerte, daño masivo, espacios de conjuro. Reglas §6.1 a §6.7 y §6.9.
- Mutations de §10.3 que las usan: iniciativa, `nextTurn` (con el combatiente esperado), `applyDamage`, `heal`, `setTempHp`, `addCondition`, `removeCondition`, `castSpell`, `roll` (§10.4), `undo`. Cada una escribe su `event` con texto público, privado e inverso, en la misma transacción.
- **Acepta:** tests unitarios de cada regla de §6 en `convex/rules/` y tests con `convex-test` de cada mutation, incluido deshacer cada tipo de evento, el doble toque de `nextTurn`, y que un evento escrito mientras su combatiente estaba oculto no aparece en `playerLog` ni antes ni después de revelarlo (§7).

## T09 · Tiempo real, presencia y reconexión
- Las vistas usan `useQuery` de Convex; actualizaciones optimistas solo en acciones propias.
- Presencia: ya hecha en T06 (latido cada 20 s, ventana de 45 s). Aquí falta el aviso de "Sin conexión, reintentando" y la recuperación al reconectar.
- Si el servidor no responde al abrir la app, no quedarse en "Cargando…": a los 5 s mostrar "Sin conexión, reintentando" con un botón Reintentar (hoy el cliente de acceso puede esperar ~20 s por su reintento).
- **Acepta:** pasar turno se ve en otro dispositivo en < 500 ms; cortar la red y volver muestra el estado correcto sin recargar; la presencia del lobby refleja a quien cierra la app en menos de 1 minuto.

## T10 · Vista del Master
- Pantalla de combate según el prototipo y D§ (§13 6): franja de iniciativa, inspección, tiradas, daño y curación, estados, ocultar o revelar (incluida la CA por monstruo), ventaja/desventaja, reordenar arrastrando, registro con Deshacer, "Terminar combate".
- **Acepta:** paridad visual con el prototipo en 1440 y 1024 px; sin desbordamiento.

## T11 · Vista del jugador (celular)
- Según el prototipo y D§ (§5, §13 7): orbe de PV, "Terminar turno", tiradas digitales o físicas, conjuros, pestaña Hoja, panel de salvaciones contra muerte, estado de los monstruos (Ileso/Herido/Ensangrentado) sin PV exactos.
- **Acepta:** paridad con el prototipo en 360, 390 y 430 px; sin desbordamiento.

## T12 · Prueba de aceptación de la fase 1
- Ejecutar el escenario completo de §14 (Master + 4 jugadores, 3 rondas, ogro oculto revelado en la ronda 2) y documentar el resultado de cada condición.
- **Acepta:** todas las condiciones de §14 se cumplen, incluida la inspección de red sin fugas.
