# MasterMax · Plan de la fase 1 ("jugar un combate completo")

Tareas en orden. Cada una se entrega en su propia rama y se revisa antes de empezar la siguiente. Las referencias `§` apuntan a `ESPECIFICACION.md`; `D§` a `DISENO.md`.

## T01 · Esqueleto del proyecto
- Vite + React 19 + TypeScript (estricto), React Router, Zustand, Vitest, ESLint/Prettier.
- Manifest PWA y service worker básico. Fuentes y tokens de color de D§ como variables CSS globales.
- Supabase local inicializado (`supabase/`), cliente tipado generado desde el esquema.
- **Acepta:** `npm run dev`, `npm test` y `npm run build` funcionan; bundle inicial < 250 KB gzip; la página vacía usa el fondo y las fuentes del diseño.

## T02 · Esquema de base de datos y RLS
- Migraciones para todas las tablas de §11, con claves foráneas, índices y restricciones de límites (§15).
- RLS en todas las tablas según la matriz de §2. Vistas `player_combatants` y `player_events` según §7 (incluida la CA oculta por defecto y el ajuste de campaña "Mostrar CA de monstruos").
- **Acepta:** tests de RLS (pgTAP o tests con dos usuarios reales) prueban que un jugador no lee monstruos ocultos, PV exactos ni la CA oculta, y que no puede escribir en personajes ajenos.

## T03 · Acceso y perfil
- Enlace mágico, Google y Apple (§10.2). Pantallas Acceso, Inicio y Ajustes (§13 1, 2, 10), con la atribución del SRD en "Acerca de" y borrar la cuenta (§12).
- **Acepta:** registro, entrada, salida y borrado de cuenta funcionan; borrar elimina todo su contenido.

## T04 · Contenido SRD
- Importador (Edge Function o script) del SRD 5.2.1 en español: estados, conjuros y monstruos, a `spells_srd` y `monsters` con `source='srd'` (§9).
- Conjuros propios (`spells_custom`) con el formulario de §9.
- **Acepta:** el catálogo se puede buscar; un conjuro propio con dados y tipo de daño se crea y aparece junto a los del SRD.

## T05 · Personajes y tokens
- Editor por pasos (§4.2), ataques y conjuros del personaje.
- Tokens (§8, D§15): galería de 12 héroes para jugadores, 20 retratos para el Master, colores, y subida con recorte a 256 px, sin EXIF, en el bucket privado con URLs firmadas.
- **Acepta:** un jugador crea un personaje completo con token subido y otro con token de galería; el jugador no ve retratos de monstruos.

## T06 · Campañas, sesiones y lobby
- Crear campaña, invitar, vincular personajes (§13 4). Abrir sesión con código y QR; el jugador entra y elige personaje; lobby con conectados (§13 5).
- **Acepta:** con dos navegadores, el jugador se une por código y aparece conectado en menos de 500 ms; el límite de 6 jugadores se respeta.

## T07 · Bestiario y encuentros
- Bestiario del Master (propio + importados del SRD), límite de 200. Preparar encuentros con monstruos ocultos o visibles, límite de 25 combatientes.
- **Acepta:** el Master prepara el encuentro de la prueba de aceptación (4 goblins + ogro oculto).

## T08 · Motor de combate en el servidor
- Funciones RPC de §10.3: iniciativa, `next_turn` (con `version` esperada), `apply_damage`, `heal`, PV temporales, resistencias, `add_condition` con duraciones, concentración, salvaciones contra muerte, `cast_spell` con espacios, `roll_dice` (§10.4), `undo_event`. Reglas §6.1 a §6.7 y §6.9.
- Cada función escribe su `event` con texto público, privado e inverso.
- **Acepta:** tests unitarios de cada regla de §6 (crítico, empate de iniciativa, duraciones, concentración CD máx(10, daño/2) con tope 30, 0 PV e inconsciente, daño masivo, deshacer).

## T09 · Tiempo real y reconexión
- Canal por sesión, `get_encounter_state`, detección de versión saltada y re-sincronización (§10.3). Interfaz optimista solo en acciones propias.
- **Acepta:** pasar turno se ve en otro dispositivo en < 500 ms; cerrar y reabrir la app recupera el estado correcto.

## T10 · Vista del Master
- Pantalla de combate según el prototipo y D§ (§13 6): franja de iniciativa, inspección, tiradas, daño y curación, estados, ocultar o revelar (incluida la CA por monstruo), ventaja/desventaja, reordenar arrastrando, registro con Deshacer, "Terminar combate".
- **Acepta:** paridad visual con el prototipo en 1440 y 1024 px; sin desbordamiento.

## T11 · Vista del jugador (celular)
- Según el prototipo y D§ (§5, §13 7): orbe de PV, "Terminar turno", tiradas digitales o físicas, conjuros, pestaña Hoja, panel de salvaciones contra muerte, estado de los monstruos (Ileso/Herido/Ensangrentado) sin PV exactos.
- **Acepta:** paridad con el prototipo en 360, 390 y 430 px; sin desbordamiento.

## T12 · Prueba de aceptación de la fase 1
- Ejecutar el escenario completo de §14 (Master + 4 jugadores, 3 rondas, ogro oculto revelado en la ronda 2) y documentar el resultado de cada condición.
- **Acepta:** todas las condiciones de §14 se cumplen, incluida la inspección de red sin fugas.
