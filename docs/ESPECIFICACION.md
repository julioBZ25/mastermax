# MasterMax: especificación del producto v1.3

**Estado:** v1.3 lista para implementar, con backend Convex · 10 de diciembre de 2026
**Roles:** el diseño y las reglas los define el responsable de diseño (Opus). La implementación la hace un agente (Sonnet), fase por fase. Ninguna regla de este documento se cambia sin acordarlo antes.
**Documentos relacionados:**
- `DISENO.md`, el sistema visual v4 (HUD de RPG) y el addendum de tokens v4.1.
- `prototipo/index.html`, el prototipo navegable de MasterMax, que es la referencia de interacción y de estilo.

> **En una frase:** la app reemplaza la hoja de personaje de papel en partidas **presenciales** de rol compatibles con 5e. Cada jugador usa su celular o laptop, el Master usa su pantalla, y el estado del combate (vida, estados, turnos, tiradas) está sincronizado en vivo para todos.

---

## 1. Objetivos y límites

### 1.1 Objetivos
1. **Seguir el hilo sin esfuerzo.** En todo momento cualquiera sabe de quién es el turno, quién sigue, cuánta vida tiene y qué estados le afectan.
2. **Agilidad en la mesa.** Las acciones frecuentes (atacar, aplicar daño, pasar turno) se hacen en uno o dos toques.
3. **Respetar la presencialidad.** Los dados físicos son ciudadanos de primera, la app no exige mirar la pantalla todo el tiempo y no hay mapa.
4. **Personajes persistentes.** El jugador crea su personaje una vez y lo lleva a cualquier campaña.
5. **Preparación reutilizable del Master.** Los monstruos, encuentros y estados quedan guardados de una sesión a otra.

### 1.2 Fuera de alcance (v1)
- Mapas y tablero virtual: no es una mesa virtual (VTT).
- Automatizar todas las reglas. La app aplica reglas mecánicas claras (§6) y deja el criterio narrativo al Master.
- Contenido no incluido en el SRD 5.2.1. Los usuarios lo describen como contenido propio (§9).
- Chat, voz o video.
- La marca "Dungeons & Dragons" o "D&D" en el nombre, el logo o los textos promocionales. La única referencia permitida es "compatible con la quinta edición" o "compatible con la 5E", y no se añade ninguna otra atribución a Wizards.

---

## 2. Roles y permisos

| Acción | Master | Jugador (su personaje) | Jugador (otro personaje) |
|---|---|---|---|
| Crear y editar su personaje fuera de sesión | n/a | ✅ | ❌ |
| Unirse a una sesión eligiendo personaje | n/a | ✅ | ❌ |
| Ver la vida exacta y los estados de los personajes | ✅ | ✅ | ✅ |
| Ver la vida exacta de los monstruos | ✅ | ❌, solo el estado cualitativo (§7) | ❌ |
| Ver monstruos ocultos | ✅ | ❌ | ❌ |
| Aplicar daño o curación a un personaje | ✅ | ✅ | ✅ (curar a un aliado, daño en área) |
| Aplicar daño o curación a un monstruo | ✅ | ✅, solo desde el diálogo de una tirada propia | n/a |
| Añadir o quitar estados | ✅ a cualquiera | ❌ (los pide al Master) | ❌ |
| Gastar o recuperar espacios de conjuro y recursos | ✅ | ✅ | ❌ |
| Pasar el turno | ✅ siempre | ✅ solo en su turno | ❌ |
| Reordenar la iniciativa | ✅ | ❌ | ❌ |
| Cambiar el token | ✅ solo monstruos | ✅ solo el suyo; galería de héroes o imagen subida | ❌ |
| Deshacer | ✅ cualquier evento | ✅ solo su último evento, si nadie actuó después | ❌ |
| Repartir botín | ✅ | ❌ | ❌ |
| Ver la hoja de un personaje vinculado a la campaña | ✅ completa, solo lectura | ✅ la suya, editable | solo nombre, token, especie, clase y nivel |

El Master de una campaña no puede ser además jugador en ella. Para jugar, otra persona hace de Master en otra campaña.

Las reglas se aplican **en el servidor** (§10), no solo en la interfaz.

---

## 3. Glosario

- **Cuenta:** una persona usuaria. Puede ser Master en unas campañas y jugador en otras.
- **Personaje (PJ):** pertenece a una cuenta. Tiene hoja, inventario y token.
- **Campaña:** un grupo estable con un Master. Tiene miembros, biblioteca de monstruos, encuentros preparados y personajes vinculados.
- **Sesión:** una noche de juego dentro de una campaña. Tiene un código para unirse y su propio registro de eventos.
- **Encuentro:** un combate dentro de una sesión. Tiene combatientes, orden de iniciativa, ronda y turno actual.
- **Combatiente:** un PJ o un monstruo dentro de un encuentro. Los monstruos son instancias creadas desde la biblioteca.
- **Biblioteca (Bestiario):** las plantillas de monstruos del Master, propias o importadas del SRD.
- **Estado:** una condición del SRD (Agarrado, Apresado…) o un efecto personalizado, con duración opcional.
- **Evento:** cada cambio de estado del juego queda registrado como evento. El registro es la fuente del historial y de la función Deshacer.

---

## 4. Flujos principales

### 4.1 Cuenta
1. Se registra con Google (Apple se añade en la fase 3). No hay contraseñas propias.
2. Elige un nombre visible.

### 4.2 Crear personaje (jugador)
Es un editor por pasos que se puede guardar a medias:
1. **Identidad:** nombre, especie, clase(s) y nivel, token (galería de 12 héroes con color de fondo, o imagen subida).
2. **Características:** FUE, DES, CON, INT, SAB y CAR. Los modificadores se calculan solos.
3. **Combate:** PV máximos, CA y velocidad. La iniciativa es el mod. DES y se puede editar. El bono de competencia se deriva del nivel.
4. **Salvaciones y habilidades:** marcar las que tienen competencia (o pericia).
5. **Ataques:** nombre, bono, dados de daño, tipo de daño y nota.
6. **Conjuros** (opcional):
   - Característica de lanzamiento. El bono de ataque y la CD se calculan.
   - Espacios por nivel.
   - Conjuros del catálogo SRD o personalizados (§9.2).
7. **Rasgos:** texto libre y contadores de uso (§6.14).
8. **Dados de golpe:** tipo y cantidad.

En v1 el editor no aplica las reglas de creación de personaje; el jugador escribe sus números. El asistente guiado por clase y especie del SRD queda para la fase 2.

### 4.3 Campaña e invitación (Master)
1. Crea la campaña (nombre e imagen opcional).
2. Invita con un enlace o un código de campaña de 8 caracteres sin caracteres ambiguos. El Master puede generar un código nuevo, y el anterior deja de funcionar.
3. El jugador acepta y **vincula uno o más personajes** a la campaña.

### 4.4 Sesión
1. El Master pulsa "Abrir sesión". Se genera un **código de 6 caracteres** sin letras ni números ambiguos (sin 0/O ni 1/I) y un QR.
2. El jugador entra con el código o el QR. Si aún no es miembro de la campaña, la app le ofrece unirse en ese momento. Luego **elige con qué personaje juega** entre sus personajes terminados; si no estaba vinculado a la campaña, se vincula solo. Cada jugador usa un personaje por sesión, y un personaje no lo pueden usar dos jugadores.
3. El lobby muestra quién está conectado (punto verde) y con qué personaje.
4. La sesión sigue abierta hasta que el Master la cierra. Si alguien se desconecta, al volver recupera el estado completo.

### 4.5 Preparar un encuentro (Master)
- Puede hacerse antes de la sesión y quedar guardado como "preparado".
- Se añaden monstruos de la biblioteca con cantidad. Las instancias se nombran solas: "Goblin A", "Goblin B"… Toda instancia lleva letra, aunque sea la única ("Ogro A"), y las letras siguen donde quedaron si luego se añaden más.
- Al buscar se ve a la vez el bestiario propio y el SRD; elegir uno del SRD lo copia primero al bestiario.
- Cada instancia guarda una copia de los datos del monstruo; editar o borrar el monstruo del bestiario no cambia los encuentros ya preparados.
- Cada monstruo puede marcarse **oculto** hasta que aparezca.
- La biblioteca se alimenta de tres fuentes: crear desde cero, importar del SRD o duplicar y editar.

### 4.6 Combate
1. **Iniciar combate:**
   - Los PJ conectados entran automáticamente; el Master puede quitar o añadir.
   - Se pide la iniciativa. Cada jugador tira desde su celular (dado de la app o dado físico, §6.1).
   - Los monstruos tiran solos; el Master puede agruparlos ("todos los goblins con una tirada").
2. **Orden:** de mayor a menor total. Desempates (§6.2). El Master puede arrastrar para reordenar.
3. **Turno:**
   - El celular del jugador avisa con vibración y la cinta "Tu turno". El que va después ve "Vas después".
   - El jugador termina con "Terminar turno". El Master puede pasar el turno de cualquiera.
4. **Turno de un monstruo:** el Master ve su ficha completa, tira sus ataques y aplica el daño.
5. **Fin del combate:**
   - El Master pulsa "Terminar combate".
   - Los monstruos derrotados quedan en el registro y los estados con duración en rondas se limpian.
   - Se ofrece repartir botín (fase 2).

### 4.7 Tiradas
Diálogo único para ataques, conjuros, salvaciones y pruebas:
1. **Elegir objetivo** (solo ataques y conjuros con daño): lo primero que se ve es "¿A quién atacas?", con los enemigos primero y los aliados después. Un toque elige y pasa a la tirada. No hay objetivo preseleccionado. Vale igual para jugadores y para los monstruos que lleva el Master.
   - No salen quien ataca, los derrotados, los muertos ni los retirados. Un jugador no ve a los monstruos ocultos; si no hay enemigos a la vista, se le dice.
   - El objetivo queda a la vista durante toda la tirada, con "Cambiar" hasta que se tira el d20 (o el daño, si no hay d20).
   - "Sin objetivo" permite tirar igualmente; entonces no se compara con la CA y el objetivo se elige al aplicar el daño.
2. Elegir **ventaja, normal o desventaja**.
3. Tirar con el **dado de la app** o **escribir el resultado del dado físico**. Con el dado físico, el jugador escribe el d20 crudo o la suma de los dados de daño, y la app añade el modificador.
4. **Acierto o fallo:** el servidor compara el total con la CA del objetivo. Acierta si es igual o mayor; un 20 natural siempre acierta y es crítico (se duplican los dados), y un 1 natural siempre falla.
   - Al jugador se le dice "Acierta" o "Falla", **nunca la CA** (§7), ni en la respuesta ni en el registro.
   - Si falla, el botón principal es "Cerrar", y "Tirar daño igualmente" permite anularlo (cobertura, reacciones, decisión del Master). Con una pifia no se ofrece.
5. Acierto → tirada de daño → **"Aplicar N a \<objetivo\>"** con un toque. Ahí todavía se puede cambiar el objetivo.
6. Todo queda en el registro, con el origen de la tirada: "dado de la app" o "dado físico".

---

## 5. Hoja de personaje en combate (celular)

Referencia visual: el prototipo y `DISENO.md` §8.
- Cabecera:
  - Retrato (token) con insignia de edición.
  - **Orbe de PV**, con los PV temporales como un anillo azul alrededor.
  - CA, iniciativa y CD de conjuros.
- Control rápido de PV (daño, curación, PV temporales) y estados activos con su descripción corta.
- Pestañas:
  - **Acciones:** ataques como casillas de habilidad.
  - **Hechizos:** gemas de espacios y casillas de conjuro, con un panel inferior que muestra el detalle y el botón "Lanzar".
  - **Mesa:** orden de iniciativa y últimos sucesos.
  - **Hoja:** características, salvaciones, habilidades y rasgos. Desde aquí se pueden tirar pruebas y salvaciones.
- Con 0 PV aparece el **panel de salvaciones contra muerte** (§6.6).
- Botón fijo abajo: "Terminar turno".

---

## 6. Reglas del juego que la app aplica

Base: SRD 5.2.1 (reglas de 2024). Toda regla automática debe poder **anularse a mano por el Master**.

### 6.1 Dados
- Notación: `XdY±Z`, por ejemplo `2d6+3`. Se puede ampliar a varios términos (`1d8+2d6+4`).
- **Dado de la app:** el servidor lo genera con un generador criptográfico (§10.4). Se muestra animado.
- **Dado físico:**
  - d20: se acepta un valor entre 1 y 20.
  - Daño: la suma de los dados, entre la cantidad de dados y cantidad × caras.
  - Si el valor está fuera de rango, se rechaza con un mensaje claro.
- **Ventaja o desventaja:** se tiran 2d20 y se queda el mayor o el menor. Con dado físico se piden los dos valores.
- **Crítico:** un 20 natural en un ataque duplica la cantidad de dados de daño, no el modificador. Con dado físico se avisa "tira el doble de dados".
- **Pifia:** un 1 natural en un ataque falla automáticamente; se informa.

### 6.2 Iniciativa
- Total = d20 + modificador de iniciativa.
- Empates, en este orden:
  1. mayor modificador;
  2. los PJ antes que los monstruos;
  3. lo decide el Master arrastrando.
- Un combatiente añadido a mitad de combate tira al entrar y se coloca según su total. Si su posición queda antes del turno actual, actúa en la siguiente ronda.

### 6.3 Turnos y rondas
- "Siguiente turno" pasa al siguiente combatiente activo. Los monstruos derrotados y los combatientes retirados se saltan.
- Al pasar del último al primero, **la ronda aumenta en 1**.
- Un PJ con 0 PV **no se salta**: le toca su salvación contra muerte (§6.6).

### 6.4 Estados y duración
- Catálogo SRD 5.2.1:
  - Agarrado, Apresado, Asustado, Aturdido, Cegado, Derribado, Ensordecido, Envenenado, Hechizado, Incapacitado, Inconsciente, Invisible, Paralizado, Petrificado.
  - **Cansancio**, con niveles del 1 al 6.
- Estados personalizados: nombre, descripción y color.
- Duración, que se elige al aplicar el estado:
  - **sin límite**;
  - **N rondas**, contadas al **final del turno de la criatura afectada** (comportamiento por defecto);
  - **hasta el inicio o el final del próximo turno de X**, donde X es otra criatura (útil para efectos que impone un lanzador);
  - **hasta que pase una salvación**: al final de cada turno del afectado se le recuerda tirar la salvación indicada (característica y CD).
- Al vencer un estado se quita solo y queda en el registro.
- El jugador ve la **descripción corta** de cada estado que tiene.

### 6.5 Puntos de golpe
- El **daño** resta primero de los PV temporales y después de los PV actuales. Nunca baja de 0.
- La **curación** suma hasta los PV máximos y no restaura PV temporales.
- Los **PV temporales** no se acumulan: si recibe nuevos, se queda con el mayor valor.
- **Resistencia, vulnerabilidad e inmunidad** (fichas de monstruo y PJ): el diálogo de daño muestra el tipo y aplica ×½ (redondeando hacia abajo), ×2 o 0 cuando el objetivo tiene ese rasgo. Se puede anular con un toque.
- **Monstruo a 0 PV:** queda derrotado. Sigue en la lista en gris y se salta.
- **PJ a 0 PV:** recibe Inconsciente y se rompe su concentración.
  - **Muerte instantánea:** si el daño que sobra después de llegar a 0 es igual o mayor que sus PV máximos.
  - **Con 0 PV:** cualquier daño cuenta como **un fallo** en las salvaciones contra muerte, o **dos** si es un crítico.
- Curar a un PJ con 0 PV le quita Inconsciente y reinicia sus salvaciones contra muerte.

### 6.6 Salvaciones contra muerte
- Al inicio del turno de un PJ con 0 PV se abre el diálogo de salvación: d20, de la app o físico.
  - **10 o más:** éxito. **9 o menos:** fallo.
  - **1 natural:** cuenta como dos fallos.
  - **20 natural:** recupera 1 PV y queda consciente.
- **3 éxitos:** queda estable, con 0 PV pero sin tirar más.
- **3 fallos:** muere. El Master puede revertirlo, porque la narrativa manda.
- Los contadores se ven en la hoja del PJ y en la pantalla del Master.

### 6.7 Concentración
- Un combatiente solo puede concentrarse en un efecto a la vez. Lanzar otro hechizo de concentración pide confirmación y termina el anterior.
- Al recibir daño mientras se concentra, la app pide una **salvación de CON** con CD = máx(10, la mitad del daño, redondeando hacia abajo), hasta un máximo de CD 30.
- Si falla la salvación o queda Incapacitado, la concentración termina. Los estados que dependían de ese efecto se marcan para que el Master decida si los quita.

### 6.8 Recursos
- **Espacios de conjuro** por nivel:
  - Lanzar un hechizo gasta un espacio de su nivel. Se puede **lanzar a nivel superior** eligiendo el espacio, y entonces el daño usa la escala que se indique en el conjuro.
  - Los trucos no gastan espacios.
- Los descansos recuperan vida, dados de golpe y espacios (§6.13).

### 6.9 Deshacer
- Cada evento guarda su **inverso**. Deshacer aplica el inverso y registra "deshecho por X".
- El Master puede deshacer cualquier evento en orden inverso.
- El jugador solo puede deshacer su último evento si nadie actuó después.
- Se deshace siempre el **último evento no deshecho** del encuentro; el Master puede repetir para ir más atrás. Deshacer no se deshace: se vuelve a hacer la acción.
- El inverso guarda los **valores anteriores** de cada campo que cambió, los documentos creados (para borrarlos) y los borrados (para recrearlos). Una acción que cambia varias cosas (pasar turno con estados que vencen, daño que rompe la concentración) es **un solo evento** y se deshace entera.

### 6.10 Motor de combate: decisiones de implementación
**Fases del encuentro:**
- `prepared` → `startCombat` (Master): pasa a `active` con la ronda 0 (fase de iniciativa). Exige una sesión abierta de la campaña y que no haya otro encuentro activo en ella; guarda `sessionId`.
- Al iniciar se añaden los PJ de la sesión conectados (latido de hace menos de 45 s). Cada PJ guarda una copia de PV, PV temporales, CA, modificador de iniciativa, salvaciones contra muerte y token de su personaje.
- Los monstruos tiran iniciativa solos al iniciar. Con `groupMonsters`, una sola tirada por monstruo del bestiario (todos los goblins comparten total).
- Los jugadores tiran su iniciativa (dado de la app o físico). El Master puede escribir la de cualquiera.
- `beginRounds` (Master) exige que todos los combatientes activos tengan iniciativa; pone la ronda 1 y el turno en el primero.
- `endCombat` (Master): pasa a `ended`, quita los estados con duración en rondas o ligada a turnos y copia al personaje los PV, PV temporales y salvaciones contra muerte. Los espacios de conjuro se gastan directamente en el personaje.

**Quién puede qué en el servidor** (§2):
- Un jugador actúa solo con su combatiente.
- Puede aplicar daño o curación a su PJ, a otros PJ y a monstruos visibles; a un monstruo solo con el `rollEventId` de una tirada de daño suya.
- No puede tocar estados ni orden.
- `nextTurn` lo puede llamar un jugador solo si el turno es de su PJ.

**Tiradas pendientes:**
- La concentración (§6.7) y las salvaciones contra muerte (§6.6) se guardan como una tirada pendiente en el combatiente (`pending`).
- Las resuelve el jugador de ese PJ o el Master (para monstruos o en lugar del jugador) con una tirada de app o física.
- Mientras haya una salvación contra muerte pendiente, el PJ no puede hacer otra cosa en su turno.

**Estados:**
- Se procesan dentro de `nextTurn`.
  - Al **final** del turno del combatiente que termina: restar rondas a sus estados de duración `rounds` y quitar los que llegan a 0; quitar los "hasta el final del próximo turno de X" cuando X es él; marcar como pendiente la salvación de los estados "hasta que pase una salvación".
  - Al **inicio** del turno del siguiente: quitar los "hasta el inicio del próximo turno de X" cuando X es él; si es un PJ con 0 PV, ni estable ni muerto, crear la salvación contra muerte pendiente.
- Cansancio usa `level` (1–6); añadirlo a quien ya lo tiene cambia el nivel en lugar de duplicarlo.
- Inconsciente, Paralizado, Petrificado y Aturdido incluyen Incapacitado: al recibirlos se rompe la concentración.

**Registro e información oculta (§7):**
- El texto público nunca nombra a un combatiente oculto.
- Si el sujeto del evento está oculto al escribirlo, no hay texto público.
- Si solo el origen está oculto (un monstruo oculto daña a un PJ), el texto público omite el origen: "Lyra recibe 7 de daño".
- Un ataque con objetivo lo nombra: "Lyra: ataque con Arco corto contra Goblin A, 17. Acierta.". Si el objetivo está oculto, el texto público omite el objetivo y el resultado.
- Las tiradas de monstruos son privadas (solo el Master); el resultado que importa al jugador llega con el daño aplicado.
- Revelar un monstruo en combate escribe "Aparece Ogro A". Ocultarlo no tiene texto público.

**Ajustes manuales del Master** (§6, "toda regla automática se puede anular"):
- Fijar PV, PV temporales, salvaciones contra muerte, estable o muerto, e iniciativa.
- Reordenar (`sortOverride`).
- Añadir o retirar combatientes a mitad de combate.
- Mostrar u ocultar, y revelar la CA.
- Cada ajuste es un evento que se puede deshacer.

**Detalles resueltos en T08:**
- Un combatiente puede tener varias tiradas pendientes a la vez (concentración, muerte, salvaciones de estados). Si llega más daño antes de resolver la concentración, queda la CD más alta.
- Los estados quitados se marcan como quitados en lugar de borrarse, para que Deshacer los recupere. Al terminar la concentración, los estados ligados a ella quedan marcados para que el Master decida.
- Un PJ estable con 0 PV no se salta en el orden y no tira salvaciones. Si el Master pasa el turno con una salvación contra muerte sin tirar, se descarta.
- Las salvaciones de concentración y de estado usan el bono de la hoja o la ficha, que calcula el servidor; solo el Master puede dar otro. Las salvaciones contra muerte no usan ventaja ni desventaja.
- Fijar o tirar una iniciativa quita el orden manual. Iniciar y terminar el combate también se pueden deshacer.
- Lanzar a nivel superior gasta el espacio elegido; los dados salen ya sumados cuando el texto del conjuro se entiende (§6.12).
- Un jugador no puede curar monstruos. Su tirada de daño sirve una vez por objetivo.

**Aleatoriedad:** las tiradas digitales usan `crypto.getRandomValues` del entorno de Convex con rechazo para evitar sesgo (§10.4). Los tests inyectan un generador fijo.

### 6.11 Reacciones y ataques de oportunidad
La app no tiene mapa: **la mesa dice cuándo toca** un ataque de oportunidad y la app lo resuelve. No se pregunta a nadie "¿reaccionas?" ni se detiene el turno.
- Cada combatiente tiene **una reacción**. Está disponible al empezar el combate, se gasta al usarla y **vuelve al inicio de su turno**. Gastarla nunca cambia de quién es el turno.
- **Atacar fuera de turno** (jugador o monstruo del Master), con el combate en rondas: el diálogo muestra "Usar mi reacción" ("Usar su reacción" para el Master), ya marcado, con la nota "Un ataque de oportunidad es cuerpo a cuerpo.". Se puede desmarcar. Se gasta al tirar el d20, acierte o falle. En el turno propio no aparece.
- **Lanzar un conjuro** fuera de turno, o uno cuyo tiempo de lanzamiento es una reacción (también en el turno propio): la misma casilla en el detalle del conjuro. Se gasta al lanzarlo; la tirada que sigue no vuelve a preguntar.
- **Avisa, no bloquea:** si ya la gastó, en lugar de la casilla sale "Ya usó su reacción; vuelve al empezar su turno.". Si tiene 0 PV o un estado que incluye Incapacitado, sale "No puede reaccionar: tiene 0 PV o un estado que incluye Incapacitado." y la casilla empieza desmarcada. En los dos casos se puede tirar igualmente.
- **A mano:** un jugador puede gastar la suya (rasgos que no son un ataque). El Master puede gastar o devolver la de cualquiera.
- **Reacciones de la ficha del monstruo** (Parada…): el Master las ve en el panel del combatiente, con su texto y un botón "Usar" que gasta la reacción. La app no aplica su efecto.
- **Efectos sobre un ataque ya tirado** (Escudo, Parada): la app no recalcula el acierto. Si ya no acierta, quien ataca cierra sin aplicar el daño.
- **Quién lo ve:** la reacción de los PJ la ven todos; la de los monstruos, solo el Master. El nombre de una reacción de monstruo solo va en el texto privado.
- **Deshacer:** gastar la reacción va en el mismo evento que el ataque o el conjuro; al deshacerlo, vuelve.
- Destrabarse, el alcance y el movimiento los controla la mesa.

### 6.12 Efectos de área y conjuros de salvación
Una sola mecánica para todo lo que hace daño y permite una salvación: conjuros (`resolution: "save"` con daño, tengan uno o varios objetivos) y acciones de monstruo (aliento de dragón…). Una tirada de daño para todos; una salvación por criatura.

**Pasos**
1. **¿A quién afecta?** Varias criaturas a la vez, con casillas: enemigos primero, luego aliados y quien lanza (una Bola de fuego también le alcanza). "Seguir (4)". Nadie sale marcado. No salen derrotados, muertos ni retirados; un jugador no ve a los ocultos.
2. **Daño:** los dados, que se pueden corregir, y "Si supera la salvación: Mitad / Nada". Se tira una vez, con la app o con dados físicos.
   - **Nivel superior:** si el texto del conjuro dice "El daño aumenta en XdY por cada nivel por encima de N", los dados ya salen sumados; igual con la "Mejora de truco" según el nivel del personaje. Si no se entiende el texto, sale el daño base y la nota de siempre. Vale también para los conjuros de ataque.
   - **Mitad o Nada** sale propuesto según el texto ("mitad" → Mitad; si no, Nada).
3. **Salvaciones:**
   - Los **monstruos** tiran solos en el servidor, con su bono.
   - Cada **jugador** la recibe en su celular ("Tira una salvación de Destreza"), con la app o con dado físico. El Master puede tirar por él.
   - Fallan solos, sin tirar, en Fuerza y Destreza: Aturdido, Inconsciente, Paralizado y Petrificado. Un monstruo Apresado tira Destreza con desventaja.
   - El Master puede cambiar el resultado de cualquiera (Supera / Falla) antes de aplicar.
4. **Aplicar:** cuando están todas, quien lanzó o el Master toca "Aplicar a todos". Falla → daño entero. Supera → la mitad, redondeando hacia abajo, o nada. Después se aplican resistencias, PV temporales, concentración, 0 PV y muerte como en §6.5, por separado a cada uno.

**Reglas**
- Hay como mucho **un efecto abierto por encuentro**. Mientras está abierto, quien lanzó y el Master lo ven en una tarjeta ("Bola de fuego: faltan 2 salvaciones") y pueden volver a él aunque cierren el diálogo o recarguen. No bloquea los turnos.
- Quien lanzó o el Master pueden **cancelarlo** sin daño. Terminar el combate lo cancela. Si un afectado se retira o muere antes de aplicar, se le salta.
- **Deshacer:** crear el efecto (con el daño y las salvaciones de los monstruos) es un evento; cada salvación de jugador, otro; aplicar a todos es **un solo evento** que se deshace entero.
- El espacio de conjuro se gasta al lanzar, como siempre.
- **Información oculta (§7):** un jugador ve, de los monstruos visibles, solo "Supera" o "Falla": nunca el dado, el bono ni el total. Los afectados ocultos no existen para él, ni en la cuenta de los que faltan. El nombre de la acción de un monstruo y su daño solo los ve el Master. El registro público sigue las mismas reglas.
- **Acciones de monstruo:** se leen de su texto ("Tirada de salvación de Destreza: CD 18… Fallo: 54 (12d8) de daño de ácido. Éxito: la mitad del daño.") y salen junto a sus ataques, con la CD y los dados. Si no se entienden, no salen: el Master las resuelve a mano. Se usa solo el primer daño del texto.
- **Fuera de esta mecánica:** el área en sí (la decide la mesa), los estados que causa el conjuro (los pone el Master), los conjuros sin salvación como Proyectil mágico y el daño que se repite en turnos posteriores.

### 6.13 Descansos
Fuente: SRD 5.2.1. Se hacen en la sesión, **fuera de combate**. Los anuncia el Master; cada jugador resuelve el suyo en su dispositivo.

**Flujo**
1. En el lobby, el Master toca "Descanso corto" o "Descanso largo" y marca quién descansa. Salen marcados todos los personajes de la sesión que pueden.
2. Mientras está abierto, la pantalla del descanso sustituye al lobby para el Master y los participantes; quien no descansa sigue en el lobby. Es una **pantalla del juego** (§9.3: en el idioma elegido, sin mezclas) y se reconstruye entera desde el servidor al recargar.
3. El jugador toca "Listo" (y puede volver atrás mientras siga abierto). El Master ve a cada uno: PV, qué gastó y si está listo. Un jugador ve lo suyo y, de los demás, solo el nombre y si están listos.
4. El Master toca "Terminar descanso"; si falta alguien, confirma: cuenta lo que ya haya hecho. **Nada cambia en las hojas hasta ese momento.**
5. Cada uno ve lo que recuperó, hasta que toca "Seguir".

**Descanso corto**
- El jugador gasta dados de golpe **de uno en uno**: tira el dado (app o físico) y suma su modificador de Constitución, con un mínimo de 1 PV por dado. Decide si gasta otro después de ver cada resultado. Un dado tirado no se repite.
- No puede gastar más dados de los que le quedan, ni seguir cuando ya llegaría a sus PV máximos.
- **Brujo** (única clase): recupera todos sus espacios. **Brujo con otra clase:** la app no distingue sus espacios de pacto; el jugador dice cuántos recupera de cada nivel, hasta los gastados.

**Descanso largo:** PV al máximo, **todos** los dados de golpe y todos los espacios; Cansancio baja 1; los PV temporales se pierden. No hay nada que tirar.

**Quién puede descansar:** hace falta al menos 1 PV.
- **A 0 PV:** el Master tiene "Dejar con 1 PV" (una criatura estable recupera 1 PV tras 1d4 horas). Es el único cambio que se aplica al momento, y reinicia las salvaciones contra muerte. Después ya puede descansar.
- **Muerto** (tres fallos): no descansa y no tiene ese botón.

**Interrumpir y deshacer**
- El Master puede interrumpirlo: nadie recupera ni gasta nada. Empezar un combate o cerrar la sesión también lo interrumpe.
- No se puede anunciar con un combate activo ni con otro descanso abierto en la sesión.
- **Deshacer el último descanso terminado:** solo el Master, hasta que empiece otro descanso o un combate. Devuelve los valores anteriores de cada personaje. Si la hoja de alguien cambió después, a ese no se le toca y se dice quién es.
- **Reabrir un combate:** no se puede deshacer "Terminar combate" si después hubo un descanso terminado. Primero hay que deshacer el descanso; si ya no se puede, el combate no se reabre.
- Quien sale de la sesión con un descanso abierto sigue en él: cuenta lo que ya hizo.

**Cansancio:** se guarda en el personaje (`exhaustion`, 0 a 6) al terminar el combate, entra con él como estado en el siguiente y se ve en su hoja.

**Lo que no hace la app:** contar las 16 horas entre descansos largos, la vigilancia o la duración, y recargar rasgos escritos solo como texto (los que tienen contador sí, §6.14): lo decide la mesa.

### 6.14 Contadores de rasgos
Fuente: SRD 5.2.1. Un contador es un rasgo con usos limitados: nombre, usos totales, usos gastados y cuándo se recarga. Se guardan en el personaje (`counters`, opcional: los personajes anteriores no tienen). La app lleva la cuenta; **no aplica el efecto del rasgo**.

**Recarga**

| Modo | Descanso corto | Descanso largo |
|---|---|---|
| `shortOne` "1 en el corto, todos en el largo" | 1 uso | todos |
| `short` "Todos en el corto o el largo" | todos | todos |
| `long` "Todos en el largo" | nada | todos |
| `manual` "A mano" | nada | nada |

**Crear y editar** (paso 7 del editor, debajo del texto)
- **Sugeridos:** los rasgos de la tabla de abajo que tocan por clase, nivel y especie, con sus usos ya calculados, y que el personaje aún no tiene. Se añaden de uno en uno o todos. Nada se añade solo.
- **Propios:** nombre (1 a 40 caracteres), usos (1 a 200) y modo de recarga. Así entran los rasgos de subclase, que la app no conoce, y los objetos.
- Cualquiera se puede editar o quitar. Como máximo 20 por personaje. Si se bajan los usos totales, los gastados no pasan del total nuevo.
- Un contador sugerido guarda su clave (`key`) y su nombre sale en el idioma elegido (§9.3). Si el jugador le cambia el nombre, pasa a ser propio y se muestra tal cual.
- **Al subir de nivel:** si los usos o la recarga de un contador sugerido ya no coinciden con la tabla, el editor y la ficha lo dicen ("Furia: por tu nivel serían 4 usos") con "Actualizar". Nunca cambia solo. Actualizar conserva los gastados.

**Gastar y devolver**
- "Usar" gasta 1. Con más de 10 usos totales (Puntos de hechicería, Imponer las manos) se escribe cuántos. No se puede gastar más de lo que queda. "Devolver" recupera 1 (o los que se escriban), sin pasar del total.
- **En combate:** el dueño, desde la pestaña "Hoja", en cualquier turno; también el Master, al inspeccionar al personaje. Queda en el registro y se puede deshacer. Ese registro solo lo ven el Master y el dueño.
- **Fuera de combate:** solo el dueño, desde su ficha. Si el personaje está en un combate activo, la ficha no deja: se gasta desde el combate.
- **Visibilidad:** los contadores son de la hoja: los ven su dueño y el Master, nunca los demás jugadores (§7).

**Descansos:** al terminar, se recargan según su modo y el resultado lo dice ("Recuperaste 1 uso de Furia."). El descanso largo los anuncia en su lista previa, y el corto en una lista "También recuperas". Entran en el antes y el después del descanso, así que "Deshacer" los devuelve. Un descanso guardado antes de existir los contadores se sigue pudiendo deshacer.

**Tabla de sugeridos** (nombres oficiales; "N@L" = N usos desde el nivel L de la clase; BC = bonificador por competencia)

| Origen | Rasgo | Inglés | Usos | Recarga |
|---|---|---|---|---|
| Bárbaro | Furia | Rage | 2@1, 3@3, 4@6, 5@12, 6@17 | shortOne |
| Bárbaro | Furia persistente | Persistent Rage | 1@15 | long |
| Bardo | Inspiración bárdica | Bardic Inspiration | mod. CAR (mín. 1) @1 | long; desde nivel 5, short |
| Brujo | Astucia mágica | Magical Cunning | 1@2 | long |
| Brujo | Contactar patrón | Contact Patron | 1@9 | long |
| Brujo | Arcanum místico (nivel 6) | Mystic Arcanum (level 6) | 1@11 | long |
| Brujo | Arcanum místico (nivel 7) | Mystic Arcanum (level 7) | 1@13 | long |
| Brujo | Arcanum místico (nivel 8) | Mystic Arcanum (level 8) | 1@15 | long |
| Brujo | Arcanum místico (nivel 9) | Mystic Arcanum (level 9) | 1@17 | long |
| Clérigo | Canalizar divinidad | Channel Divinity | 2@2, 3@6, 4@18 | shortOne |
| Clérigo | Intercesión divina | Divine Intervention | 1@10 | long |
| Druida | Forma salvaje | Wild Shape | 2@2, 3@6, 4@17 | shortOne |
| Explorador | Enemigo predilecto | Favored Enemy | 2@1, 3@5, 4@9, 5@13, 6@17 | long |
| Explorador | Infatigable | Tireless | mod. SAB (mín. 1) @10 | long |
| Explorador | Velo de la naturaleza | Nature’s Veil | mod. SAB (mín. 1) @14 | long |
| Guerrero | Tomar aliento | Second Wind | 2@1, 3@4, 4@10 | shortOne |
| Guerrero | Acción súbita | Action Surge | 1@2, 2@17 | short |
| Guerrero | Indómito | Indomitable | 1@9, 2@13, 3@17 | long |
| Hechicero | Hechicería innata | Innate Sorcery | 2@1 | long |
| Hechicero | Puntos de hechicería | Sorcery Points | nivel de hechicero @2 | long |
| Hechicero | Recuperación mágica | Sorcerous Restoration | 1@5 | long |
| Mago | Recuperación arcana | Arcane Recovery | 1@1 | long |
| Monje | Puntos de concentración | Focus Points | nivel de monje @2 | short |
| Monje | Metabolismo asombroso | Uncanny Metabolism | 1@2 | long |
| Paladín | Imponer las manos | Lay On Hands | 5 × nivel de paladín @1 | long |
| Paladín | Castigo de paladín | Paladin’s Smite | 1@2 | long |
| Paladín | Canalizar divinidad | Channel Divinity | 2@3, 3@11 | shortOne |
| Paladín | Corcel fiel | Faithful Steed | 1@5 | long |
| Pícaro | Golpe de suerte | Stroke of Luck | 1@20 | short |
| Dracónido | Ataque de aliento | Breath Weapon | BC | long |
| Dracónido | Vuelo dracónico | Draconic Flight | 1, desde nivel 5 de personaje | long |
| Enano | Afinidad con la piedra | Stonecunning | BC | long |
| Goliat | Linaje gigante | Giant Ancestry | BC | long |
| Goliat | Forma grande | Large Form | 1, desde nivel 5 de personaje | long |
| Orco | Descarga de adrenalina | Adrenaline Rush | BC | short |
| Orco | Aguante incansable | Relentless Endurance | 1 | long |

Con clérigo y paladín a la vez, los dos "Canalizar divinidad" se distinguen por su clase: "Canalizar divinidad (paladín)". No se sugieren rasgos de subclase, dotes, ni conjuros de linaje de elfo, gnomo y tiefling.

---

## 7. Información oculta (lo que ve cada uno)

| Dato | Master | Jugadores |
|---|---|---|
| Monstruo oculto | ✅, atenuado con insignia | ❌ no existe en su vista ni en el registro |
| PV de un monstruo | exactos | cualitativos: **Ileso** (100%), **Herido** (>50%), **Ensangrentado** (≤50%), **Derrotado** (0), con la barra cuantizada a 100 / 75 / 25 / 0 % |
| CA de un monstruo | ✅ | ❌ por defecto. Un ajuste de campaña ("Mostrar CA de monstruos") la muestra siempre, y el Master también puede revelarla monstruo por monstruo (fase 1). |
| Estados de un monstruo visible | ✅ | ✅ (en la mesa se anuncian igual) |
| Ataques y rasgos de un monstruo | ✅ | ❌ (fase 2: el Master puede revelar campos sueltos) |
| Turno de un monstruo oculto | nombre real | "Turno de los enemigos" |
| Eventos en el registro | texto completo | versión pública: sin PV exactos de monstruos y sin eventos de ocultos. Un evento ocurrido mientras su combatiente estaba oculto **no aparece nunca**, ni siquiera después de revelarlo: la función que lo escribe no le pone texto público. |

Esto **se aplica en el servidor**: los datos ocultos nunca llegan al dispositivo del jugador (§10.3).

Un encuentro **preparado** es invisible para los jugadores: su vista y su registro vienen vacíos, y prepararlo no escribe eventos. Los eventos empiezan al iniciar el combate.

---

## 8. Tokens

Se aplica tal como está en `DISENO.md` §15:
- **Galería de héroes** (12 retratos) para los jugadores.
- **Galería completa** (20 retratos) para los monstruos del Master.
- 6 colores de fondo.
- Imagen subida: PNG, JPG o WEBP, de hasta 5 MB y como mínimo 128×128. Se recorta en círculo y se guarda a 512×512 (en el prototipo era 256).
- Las imágenes se guardan en un almacenamiento privado de la campaña (§12).

---

## 9. Contenido

### 9.1 SRD 5.2.1
- Se importan como datos semilla:
  - los **estados**;
  - los **conjuros** del SRD 5.2.1, con nivel, escuela, tiempo, alcance, componentes, duración, concentración, cómo se resuelven, daño y escalado, y descripción;
  - los **monstruos** del SRD 5.2.1, con CA, PV, velocidad, características, resistencias e inmunidades, acciones y VD.
- **Licencia CC BY 4.0.** Es obligatorio incluir esta declaración, tal cual, en "Acerca de", en la ficha de la tienda de apps y en cualquier material publicado. Es el texto oficial del PDF de cada idioma.
  - **Español** (versión principal de la app): *Esta obra incluye material procedente del documento de referencia del sistema 5.2.1 ("SRD 5.2.1") de Wizards of the Coast LLC, disponible en https://www.dndbeyond.com/srd. La licencia sobre el SRD 5.2.1 se concede de acuerdo con la licencia internacional de atribución/reconocimiento 4.0 de Creative Commons, disponible en https://creativecommons.org/licenses/by/4.0/legalcode.*
  - **Inglés** (si hay interfaz en inglés): *This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.*
  - Wizards pide **no añadir ninguna otra atribución** a Wizards, su empresa matriz o sus filiales.
- **Idioma:** se usa el **SRD 5.2.1 oficial en español**, publicado por Wizards el 8 de diciembre de 2025 (`SP_SRD_CC_v5.2.1.pdf`, en la sección "Localized SRD Downloads" de dndbeyond.com/srd). Los nombres de estados, conjuros y monstruos siguen esa traducción. El SRD en inglés sirve como respaldo para identificar cada elemento entre idiomas (campo `name_en`).
- Todo elemento del SRD lleva la etiqueta **"SRD 5.2.1"**.

### 9.2 Contenido propio
- **Hechizo propio:**
  - Campos: nombre, nombre en inglés (opcional), nivel (truco a 9), escuela, tiempo de lanzamiento, alcance, componentes, duración, concentración y cómo se resuelve (ataque, salvación de X, impacto automático o ninguna).
  - También: dados y tipo de daño, escalado por nivel superior y descripción.
  - Lleva la etiqueta **"Propio"**.
- **Monstruo propio:** los mismos campos que un monstruo del SRD. Se puede duplicar uno del SRD para editarlo.
- El contenido propio pertenece a su autor y se puede compartir con una campaña (fase 2).
- **No se incluye ni se sugiere** contenido protegido fuera del SRD.

### 9.3 Términos del juego: español o inglés
Para quien tiene el manual en inglés. **Regla principal: ninguna pantalla mezcla idiomas.** Con Inglés, las pantallas del juego (hoja y editor de personaje, combate, catálogo, bestiario y encuentros) salen enteras en inglés, botones incluidos. Las pantallas de la app (acceso, Inicio, Ajustes, campañas y lobby) siguen en español, salvo los términos del juego que muestren, que van en frases enteras.

- **Ajuste por dispositivo** ("Términos del juego": Español, por defecto, o Inglés), en Ajustes. No se guarda en el servidor: en la misma mesa cada persona ve los suyos.
- **En inglés:** siglas (PV → HP, CA → AC, CD → DC, VD → CR, FUE… → STR…), características, habilidades, especies, clases, escuelas, tipos de daño, estados, etiquetas de la hoja, de las fichas y del combate (Initiative, Speed, Cantrip, Level 1, Range…), descripciones del SRD y registro de combate.
- **Únicas excepciones en español dentro de una pantalla del juego:** lo escrito a mano, el segundo nombre de la jerarquía y los errores que redacta el servidor.
- **Dos nombres, según la jerarquía:** conjuros, monstruos y estados del SRD muestran como principal el nombre del idioma elegido y el otro debajo, más pequeño; al cambiar el ajuste se invierten. Donde no caben dos líneas (tira de iniciativa, chips, selectores, frases) va solo el principal. Se buscan por cualquiera de los dos.
- **Monstruos en combate:** el combatiente guarda sus dos nombres con la misma letra ("Guerrero goblin A" / "Goblin Warrior A"). **Si el Master le cambia el nombre, se borra el otro**: el subtítulo no puede revelar a los jugadores qué es.
- **Registro de combate:** cada suceso se guarda redactado en los dos idiomas, con las mismas reglas de ocultación (§7) en ambos. Los sucesos anteriores a este cambio solo existen en español.
- **Textos del SRD en inglés:** proceden del SRD 5.2.1 oficial en inglés, sin traducir ni convertir (usa pies, no metros). Van en una tabla aparte y solo se leen al abrir un elemento. Con textos en inglés en la app, "Acerca de" incluye también la atribución oficial en inglés (§9.1).
- **Copias de monstruos:** un texto que el Master editó se muestra como lo escribió; el inglés solo sustituye a los textos que siguen iguales al original.
- **Hechizo propio:** nombre y, opcional, "Nombre en inglés". Lo escrito a mano se muestra tal cual, sin traducir.
- **Lo guardado no cambia:** especies, clases y tipos de daño se guardan en español; el inglés es solo presentación.

### 9.4 Distancias en pies
La mesa juega con casillas de 5 pies. **Toda distancia del juego se muestra en pies, en los dos idiomas** ("30 pies", "30 ft."): velocidad, alcances, áreas y textos del SRD.

- El SRD en español viene en metros. Se convierte **al mostrarlo**, con la equivalencia del propio manual: 1,5 m = 5 pies, 1,5 km = 1 milla, 2,5 cm = 1 pulgada. Pesos y volúmenes no cambian.
- El texto guardado no se modifica. Una comprobación automática compara cada distancia convertida con la del SRD oficial en inglés.
- La velocidad del personaje se escribe en pies, en múltiplos de 5, y se sigue guardando en metros, así los personajes ya creados no cambian.
- "Acerca de" indica que las distancias del texto en español se han convertido a pies (la licencia CC BY exige señalar los cambios). La atribución oficial queda literal.

### 9.5 Modo guía
Para quien juega por primera vez: la app explica qué se puede hacer y qué significa cada término, sin estorbar a quien ya sabe.

- **Ajuste por dispositivo** "Modo guía", en Ajustes, **activado por defecto**. No se guarda en el servidor. Con él apagado, las pantallas quedan exactamente como sin guía. No se ve en las pantallas del Master.
- **Textos:** en `src/content/guide.ts`, de redacción propia, en los dos idiomas (§9.3). La guía solo explica: **no bloquea, no cuenta acciones gastadas y no cambia ninguna regla**.
- **Tarjeta de guía** en la vista del jugador en combate, encima de las pestañas:
  - **En tu turno:** el título pasa a ser "Es tu turno. Puedes:" y debajo van tres líneas: Moverte (con la velocidad del personaje, en pies), Una acción y Una acción adicional ("si algo te la da"). Después, "Ver acciones" y "Glosario" en la misma fila. "Ver acciones" abre la lista de acciones posibles.
  - Con un estado que deja la velocidad a 0 (Agarrado o Apresado), en lugar de la distancia dice "ahora no: tu velocidad es 0.".
  - **Compacta:** plegada la lista de acciones, no ocupa más de 200 px de alto a 360 px de ancho en ningún estado. Por eso sus líneas no llevan "?": los términos están en el glosario.
  - **Fuera de tu turno:** una línea: con la reacción disponible, que puede usarla si ocurre algo; con la reacción gastada, que vuelve al empezar su turno.
  - **Con 0 PV:** explica las salvaciones contra muerte. Si está estable o muerto, una línea que lo diga.
  - **Con un estado que incluye Incapacitado:** que no puede hacer acciones ni reacciones; no se muestra la lista de acciones.
  - **Fase de iniciativa:** qué es la iniciativa.
  - Se pliega con un toque a una sola línea ("Guía") y recuerda si estaba plegada en ese dispositivo.
- **Términos con ayuda:** junto a CA, Iniciativa, CD y PV en la cabecera; Competencia, características, Salvaciones y Habilidades en la Hoja; espacios de conjuro en Hechizos; ventaja y objetivo (CA) en el diálogo de dados; y Competencia, Pericia, bono de ataque y dados de daño en el editor de personaje. Un botón "?" abre la explicación. **Nunca se cambia lo que hace un control existente** (el chip de Reacción sigue gastándola).
- **Glosario** completo, con buscador, desde la tarjeta de guía y desde Ajustes.

---

## 10. Arquitectura técnica

### 10.1 Plataforma
- **Web app instalable (PWA):** React 19, TypeScript, Vite, React Router y Zustand para el estado local.
- Estilos: CSS Modules o vanilla-extract con los tokens de `DISENO.md`.
- Debe funcionar en **Safari iOS 17+, Chrome Android 12+** y en los navegadores de escritorio actuales.
- Fase 3: app nativa empaquetando la PWA con **Capacitor** para iOS y Android, con notificaciones push de "Tu turno".

### 10.2 Backend: Convex
- **Convex** es la base de datos y el servidor: tablas tipadas (`convex/schema.ts`) y funciones en TypeScript que se ejecutan en el servidor.
  - **Queries:** solo leen. Son reactivas: el cliente se suscribe con `useQuery` y recibe los cambios en vivo, sin canales ni reconexión manual.
  - **Mutations:** escriben. Cada una es **una transacción** serializable; si falla, no cambia nada.
  - **Actions:** solo para lo que sale de Convex (por ejemplo, importar el SRD desde un archivo).
- **Auth:** Convex Auth con Google en producción. El enlace mágico existe solo en el despliegue local (desarrollo y pruebas): no envía correos, escribe el enlace en los logs. Apple se añade en la fase 3, con la app nativa.
- **Archivos:** el almacenamiento de archivos de Convex para los tokens subidos (§12).
- **Entornos:** desarrollo con `npx convex dev` (despliegue local o de desarrollo) y un despliegue de producción aparte.

### 10.3 Modelo de sincronización
- **El servidor manda.** Cada acción de juego es una **mutation** de Convex (por ejemplo `combat.applyDamage`, `combat.nextTurn`, `combat.addCondition`, `combat.castSpell`, `combat.undo`). Cada una:
  1. comprueba quién llama (`ctx.auth`) y sus permisos (§2);
  2. aplica las reglas (§6) con funciones puras del módulo `convex/rules/`, que no tocan la base de datos y se prueban aparte;
  3. escribe los cambios y un `event` con su texto público, su texto privado y su **inverso** (para Deshacer), todo en la misma transacción;
  4. incrementa `encounter.version`.
- **Lo que ve cada uno se decide en el servidor:**
  - El jugador usa queries propias (`combat.playerView`, `combat.playerLog`) que devuelven solo lo que puede ver (§7): sin monstruos ocultos, sin PV exactos ni CA oculta de monstruos, y con el texto público de los eventos.
  - El Master usa `combat.masterView`, que comprueba que es el Master de la campaña.
  - **Ninguna query devuelve documentos crudos de la base de datos a un jugador.** Cada respuesta se construye campo a campo. Así se garantiza la información oculta, y tiene sus propios tests.
- **Tiempo real y reconexión:** los resuelven las queries reactivas de Convex. Al reconectar, el cliente recibe el estado actual sin hacer nada.
- **Interfaz optimista:** solo en acciones propias, con las actualizaciones optimistas de Convex; si la mutation falla, se revierte.
- **Concurrencia:** `combat.nextTurn` recibe el combatiente que el cliente cree que está en su turno. Si ya no lo está, no hace nada. Así dos toques casi simultáneos no pasan el turno dos veces.

### 10.4 Tiradas
- Las tiradas digitales las genera el servidor, dentro de la mutation que las usa, con el generador aleatorio del entorno de Convex. El cliente nunca genera una tirada digital.
- Las tiradas físicas se registran con `source: "physical"` y el valor que escribió el usuario.

### 10.5 Rendimiento
- Pasar turno o aplicar daño se ve en los demás dispositivos en **menos de 500 ms (p95)** con la red de un hogar.
- Carga inicial de la PWA: menos de 2,5 s en un 4G medio. El bundle inicial pesa menos de 250 KB gzip.

---

## 11. Modelo de datos (resumen)

Tablas de Convex (`convex/schema.ts`). Cada documento tiene `_id` y `_creationTime`; las referencias son `Id<"tabla">`. Cada consulta frecuente tiene su índice (por ejemplo `combatants.by_encounter`, `events.by_encounter`, `campaignMembers.by_user`).

```
users                (lo gestiona Convex Auth) + profiles(userId, displayName)
characters           (ownerId, name, species, classes[], level, abilities{}, saveProfs[],
                      skillProfs{}, hpMax, hp, hpTemp, ac, speed, initMod, hitDice{},
                      deathSaves{}, spellAbility, slots{}, features, token{})
characterAttacks     (characterId, name, bonus, damage, damageType, note, sort)
characterSpells      (characterId, spellId?, customSpellId?, prepared)
spellsSrd            (nameEs, nameEn, level, school, time, range, components, duration,
                      concentration, resolution, saveAbility?, damage?, damageType?, scaling?, description)
spellsCustom         (ownerId, ...mismos campos..., sharedCampaignId?)
monsters             (ownerId?, source: "srd"|"custom", name, type, cr, ac, hp, speed,
                      abilities{}, resist[], vuln[], immune[], condImmune[], actions[], token{})
campaigns            (masterId, name, image?, showMonsterAc: boolean)
campaignMembers      (campaignId, userId, role: "master"|"player")
campaignCharacters   (campaignId, characterId)
sessions             (campaignId, code, status: "open"|"closed", openedAt, closedAt?)
sessionPlayers       (sessionId, userId, characterId, lastSeen)
encounters           (campaignId, sessionId?, name, status: "prepared"|"active"|"ended",
                      round, currentCombatantId?, version)
combatants           (encounterId, kind: "pc"|"monster", characterId?, monsterId?, name,
                      initiative, initMod, hp, hpMax, hpTemp, ac, acRevealed, hidden, defeated,
                      concentration?, deathSaves{}, token{}, sortOverride?)
combatantConditions  (combatantId, conditionKey, custom?, level?, duration{},
                      sourceCombatantId?, createdEventId)
events               (encounterId, sessionId, actorUserId, type, payload{},
                      publicText?, privateText, inverse{}, undoneBy?, version)
```

- `token{}` es `{ kind: "pool", key, color }` o `{ kind: "upload", storageId }` (§8).
- `characters` lleva además `status: "draft" | "complete"` y `editorStep` (1–8, el paso donde se reanuda el editor). La velocidad es un número en metros.
- Al editar totales (espacios de conjuro, dados de golpe), los usados se conservan, limitados al nuevo total.
- La conexión de un jugador se deriva de `sessionPlayers.lastSeen` (latido cada 20 s; conectado si se vio hace menos de 45 s, calculado en el cliente); no hay un campo `connected`. La del Master, de `sessions.masterLastSeen`.
- `campaigns.inviteCode` (8 caracteres, único) guarda el código de invitación.
- `monsters.basedOnSrdKey` marca las copias de un monstruo del SRD. El bestiario es de cada usuario y sirve para todas sus campañas; las copias del SRD cuentan para el límite de 200.

---

## 12. Privacidad y seguridad
- Los tokens subidos y las imágenes de campaña solo se entregan a miembros de esa campaña: la URL del archivo solo la devuelve una query que comprueba la pertenencia. Las URLs de archivos de Convex no caducan pero no se pueden adivinar; para un proyecto personal es aceptable. Si un token se reemplaza, el archivo anterior se borra. No se comprueba quién subió un archivo al asignarlo como token, porque su identificador no se puede adivinar. Los archivos subidos que nunca se asignan se limpian con una tarea periódica en la fase 2.
- Los metadatos EXIF se eliminan al procesar la imagen.
- No se piden datos personales más allá del correo y el nombre visible.
- El usuario puede borrar su cuenta y todo su contenido desde Ajustes. Los eventos que ese usuario dejó en campañas de otros Masters se conservan como historial de la campaña.
- La app no envía correos: en producción el acceso es con Google, y el enlace mágico solo funciona en local.
- Los permisos están probados con tests automáticos (`convex-test`): un jugador **no puede** leer monstruos ocultos, PV exactos ni la CA oculta, ni modificar lo que no le corresponde, aunque llame directamente a las funciones de Convex.

---

## 13. Pantallas (inventario)
1. **Acceso:** entrar o registrarse.
2. **Inicio:** mis personajes, mis campañas y un botón "Unirse a una sesión" con código o QR.
3. **Editor de personaje:** por pasos (§4.2).
4. **Campaña:**
   - Master: invitación (código, copiar enlace, generar código nuevo), miembros (con "Quitar"), personajes vinculados, bestiario, encuentros preparados, "Abrir sesión" o "Ir a la sesión", y ajustes (nombre, imagen, "Mostrar CA de monstruos", borrar campaña).
   - Jugador: sus personajes vinculados (vincular y desvincular), los personajes de los demás (información pública), "Entrar a la sesión" si hay una abierta y "Salir de la campaña".
   - Al quitar a un miembro, o si se va, se desvinculan sus personajes y sale de la sesión abierta; el historial de sesiones cerradas se conserva.
5. **Lobby de sesión:** código, QR y quién está conectado.
6. **Combate, vista Master:** como el prototipo, más la ventaja o desventaja, los PV temporales, las salvaciones contra muerte, el reordenado por arrastre y "Terminar combate".
7. **Combate, vista jugador:** como el prototipo, más la pestaña Hoja y el panel de salvaciones contra muerte.
8. **Pantalla compartida** (fase 2): una vista de solo lectura para TV o laptop en la mesa, con la iniciativa grande, la ronda y los sucesos públicos.
9. **Inventario y botín** (fase 2).
10. **Ajustes:** perfil, términos del juego (§9.3), modo guía y glosario (§9.5), vibración y sonido, "Acerca de" con la atribución del SRD, y borrar la cuenta.

---

## 14. Fases y criterios de aceptación

### Fase 1, MVP: "jugar un combate completo"
Incluye:
- **Cuentas y personajes:** cuentas, editor de personaje (§4.2), tokens (galería y subida) y catálogo SRD de estados y conjuros.
- **Campañas y sesiones:** campañas con invitación, sesiones con código o QR y lobby.
- **Combate:**
  - bestiario: propio e importación SRD de monstruos;
  - encuentros;
  - combate completo con las reglas §6.1 a §6.7 y §6.9;
  - información oculta (§7) aplicada en el servidor;
  - registro con Deshacer.

**Aceptación:**
- Un Master y 4 jugadores en 5 dispositivos distintos juegan un combate de 3 rondas contra 4 goblins y un ogro oculto que aparece en la ronda 2. Deben cumplirse todas estas condiciones:
  - todos ven el turno correcto en menos de 500 ms;
  - ningún jugador ve el ogro antes de revelarlo, ni siquiera inspeccionando la red;
  - las tiradas físicas y las digitales funcionan;
  - un PJ cae a 0 PV, hace salvaciones contra muerte y lo curan;
  - una concentración se rompe por daño;
  - Deshacer revierte un daño mal aplicado.
- Si un jugador cierra la app y vuelve, ve el estado correcto.
- Hay tests automáticos de las reglas de §6 (unitarios en `convex/rules/`) y de los permisos e información oculta (con `convex-test`).

### Fase 2: "toda la sesión"
- Inventario y botín: el Master crea objetos y los reparte; el jugador ve su inventario.
- Descansos corto y largo, con Cansancio (§6.13, hecho). Contadores de rasgos por descanso (§6.14).
- Asistente de creación de personaje con especies y clases del SRD.
- Pantalla compartida.
- Contenido propio compartido con la campaña.
- El Master puede revelar campos sueltos de un monstruo.

### Fase 3: "app nativa"
- Capacitor en iOS y Android, notificaciones push de "Tu turno" y modo sin conexión de solo lectura.

---

## 15. Decisiones del dueño del producto (5 de diciembre de 2026)
1. **Nombre:** **MasterMax**, escrito así en el logotipo y en la interfaz. Como el proyecto es personal, no se comprueba por ahora la disponibilidad del nombre ni del dominio. No puede incluir marcas registradas.
2. **Contenido SRD:** se usa la traducción oficial al español del SRD 5.2.1 (§9.1).
3. **Monetización:** por ahora es un **proyecto personal y gratuito**. No hay pagos ni planes. Los límites (punto 4) existen para contener el coste del servidor.
4. **Límites por campaña:**
   - **6 jugadores**;
   - **25 combatientes** por encuentro;
   - 200 monstruos en el bestiario;
   - tokens de hasta 5 MB.

   Se validan en el servidor, y la interfaz avisa antes de llegar al límite.
5. **CA de los monstruos:** **oculta por defecto**. Hay un ajuste de campaña para mostrarla siempre, y el Master puede revelarla monstruo por monstruo. Entra en la fase 1.
6. **Backend (10 de diciembre de 2026):** **Convex** en lugar de Supabase. Motivo: el motor de combate y los permisos quedan en TypeScript, más fáciles de escribir, probar y revisar; el tiempo real viene incluido; no hace falta Docker. Ambos tienen plan gratuito suficiente.

## 16. Forma de trabajo
- **Responsable de diseño (Opus):**
  - mantiene este documento y `DISENO.md`;
  - divide cada fase en tareas con criterios de aceptación;
  - revisa cada entrega en el navegador y con los tests antes de darla por buena.
- **Implementación (Sonnet):**
  - trabaja tarea por tarea en ramas separadas;
  - no cambia reglas ni diseño por su cuenta: si encuentra un hueco, lo reporta;
  - entrega con tests y con la lista de lo que no pudo verificar.
- **Hecho significa:**
  - cumple los criterios de aceptación;
  - no se desborda en horizontal entre 360 y 1440 px;
  - no hay errores en consola;
  - los tests están en verde;
  - se respetan los permisos de §2 y la información oculta de §7, comprobado contra las funciones de Convex, no solo en la interfaz.
