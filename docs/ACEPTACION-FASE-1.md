# Prueba de aceptación de la fase 1

Resultado global: **PASA**.

- **Fecha:** 13 de diciembre de 2026.
- **Versión:** `89116b2` en la rama `fase1/T12-aceptacion` (con cambios de T12 sin confirmar).
- **Entorno:** despliegue local de Convex (`http://127.0.0.1:3210`), 5 clientes `ConvexClient` en una sola máquina (Master + 4 jugadores), cada uno con su WebSocket y su sesión de acceso. Node v24.14.1.
- **Cómo se genera:** `npm run acceptance` (script `scripts/acceptance.mjs`). Cada ejecución crea sus cuentas de prueba, juega el escenario y las borra; este documento se reescribe entero.

## Condiciones de aceptación (ESPECIFICACION §14)

| # | Condición | Resultado | Evidencia |
|---|---|---|---|
| 1 | Todos ven el turno correcto en menos de 500 ms (p95) | **PASA** | nextTurn: p50 24 ms, p95 31 ms, máx 33 ms en 79 recepciones (2/2 comprobaciones) |
| 2 | Ningún jugador ve al Ogro antes de revelarlo, ni en la red | **PASA** | 0 coincidencias en 309 mensajes de red y 270 actualizaciones antes de revelarlo (9/9 comprobaciones) |
| 3 | Tiradas físicas y digitales (iniciativa, ataque, daño, salvación) | **PASA** | iniciativa 2+2, ataque 12+5, daño 7+5, salvación 1+3 (5/5 comprobaciones) |
| 4 | Un PJ cae a 0 PV, hace salvaciones contra muerte y lo curan | **PASA** | cae a 0 PV, salvaciones éxito y fallo, curado (4/4 comprobaciones) |
| 5 | Una concentración se rompe por daño | **PASA** | CD 10, falla con 2 físico (2/2 comprobaciones) |
| 6 | Deshacer revierte un daño mal aplicado | **PASA** | estado de los 9 combatientes idéntico tras Deshacer (3/3 comprobaciones) |
| 7 | Cerrar la app y volver muestra el estado correcto | **PASA** | primera vista en 21 ms, igual al servidor (6/6 comprobaciones) |
| 8 | Tests automáticos de reglas (§6), permisos e información oculta | **PASA** | 556/556 tests (3/3 comprobaciones) |

## Escenario jugado

- 5 clientes independientes (Master + 4 jugadores), cada uno con su WebSocket y su sesión.
- Master crea la campaña y los 4 jugadores se unen con el código de invitación.
- Cada jugador crea un personaje completo de nivel 3 (con ataques y conjuros) y lo vincula.
- El Master importa del SRD el Guerrero goblin y el Ogro a su bestiario.
- El Master prepara el encuentro: 4 goblins visibles y el Ogro oculto.
- Abre la sesión; los 4 jugadores entran con su personaje y laten (el lobby ve 4).
- Comienza el combate: entran 4 PJ y 5 monstruos.
- Iniciativa: Aldric y Mirelle con dado de la app; Sombra (con ventaja) y Zephyr con dado físico.
- Ronda 2: el Master revela al Ogro (evento k972339756j508eak1zn9rhjr98m15wv).
- Ronda 3: Aldric cierra la app (su cliente se desconecta).
- Se pasaron 20 turnos en 3 rondas (los jugadores terminan el suyo con `nextTurn` desde su cliente; el Master pasa los de los monstruos) y se terminó el combate.

## Detalle por condición

### 1. Todos ven el turno correcto en menos de 500 ms (p95): PASA

- PASA: 79 recepciones de cambio de turno (20 turnos pasados): p50 24 ms, p95 31 ms, máx 33 ms (límite p95 < 500 ms).
- PASA: Informativo (§10.5, "aplicar daño"): las demás acciones (235 recepciones: tiradas, daño, conjuros…) dan p50 25 ms, p95 32 ms, máx 39 ms.
- Nota: Aldric tiene menos muestras porque tenía la app cerrada durante un cambio de turno (§ condición 7).

Latencia de pasar turno (de la llamada a `nextTurn` a que el `playerView` del jugador recibe el cambio):

| Jugador | Muestras | p50 | p95 | Máx |
|---|---|---|---|---|
| Aldric | 19 | 24 ms | 33 ms | 33 ms |
| Sombra | 20 | 24 ms | 30 ms | 33 ms |
| Mirelle | 20 | 24 ms | 29 ms | 32 ms |
| Zephyr | 20 | 23 ms | 29 ms | 31 ms |
| **Global** | 79 | 24 ms | 31 ms | 33 ms |

Todas las acciones del escenario, por tipo de mutation (informativo):

| Mutation | Recepciones | p50 | p95 | Máx |
|---|---|---|---|---|
| `combat:rollInitiative` | 16 | 23 ms | 24 ms | 24 ms |
| `combat:beginRounds` | 4 | 20 ms | 21 ms | 21 ms |
| `combat:castSpell` | 12 | 32 ms | 35 ms | 35 ms |
| `combat:roll` | 120 | 24 ms | 28 ms | 31 ms |
| `combat:applyDamage` | 56 | 27 ms | 32 ms | 33 ms |
| `combat:nextTurn` | 79 | 24 ms | 31 ms | 33 ms |
| `combat:setHidden` | 4 | 25 ms | 25 ms | 25 ms |
| `combat:resolvePending` | 11 | 24 ms | 27 ms | 27 ms |
| `combat:undo` | 4 | 27 ms | 28 ms | 28 ms |
| `combat:heal` | 4 | 26 ms | 26 ms | 26 ms |
| `combat:endCombat` | 4 | 34 ms | 39 ms | 39 ms |


### 2. Ningún jugador ve al Ogro antes de revelarlo, ni en la red: PASA

- PASA: Con el encuentro en preparación, `playerView` y `playerLog` de un jugador vienen vacíos.
- PASA: Antes de revelarlo, 270 actualizaciones de query y 309 mensajes crudos del WebSocket (592 KB) de los 4 jugadores: 0 coincidencias con id del combatiente Ogro; id de su ficha de monstruo; nombre «Ogro»; PV exactos del Ogro (68); CA del Ogro (11); sus ataques («Garrote grande»); su token (ogre).
- PASA: Control positivo: el mismo escáner aplicado al tráfico del Master encuentra 7 de 7 de esos datos (el escáner funciona).
- PASA: En las 128 vistas de jugador recibidas ningún monstruo trae PV, CA ni ataques (solo estado cualitativo), ni las tiradas pendientes de otros PJ.
- PASA: Un jugador recibe error o null al llamar a: combat.masterView (error «Solo el Master de la campaña puede hacer esto.»); combat.masterLog (error «Solo el Master de la campaña puede hacer esto.»); encounters.get (null); encounters.listForCampaign (error «Solo el Master de la campaña puede hacer esto.»); combat.applyDamage al Ogro oculto (error «Combatiente no encontrado.»); combat.setHidden del Ogro (error «Solo el Master puede hacer esto.»).
- PASA: Control positivo: tras revelarlo, el mismo escáner sí encuentra su nombre y su id en el tráfico de los jugadores.
- PASA: Tras revelarlo aparece como «Ogro A» solo con estado cualitativo («ileso», barra 100%), sin PV exactos, CA ni ataques (campos: _id, conditions, defeated, hpBarPct, hpStatus, initiative, kind, name, portrait, retired, token).
- PASA: En el registro del Master hay 5 eventos que nombran al Ogro mientras estaba oculto (2 son sus tiradas); en el `playerLog` ninguna de esas tiradas aparece, y ninguna de las 26 líneas públicas anteriores a revelarlo nombra al Ogro. El daño que hizo oculto aparece sin origen.
- PASA: Al revelarlo, el registro público escribe «Aparece Ogro A.».
- Nota: Por diseño (§7), cuando le toca a un monstruo oculto el registro público dice «Turno de los enemigos» (1 vez antes de revelarlo): un jugador puede deducir que hay un enemigo que no ve, pero no cuál es.
- Nota: Ejemplo: registro del Master «Ogro A hace 13 de daño contundente a Aldric. PV 31+0 → 18+0.» → registro público «Aldric recibe 13 de daño contundente.».

### 3. Tiradas físicas y digitales (iniciativa, ataque, daño, salvación): PASA

- PASA: iniciativa: 2 con dado de la app y 2 con dado físico, todas con su origen en el registro del Master (0 sin él).
- PASA: ataque: 12 con dado de la app y 5 con dado físico, todas con su origen en el registro del Master (0 sin él).
- PASA: daño: 7 con dado de la app y 5 con dado físico, todas con su origen en el registro del Master (0 sin él).
- PASA: salvación: 1 con dado de la app y 3 con dado físico, todas con su origen en el registro del Master (0 sin él).
- PASA: Iniciativa con ventaja y dado físico: «Sombra saca 19 de iniciativa (d20 16 (ventaja: 9, 16) +3; dado físico).».

| Tirada | Dado de la app | Dado físico | Ejemplo en el registro del Master |
|---|---|---|---|
| iniciativa | 2 | 2 | Sombra saca 19 de iniciativa (d20 16 (ventaja: 9, 16) +3; dado físico). |
| ataque | 12 | 5 | Sombra: ataque con Estoque, 19 (d20 14 +5; dado físico). |
| daño | 7 | 5 | Sombra: daño con Estoque, 8 de perforante (1d8+3; dado físico). |
| salvación | 1 | 3 | Zephyr supera la salvación contra muerte (1 éxitos, 0 fallos). (d20 14; dado físico). |


### 4. Un PJ cae a 0 PV, hace salvaciones contra muerte y lo curan: PASA

- PASA: Zephyr cae a 0 PV en la ronda 1 (de 17 PV a 0, no muere).
- PASA: Con la salvación pendiente no puede pasar el turno («Antes de pasar el turno debes tirar la salvación contra muerte.»).
- PASA: Antes de curarlo hizo salvaciones contra muerte en su turno: 1 éxito(s) y 1 fallo(s).
- PASA: Mirelle lo cura: vuelve consciente con 9 PV, salvaciones reiniciadas (0 éxitos, 0 fallos), sin Inconsciente.

Salvaciones contra muerte de Zephyr (dado físico):

- Ronda 2: d20 = 14 → éxito (1 éxitos, 0 fallos).
- Ronda 3: d20 = 5 → fallo (1 éxitos, 1 fallos).


### 5. Una concentración se rompe por daño: PASA

- PASA: Mirelle se concentra en Bendición; el Ogro le hace 14 de daño y queda pendiente una salvación de Constitución (CD 10), visible para ella.
- PASA: Con dado físico saca 2 (total 4) contra CD 10: falla y la concentración se rompe (Master y jugador ya no ven concentración).

### 6. Deshacer revierte un daño mal aplicado: PASA

- PASA: El daño mal aplicado (9 en lugar de 2) deja a Mirelle en 15 PV y con una salvación de concentración pendiente (CD 10).
- PASA: Tras Deshacer, el estado completo de los 9 combatientes (y del encuentro, salvo su versión) es idéntico al anterior (Mirelle: 24 PV, concentración «Bendición», sin tiradas pendientes).
- PASA: La vista pública de los jugadores también vuelve a ser idéntica a la anterior.

### 7. Cerrar la app y volver muestra el estado correcto: PASA

- PASA: Aldric cierra la app durante la ronda 3 y vuelve con un cliente nuevo: su primera vista (a los 21 ms) coincide con el servidor en ronda 3, turno Aldric, versión 61 y los PV de los 4 PJ.
- PASA: Su registro público (49 líneas) es idéntico al de otro jugador conectado.
- PASA: Recupera su propio personaje (`isMine`) sin recargar nada a mano.
- PASA: Al terminar el combate, los PV de los 4 personajes quedan en su hoja: Zephyr 9/17, Aldric 6/31, Sombra 8/24, Mirelle 10/24.
- PASA: Los espacios de conjuro gastados quedan en la hoja (Mirelle: 2/4 de nivel 1; Zephyr: 1/2 de nivel 2).
- PASA: Los jugadores dejan de ver un combate activo en la sesión.

### 8. Tests automáticos de reglas (§6), permisos e información oculta: PASA

- PASA: `npm test`: 556 de 556 tests pasan en 52 archivos (0 fallos).
- PASA: Reglas de §6 en `convex/rules/`: 60 tests en 10 archivos (concentration, conditions, deathSaves, dice, hp, initiative, inverse, random, slots, turns).
- PASA: Permisos e información oculta con `convex-test`: 193 tests en 14 archivos (access, account, bestiary, campaigns, characters, combat, combatActions, combatHidden, combatMasterView, combatPlayerScreen, combatScenario, combatUndo, encounters, sessions).

## Extractos del registro público (lo que ven los jugadores)

```text
v  1  Comienza el combate. Tira tu iniciativa.
v  7  Zephyr lanza Rayo abrasador.
v 31  Mirelle lanza Bendición.
v 32  Ronda 2. Turno de Zephyr. Zephyr debe tirar una salvación contra muerte.
v 33  Aparece Ogro A.
v 34  Zephyr supera la salvación contra muerte (1 éxitos, 0 fallos).
v 49  Ogro A hace 14 de daño contundente a Mirelle. Debe superar una salvación de Constitución (CD 10) para mantener la concentración.
v 50  Mirelle pierde la concentración en Bendición.
v 59  Ronda 3. Turno de Zephyr. Zephyr debe tirar una salvación contra muerte.
v 60  Zephyr falla la salvación contra muerte (1 éxitos, 1 fallos).
v 78  Mirelle lanza Curar heridas.
v 79  Zephyr recupera 9 PV. Recobra el conocimiento.
```

## Tests automáticos

`npm test` (vitest): **556 de 556 tests pasan** en 52 archivos, 0 fallos.

| Grupo | Archivos | Tests |
|---|---|---|
| Reglas de §6 (`convex/rules/`) | 10 | 60 |
| Permisos e información oculta (`convex-test`) | 14 | 193 |

Archivos de reglas: `concentration.test.ts` (2), `conditions.test.ts` (7), `deathSaves.test.ts` (5), `dice.test.ts` (8), `hp.test.ts` (16), `initiative.test.ts` (6), `inverse.test.ts` (3), `random.test.ts` (4), `slots.test.ts` (5), `turns.test.ts` (4).

Archivos de permisos e información oculta: `access.test.ts` (16), `account.test.ts` (8), `bestiary.test.ts` (13), `campaigns.test.ts` (18), `characters.test.ts` (22), `combat.test.ts` (23), `combatActions.test.ts` (26), `combatHidden.test.ts` (6), `combatMasterView.test.ts` (6), `combatPlayerScreen.test.ts` (10), `combatScenario.test.ts` (1), `combatUndo.test.ts` (12), `encounters.test.ts` (17), `sessions.test.ts` (15).

## Limitaciones

- **Es una prueba local.** Los 5 clientes corren en una sola máquina contra un despliegue local de Convex: no hay red de hogar, ni Wi-Fi, ni latencia de internet. La cifra de < 500 ms mide el servidor y la sincronización, no el aire; con la red de casa se debe repetir (lista de abajo).
- **No hay 5 dispositivos físicos.** No se ejerce un celular real (pantalla táctil, teclado en pantalla, ahorro de batería, pestaña en segundo plano). "Cerrar la app" se simula cerrando el cliente y abriendo otro; no se prueba el service worker (PWA) ni el regreso desde un celular bloqueado.
- **No se ejercita la interfaz.** Los clientes del script llaman a las mismas queries y mutations que la interfaz (`combat.playerView`, `combat.playerLog`, `combat.nextTurn`, `combat.roll`, `combat.applyDamage`, `combat.castSpell`, `combat.resolvePending`, etc.), pero no pintan nada: no se comprueba el diseño, el desbordamiento horizontal, las animaciones, los diálogos ni los errores de consola. Eso queda cubierto por los tests de componentes y por la revisión visual de T10 y T11.
- **Las tiradas digitales son aleatorias.** Las del escenario que deciden aciertos (ataques de goblins y jugadores) varían de una ejecución a otra; los momentos exigidos por la aceptación (caída a 0 PV, concentración rota, daño mal aplicado) se fuerzan con dado físico o con ajustes del Master para que cada ejecución los pase por el mismo camino.
- **La inspección de red es del lado del cliente.** Se revisan los mensajes crudos que recibe el WebSocket de cada jugador y los resultados de sus queries. No se captura el tráfico con un proxy ni se prueba un cliente malicioso que fabrique ids; esa parte la cubren los tests de permisos de `convex-test`.
- **Un Ogro oculto no es indetectable para un jugador atento.** Por diseño (§7), el registro dice "Turno de los enemigos" cuando actúa un monstruo oculto y la versión del encuentro sube con eventos que el jugador no ve.
- **Muestra pequeña.** Un combate tiene decenas de cambios de turno, no miles; el p95 es casi el máximo. La medición repetida de `npm run latency` (50 repeticiones) complementa esta.

## Lista de comprobación manual (5 celulares o laptops en la red de casa)

Marcar a mano, con el servidor desplegado y cada persona en su propio dispositivo:

- [ ] El Master crea la campaña y 4 personas se unen escribiendo el código de invitación; cada una crea su personaje (nivel 3, con ataques; una con un conjuro de concentración como Bendición).
- [ ] El Master prepara 4 goblins visibles y el Ogro oculto, abre la sesión y los 4 jugadores entran con su personaje. El lobby los muestra conectados.
- [ ] Iniciar combate: dos jugadores tiran la iniciativa con la app y dos con dado físico (uno de ellos con ventaja). El orden queda bien.
- [ ] Cada jugador termina su turno desde su celular: el turno cambia en los demás dispositivos de forma inmediata (a ojo, sin esperar). Cronometrar con el celular 10 cambios: ninguno debería tardar medio segundo.
- [ ] Mirar la pantalla de los jugadores durante la ronda 1: no aparece ningún monstruo extra, ni el Ogro en el orden de iniciativa ni en el registro. Abrir las herramientas de desarrollo del navegador (Red / WebSocket) en un jugador y buscar "Ogro": no debe salir nada.
- [ ] Ronda 2: el Master revela al Ogro. Aparece en todos los dispositivos como "Ogro", con barra de estado (Ileso, Herido…) pero sin números de PV ni CA.
- [ ] El clérigo lanza Bendición; el Ogro lo golpea; aparece la salvación de concentración y la falla con dado físico: la concentración se rompe en su celular y en el del Master.
- [ ] Un PJ cae a 0 PV: en su turno hace salvaciones contra muerte (al menos un éxito y un fallo) y otro jugador lo cura: vuelve consciente y los contadores se reinician.
- [ ] El Master aplica un daño equivocado y toca Deshacer: PV, concentración y registro vuelven a como estaban en todos los dispositivos.
- [ ] Un jugador cierra la app (o apaga la pantalla 30 segundos), otro turno pasa, y la vuelve a abrir: ve el turno, la ronda y los PV correctos sin recargar a mano. Probar también con el Wi-Fi apagado y encendido: aparece "Sin conexión, reintentando" y se recupera.
- [ ] Terminar el combate: los PV quedan en las hojas de los personajes.
