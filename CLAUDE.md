# MasterMax

App para mesas **presenciales** de rol compatibles con la 5E. Reemplaza la hoja de personaje de papel. Cada jugador usa su celular o laptop, el Master usa su pantalla, y el combate (vida, estados, iniciativa, turnos, tiradas) se sincroniza en vivo.

Proyecto personal y gratuito. Interfaz en español.

## Documentos (leer en este orden antes de tocar código)
1. `docs/ESPECIFICACION.md`: producto, reglas, permisos, información oculta, arquitectura, modelo de datos y fases. **Es la fuente de verdad.**
2. `docs/DISENO.md`: sistema visual "RPG HUD" v4 y tokens (§15). Colores, tipografías, marcos y medidas salen de aquí.
3. `docs/prototipo/index.html`: prototipo navegable (un solo archivo, sin backend). Es la referencia de interacción y de estilo. Ábrelo en el navegador. **No es código de producción**: no lo copies tal cual; reimplementa su comportamiento con la arquitectura de §10.
4. `docs/PLAN-FASE-1.md`: las tareas de la fase 1, en orden, con criterios de aceptación.

## Reparto de roles
- **Diseño y reglas (Opus):** mantiene los documentos de `docs/`, divide las fases en tareas y revisa cada entrega.
- **Implementación (Sonnet):** implementa tarea por tarea.
  - No cambies reglas, permisos ni diseño por tu cuenta. Si encuentras un hueco o una contradicción en los documentos, para y repórtalo con la sección exacta y tu propuesta.
  - Una tarea por rama (`fase1/T03-auth`, etc.). Si la carpeta aún no es un repositorio git, inicialízalo.
  - Al entregar: qué hiciste, cómo probarlo, los tests añadidos y **lo que no pudiste verificar**.

## Stack (ver §10 de la especificación)
- React 19 + TypeScript + Vite como PWA; React Router; Zustand para estado local; CSS Modules con los tokens de `DISENO.md`.
- **Convex** (carpeta `convex/`): esquema tipado, queries reactivas, mutations transaccionales, Convex Auth y almacenamiento de archivos. Desarrollo con `npx convex dev`; no hace falta Docker.
- **El servidor manda:** toda acción de juego es una mutation que comprueba permisos (`convex/lib/access.ts`), aplica las reglas puras de `convex/rules/`, escribe un `event` con su inverso (para Deshacer) e incrementa `encounter.version`, todo en una transacción.

## Reglas que no se negocian
- Información oculta (§7) se filtra **en el servidor**: las queries del jugador construyen la respuesta campo a campo y nunca devuelven documentos crudos. Un jugador nunca recibe monstruos ocultos, PV exactos de monstruos ni la CA oculta, ni siquiera inspeccionando la red.
- Límites (§15): 6 jugadores por campaña, 25 combatientes por encuentro, 200 monstruos en el bestiario, tokens de 5 MB. Se validan en el servidor.
- Marca: nunca uses "D&D", "Dungeons & Dragons" ni el nombre de Wizards fuera de la atribución del SRD (§9.1). Solo "compatible con la quinta edición" o "compatible con la 5E".
- Contenido de reglas: solo el SRD 5.2.1 en español (CC-BY-4.0) con su atribución literal, o contenido creado por el usuario.

## Hecho significa
- Cumple los criterios de aceptación de la tarea.
- Sin desbordamiento horizontal entre 360 y 1440 px; sin errores en consola.
- Tests en verde (reglas de §6 y permisos con `convex-test` incluidos).
- Permisos (§2) e información oculta (§7) comprobados contra las funciones de Convex, no solo en la interfaz.
