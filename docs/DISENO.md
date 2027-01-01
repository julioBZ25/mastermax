# MasterMax — Design spec v4 ("RPG HUD")

Owner of this spec: design lead (Opus). Implementer: Sonnet agent.
Target file: `index.html` (single file, inline CSS + JS, Google Fonts allowed).

## 0. Why this version
The user rejected three looks:
- v1 plain light UI: "muy básico".
- v2 dark with gradients and glows: "se ve IA-generado".
- v3 parchment, heraldry and manuscript ornaments: "plano, poco épico, recargado; no me gustan los colores ni la tipografía".

What they asked for: the feel of a modern RPG videogame interface (genre reference: party portraits, HUD bars, ability hotbars, metal-and-stone frames, dark atmospheric scene). It must be an ORIGINAL design. Do not copy any specific game's UI, art, logos or names.

Principles, in order:
1. **Epic through atmosphere and portraits, not ornaments.** One illustrated background scene, character portraits, life bars that look like game bars. No decorative rules, no flourishes, no double borders everywhere.
2. **Less text, more icons.** Numbers big, labels short. A player at the table must read state in one glance.
3. **Two fonts only.** No parchment, no blackletter, no Roman numerals.
4. **Restraint with glow.** Glow is allowed only on (a) the creature whose turn it is, (b) available spell slot gems, (c) the dice result. Nothing else glows.

## 1. Design tokens (CSS custom properties)
```
--void:#0b0c0f      page base
--stone-1:#16171c   panel fill
--stone-2:#1e2027   raised / inputs
--stone-3:#292c34   hover
--edge:#3a3d46      panel outer edge
--bronze:#b58a4c  --bronze-hi:#e5c78f  --bronze-lo:#6b4e26
--text:#ece6da  --text-2:#a49d92  --text-3:#6f6a63
--hp:#c92f38  --hp-hi:#ff6f60  --hp-lo:#5e0d14
--heal:#3fbf7f
--mana:#3b7bff  --mana-hi:#9cc0ff
--ally:#5fb0e6   (party portrait rim)
--foe:#e0503f    (monster portrait rim)
```
Fixed dark theme (`color-scheme:dark`), the page is one visual world. Body background is `--void` plus the scene (section 3).

Fonts (Google Fonts):
- **Marcellus SC**: page title, creature names, round number, End Turn button, modal title. Nothing else.
- **Barlow** 400/500/600 for all UI text; **Barlow Condensed** 600/700 for every number (HP, AC, initiative, bonuses, dice results), with `font-variant-numeric: tabular-nums`.
Sizes: 13 (minimum, meta), 15 (body UI), 18 (names in lists), 26–32 (panel titles), 40–56 (hero numbers).

## 2. Frame component `.frame` (only 3–4 per screen)
Panels look like dark stone with a thin forged-metal edge:
```
background: linear-gradient(180deg,#1a1b21,#131419);
border:1px solid #000;
border-radius:10px;
box-shadow: inset 0 1px 0 rgba(255,255,255,.07), inset 0 0 0 1px rgba(255,255,255,.03),
            0 0 0 1px var(--edge), 0 0 0 2px #07080a, 0 0 0 3px var(--bronze-lo),
            0 24px 48px -16px rgba(0,0,0,.7);
```
Add a subtle noise texture (feTurbulence data-URI, alpha ≤ .05) to panels.
Corner pieces: small bronze L-brackets (14px, 2px thick, with a 4px diamond at the corner) on the 4 corners of the **main** panels only (Master inspect panel, phone screen frame is excluded, dice modal). Use a ::before with 4 positioned background SVGs. Keep them *inside* the panel box (no negative insets), so they never cause overflow.

## 3. Background scene (full-bleed, fixed, behind everything)
A fixed `div.scene` (`position:fixed; inset:0; z-index:-1; pointer-events:none`) holding an SVG with `preserveAspectRatio="xMidYMax slice"`:
- Far wall: vertical gradient `#17141c` → `#0b0c0f`.
- 3 large stone arches (dungeon colonnade) as dark silhouettes `#0f1014` with a faint top-left rim light `rgba(255,170,100,.08)`; arches frame the content, centered on the bottom.
- Two torch light pools: radial gradients `#ff8a3d` at opacity .16, top-left and top-right.
- Floor fog: bottom band, `linear-gradient(transparent, rgba(130,140,160,.07))`.
- **Embers** (the only ambient animation): 24 small circles (1.5–3px, `#ffb36b`), spawned at the bottom with random x, rising with CSS `@keyframes` (translateY to -110vh, slight sideways drift, fade out), durations 9–18s, random delays. Under `prefers-reduced-motion: reduce`, no embers.
Content must stay readable: panels are opaque.

## 4. Portraits (the hero of the design)
`portrait(c, size)` returns an inline SVG, circular, used everywhere a creature appears.
- Circle background: radial gradient. Ally `#21445e → #0b1520`; foe `#52141c → #14060a`; hidden monster `#2a2a2a → #0b0b0b` + desaturated.
- A **bust silhouette** in `#090a0d`, filling the lower 75% of the circle, with a **rim light** stroke (1.5px, ally `--ally` / foe `--foe`) on the upper-left contour only, plus 1–2 glowing details:
  - `mage` (Lyra): elf with a hood, a long pointed ear sticking out of the hood, a staff rising on the right ending in a glowing orb (`--mana-hi`, small blur).
  - `fighter` (Thorek): dwarf, round helmet with two short horns, a wide braided beard to the bottom edge. No eyes.
  - `rogue` (Mira): deep hood, face covered by a mask up to the nose, two thin bright eye slivers (`#e5c78f`).
  - `goblin`: big bald head, two very long horizontal pointed ears, two yellow glowing eyes `#ffd84a`, small fangs.
  - `ogre`: huge head, small eyes (red `#ff5a3c`), two tusks (off-white).
  - `wolf`: wolf head in 3/4, tall ears, yellow eyes.
  - `skull` (skeleton): skull and shoulders, blue glowing eye sockets `#7fd1ff`.
  - `beast` (custom monsters): horned head, two orange eyes.
- Frame: outer ring 3px with a bronze linear gradient (`--bronze-hi` → `--bronze-lo`), then 1px `#000`.
- Defeated monsters: grayscale + a small skull badge at the bottom right.
- Current turn: the ring becomes `--bronze-hi`, with `box-shadow`/drop-shadow glow `0 0 14px rgba(229,199,143,.6)`.
Portraits must look good from 32px to 120px; keep shapes bold and simple.

## 5. Life bar `.hpbar`
- Track: 10px tall (14px in hero panels), radius 3px, `#14080a`, inset shadow `inset 0 1px 2px rgba(0,0,0,.8)`, 1px border `#000`, outer 1px `rgba(255,255,255,.06)`.
- Fill: `linear-gradient(180deg, var(--hp-hi), var(--hp) 45%, var(--hp-lo))`, a 1px top highlight `rgba(255,255,255,.35)`, and `transition: width .45s ease`.
- When the bar is 14px or taller, the value goes centered inside it (e.g. `19 / 27`), Barlow Condensed 700, white with a dark text-shadow.
- Hidden information: on the **player** side, monster bars are quantized: Ileso 100%, Herido 70%, Ensangrentado 35%, Derrotado 0, with the status word instead of numbers. The Master always sees exact values.

## 6. Icons
One inline SVG sprite (`<symbol>`), viewBox 24, stroke `currentColor` 1.8, round caps/joins, no fills except where noted:
sword, dagger, axe, bow, claw (bite/claw attacks), club, shield (AC), heart (HP), hourglass (initiative), flame, snowflake, star4 (force/magic missile), web, ward (magic shield), eye-off (hidden), skull (defeated), plus, undo, chevron-down, d20 (small).
Pick an attack's icon from its name: /arco/ → bow, /daga|estoque/ → dagger, /hacha/ → axe, /clava/ → club, /mordisco|garra/ → claw, else sword. Spell icon by damage type: fuego → flame, frío → snowflake, fuerza → star4; spells with no damage: name contains "Escudo" → ward, "Telaraña" → web, otherwise star4.

## 7. Master screen (laptop/tablet)
Use a container query on the Master area. Layout, top to bottom:
**A. Turn bar** (one `.frame`, full width): 
- Left: round medallion: 60px circle, stone with a bronze ring, small label "Ronda" (13px) above a big number (Marcellus 28px).
- Center: **initiative strip**: horizontal row in turn order. Each item: portrait 56px, the current one 72px with the chevron icon above it in `--bronze-hi`; under it the first name (13px, ellipsis, max 84px) and a 4px HP bar. Hidden monsters: 40% opacity + eye-off badge. Click selects the creature for inspection. If it does not fit: `overflow-x:auto` with scroll-snap, inside the frame only.
- Right: buttons "Deshacer" (icon button, ghost) and **"Siguiente turno"** (primary, see 10).
**B. Two columns** (`minmax(0,1.35fr) minmax(0,1fr)`; one column under 760px container width):
- **Inspect panel** (`.frame` + corner pieces):
  - Header: portrait 96px; to its right the name (Marcellus 30px), sub (`--text-2`, 15px), and a stat row: shield + AC, hourglass + initiative, each icon 18px `--bronze` and number in Barlow Condensed 700 26px.
  - Life: 14px HP bar with the value inside; under it a row: number input (100px) + "Daño" (danger) + "Curar" (heal) buttons.
  - Estados: condition pills (see 9), each with × on the Master. Add row: select + rounds input + "Añadir".
  - Concentration (if any): a mana-colored pill "Concentrado: X" + "Romper" ghost button.
  - **Hotbar of attacks**: square slots 72×72 (stone-2, 1px edge, radius 8): icon 28px centered, attack bonus top-left (Barlow Condensed 700 14px, bronze), damage dice bottom (13px, text-2); the attack name goes below the slot (13px). Click rolls. Hover: border `--bronze`.
  - Monster-only controls: two ghost buttons with icons, "Revelar a los jugadores" / "Ocultar a los jugadores" and "Quitar".
- **Right column**: two `.frame` panels stacked:
  - **Bestiario**: grid of 2 columns: portrait 48 + name (Barlow 600 15px) + "CA 15 · 7 PV" (13px text-2) + a square "+" icon button (40px) to add to combat. Below, a collapsible "Crear monstruo" form (fields stay as they are).
  - **Registro de combate**: compact list (14px), each line with a small round tag "R2" (Barlow Condensed, stone-3 background) then the text; max-height 280px, scroll.

## 8. Phone (player)
Device frame stays (dark bezel, rounded 50px, island). Inside: screen background `#0f1014` with a very soft top glow in the ally color (`radial-gradient(… rgba(95,176,230,.12) …)`).
Top to bottom:
1. Status bar (time, island, "R2").
2. **Turn banner**, full width minus 12px margins, 44px tall, radius 8:
   - your turn: bronze gradient background (`--bronze-hi` → `--bronze`), dark text "Tu turno", plus a soft one-time pulse animation when it appears.
   - you are next: stone-2 with a bronze 1px border, text "Vas después".
   - otherwise: text-2 on stone-1, "Turno de Goblin A" (or "Turno de los enemigos" if hidden).
3. **Mini initiative strip**: 34px portraits horizontally (current with bronze ring), only visible creatures.
4. **Hero**: left the portrait 92px with the name (Marcellus 22px) and sub (13px) below it; right an **HP orb** 132px: a glass sphere with a bronze rim (3px), dark inside, red liquid filling from the bottom to the HP percentage (clipPath rect + a gentle static wave path on top), a white elliptical glass highlight top-left at .18 opacity; the number in the center (Barlow Condensed 700 44px) with "/ 27" smaller under it. Under the hero, a stat row: AC (shield), initiative (hourglass) and, for casters, spell save DC (star4, mana color).
5. HP control row (input + Daño + Curar).
6. Conditions (if any): pills, and under each a one-line description (13px text-2).
7. **Segmented control**: Acciones | Hechizos | Mesa. Stone-2 track; the active one has `--text` with a 2px bronze bottom bar; the others `--text-2`.
8. Content:
   - **Acciones**: grid of 3 ability tiles (square, min 92px): icon 30px, bonus badge top-left, name below (13px), damage (13px text-2). Tap rolls. A note (e.g. sneak attack) appears as small text under the grid.
   - **Hechizos**: first a slots row per level: label "Nv 1" then **mana gems** (diamond 16px; available = `--mana` with an inner highlight and a small glow; used = dark with a 1px `--mana` outline, no glow; tapping toggles as now). Then a 2-column grid of spell tiles: icon 26px, level gem badge top-right (diamond with the number, "T" for cantrip), name (Barlow 600 14px, 2 lines max), damage + type (13px text-2), a tiny tag "SRD" or "Propio" bottom-left. **Tap opens a bottom sheet** inside the phone screen (absolute, slides up, dark stone, radius 16 top) with: name, level/school/time/range/duration/concentration, how it resolves (attack / save X CD / auto), damage, full description, origin tag, and a primary "Lanzar" button + "Cerrar". The last tile is "+ Hechizo propio", which opens the custom spell form in the same bottom sheet (same field ids and validation as today).
   - **Mesa**: initiative list (portrait 32 + name + HP for allies / status word for monsters; current row highlighted with a bronze left border inside the row is NOT allowed — use a stone-3 background and a bronze ring on the portrait), then "Últimos sucesos" (6 entries, player-safe text only).
9. **End Turn**: sticky bottom, full width, 58px, radius 10. Active: bronze gradient, Marcellus 22px "Terminar turno", dark text, inset top highlight. Disabled: stone-2, text-3, "Esperando a Thorek".

## 9. Shared controls
- **Buttons**: radius 8, min-height 44, Barlow 600 15px.
  - primary: bronze gradient `--bronze-hi`→`--bronze`, text `#1a1206`, inset highlight, 1px `#000` border.
  - ghost: stone-2, 1px `--edge` border, text `--text`; hover stone-3.
  - danger text `#ff8a80` with `rgba(201,47,56,.5)` border; heal text `#7fe0ae` with `rgba(63,191,127,.5)` border.
  - icon buttons: 40–44px square.
- **Inputs/selects**: stone-2, 1px `--edge`, radius 8, 16px text, focus ring 2px `--bronze-hi`.
- **Reaction chip**: same shape as the condition pill, 44px tap height. Available: 1px `--bronze` border, `--text`, "Reacción disponible". Used: 1px `--edge` border, `--text-3`, "Reacción usada". Player: in the header next to the conditions. Master: in the inspect panel (toggles). On the Master's turn strip, only a USED reaction shows, as a small badge on the portrait with an accessible name.
- **Guide card** (§9.5 of the spec): stone-1, 1px `--edge`, radius 10, padding 12px, 15px text. Title row 44px with a chevron (`aria-expanded`). Options are a plain list: bold name + text-2 explanation. No glow, no bronze fill: it must never compete with "Terminar turno".
- **Help mark "?"**: 20px circle, 1px `--edge`, text-2, inside a 44×44px hit area that does not move the layout (negative margins). Accessible name "Qué es CA". It opens a bottom sheet (same pattern as the spell sheet) with the term, the text and the example in text-2.
- **Condition pill**: stone-2, 1px `rgba(224,80,63,.55)`, text `#ffb4a8`, 13px Barlow 600; the remaining rounds in a small circle badge (Barlow Condensed, `--hp` background, white). The concentration pill uses mana colors.
- **Toast**: top-center (not bottom), stone-1, 1px bronze border, Barlow 600 15px, slides down 200ms; auto-hide 3.5s.
- Focus visible everywhere: 2px `--bronze-hi` outline, offset 2px.

## 10. Dice modal
- Backdrop `rgba(5,5,8,.75)`.
- `.frame` dialog, width `min(440px, 100%)`. **Keep the scroll structure: the outer frame never scrolls; an inner `.dlg-in` has `max-height:calc(92vh - 24px); overflow-y:auto; overflow-x:hidden`.** No horizontal overflow at 360px.
- Title: actor name (13px text-2) + action name (Marcellus 26px).
- **d20**: 140px, an icosahedron drawn as faceted metal: hexagon outline, central triangle and the 9 visible facets filled in 4 tones (`#d8b67a`, `#a7834c`, `#6e5430`, `#3d2e19`) as if lit from the top-left; 1px dark edges `#1a1206`; the number in the center triangle in Barlow Condensed 700, `#1a1206`. Before rolling it shows "?". Roll animation: tumble 0.7s (rotate + scale from .5); reduced motion: none. On a natural 20: the number turns white, the die gets the only modal glow (`drop-shadow 0 0 18px rgba(229,199,143,.8)`) and the text "¡Crítico!"; on a natural 1: "Pifia" in `--hp-hi`.
- Under the die, result lines: "Ataque **21**" (number Barlow Condensed 700 22px) with the breakdown in text-2 (16 + 5 · dado de la app).
- Choice: two side-by-side cards (one column under 400px): "Tirar en la app" (primary button) | "Mi dado físico" (input + ghost button "Usar"). Same element ids and behavior as today.
- **Target step first** (attacks and damage spells): heading "¿A quién atacas?", then full-width target rows (min-height 52px, stone-2, 1px `--edge`): token 32px, name, and on the right the status word (player view) or "CA · PV" (Master view). Groups "Enemigos" and "Aliados". One tap selects and advances. Last row: "Sin objetivo" (ghost).
- **Reaction row** (attacks outside the actor's turn): between the heading and the target rows, a checkbox row (min-height 44px, stone-2, 1px `--edge`, 15px text) with the 13px text-2 note under it. It stays visible until the d20 is rolled. Warnings use `#ffb4a8` text, no icon-only meaning.
- After choosing: a "Contra **Goblin A**" line under the title, with a "Cambiar" button until the first die is rolled.
- After the d20: "Acierta" in heal green or "Falla" in `#ff8a80`. On a miss: "Cerrar" primary, "Tirar daño igualmente" ghost.
- Apply: danger button "Aplicar 7 a Goblin A" + "Cambiar objetivo" (reopens the rows), then "Cerrar" (ghost).

### 10.1 Area effect dialog (§6.12 of the spec)
- Same frame as the dice modal. Step 1: the target rows with a checkbox on the left (whole row tappable, `aria-checked`), selected rows with a 1px `--bronze` border. A sticky footer inside the dialog holds "Seguir (4)" (primary, disabled at 0) and "Cancelar".
- Step 2: "Dados de daño" input, segmented "Mitad / Nada", then the usual app / physical cards.
- Step 3: one row per creature: token, name, and on the right "Esperando…" (text-2), "Supera" (heal green) or "Falla" (`#ff8a80`), always as words. Master rows also show the total and two small buttons to change the result. Footer: "Aplicar a todos" (danger).
- After applying: one line per creature with the damage taken, then "Cerrar".
- **Open effect card** (caster and Master): stone-1, 1px `--bronze` border, title + "Faltan 2 salvaciones" + button "Ver". **Save request** on a player's phone: same card as the other pending rolls.

### 10.2 Rest screen (§6.13 of the spec)
- Replaces the lobby. Calm version of the game look: same scene and `.frame`, no red accents. Title "Descanso corto" / "Descanso largo" in the display font.
- **Player, short rest:** token, name and a big HP line "18 → 25 / 31" (current, projected, maximum; projected in heal green). Below: "Dados de golpe: quedan 2 de 3" and, per die type, a primary button "Gastar 1d10 + 2" and a secondary "Mi dado físico" that opens an input. Each spent die adds a line: "1d10: 7 + 2 = 9 PV". Sticky footer: "Listo" (primary); once ready it reads "Listo. Esperando al Master…" with "Cambiar".
- **Player, long rest:** what will be recovered, as a short list, and "Listo".
- **Master:** one row per character: token, name, HP (and projected HP), dice spent, and "Listo" / "Descansando…" in words. Footer: "Terminar descanso" (primary) and "Interrumpir" (danger, asks for confirmation).
- **Lobby (Master):** a frame "Descanso" with the two buttons, the checklist after choosing, and, after a finished rest, one line "Último descanso: corto" with "Deshacer". Characters at 0 HP appear disabled with the button "Dejar con 1 PV".
- Result: one line per thing recovered; nothing recovered is said plainly ("No recuperaste nada: ya estabas al máximo.").
- 360px without horizontal scroll, 44px targets, projected values also in words for screen readers.

### 10.3 Feature counters (§6.14 of the spec)
- One row per counter: name, "2 de 3" in words, pips when the total is 6 or less (filled = left), recharge mode in text-3, and the buttons "Usar" (primary outline) and "Devolver" (quiet, disabled when nothing is spent). With a total over 10, "Usar" opens a small number input; no pips.
- Nothing left: the row reads "Sin usos" and "Usar" is disabled. State is never told by colour alone.
- **Combat, tab "Hoja":** section "Usos de rasgos", FIRST in the tab, above abilities. **Sheet:** above the traits text. Hidden when there are none (the sheet shows one line pointing to the editor, owner only).
- **Editor, step 7:** under the text, "Contadores": current ones as rows (edit, remove), then "Sugeridos para tu personaje" with "Añadir" per row and "Añadir todos", then "Añadir otro" which opens the form.
- Level notice: one line with "Actualizar", same look as other hints.
- 360px without horizontal scroll, 44px targets.

## 11. Page chrome
Header small: "MasterMax" (Marcellus 30px) + one line in text-2: "Prototipo: pantalla del Master y celular del jugador, conectados en vivo." + "Datos de ejemplo" (13px text-3). No hero illustration, no big die. Device labels above each device in 13px text-3. Layout: Master left, phone right (400px); stacked under 1000px.

## 12. Keep exactly (behavior)
All game logic and rules stay as they are: state shape, `commit`/undo, `nextTurn` (condition rounds decrement, skip defeated monsters, round wrap), hidden-info rules and `pub()` filtering of the log, `hurt`/`heal` (concentration DC toast, unconscious at 0), `cast` (slots, concentration), roll flow (attack → damage → apply → close/log), physical-dice inputs and validation, library add (hidden + rolled initiative), create-monster and custom-spell forms (same ids), the "Ver como" selector, `window.claude.hot` code. You may add UI state (e.g. `U.sheet` for the spell bottom sheet) and rewrite the render functions and CSS freely.

## 13. Remove
Parchment/wood textures, IM Fell / EB Garamond / Pirata One, Roman numerals, the manicule, heraldic shields, wax seal, ribbons, ornament rules, double borders, the hero d20.

## 14. Acceptance checklist (the implementer must verify what it can)
- No horizontal page overflow at 360, 390, 768, 1280, 1400 widths (`document.documentElement.scrollWidth === innerWidth`), modal open and closed.
- No console errors. Full flows work: end turn from the phone and Master; undo; damage/heal from both sides; add/remove conditions; cast a spell from the bottom sheet (slot spent, concentration); attack roll with app die and with physical die; apply damage to a monster; add monster from bestiary (appears hidden), reveal it; create a custom spell and a custom monster.
- Touch targets ≥ 44px; no text under 13px; reduced motion respected.

---

# Addendum v4.1 — Tokens: generic gallery + custom upload

User decision (2026-12-02): character tokens must come from a pool of generic designs, or the player can upload their own image.

## 15.1 Data model
Replace the creature field `icon` with `token`:
- `{type:'pool', key:'<pool key>', bg:'<swatch key>'}`
- `{type:'img', src:'data:image/jpeg;base64,...'}`. In the prototype it is a data URL. In the real app it would be a URL in storage.
Migrate the sample data: mira → pool `rogue`, lyra → `mage`, thorek → `fighter`. Monsters keep their current keys. Library entries also get `token`. `portrait(c,size)` must accept both types. All current states keep working with both: the current-turn glow ring, the hidden gray/desaturated look plus the eye-off badge, and the defeated grayscale plus the skull badge.

## 15.2 Generic pool (same silhouette + rim-light style as the existing busts)
**Heroes (12)**:
- Existing busts:
  - `fighter`: dwarf, helmet with horns
  - `mage`: hooded elf with a glowing staff
  - `rogue`: hood and mask
- New busts:
  - `knight`: closed great helm with a tall plume and a horizontal visor slit glowing faintly
  - `cleric`: hood with a glowing sun symbol on the chest
  - `barbarian`: wild long hair, fur shoulders, a war-paint stripe that glows
  - `ranger`: hood with a bow tip rising behind the shoulder and one eye glint
  - `bard`: wide hat with a long feather and a lute neck behind the shoulder
  - `druid`: antler crown and leaves on the shoulders, green glowing eyes
  - `warlock`: two curved horns, glowing violet eyes
  - `monk`: bald head with a headband whose tails fly to one side
  - `paladin`: open-face helm with wings and a glowing halo arc behind
Each one must be recognisable at 40px by its silhouette alone.

**Monsters (8)**:
- Existing: `goblin`, `ogre`, `wolf`, `skull`, `beast`
- New:
  - `orc`: heavy brow, underbite tusks, a mohawk
  - `spider`: round body seen from the front, 8 legs radiating out, a cluster of red eyes
  - `dragon`: horned reptilian head in profile, slit-eye glow, frills

**Background swatch** (so two players with the same bust look different). 6 radial gradients, shown as center → edge:
| key | center | edge |
|---|---|---|
| azul (default for heroes) | `#3f84b3` | `#0e2131` |
| verde | `#3f9a6c` | `#0c2419` |
| purpura | `#7a52b8` | `#1a0f2e` |
| ambar | `#b8863f` | `#2a1a08` |
| gris | `#7a7f88` | `#16181c` |
| rojo (default for monsters) | `#9a2a36` | `#1e070c` |

The rim-light colour follows the swatch: a lighter tint of its center colour.

## 15.3 Who can change what (rules)
- A player changes **only their own** token, from the phone.
- The Master changes **monster** tokens: from the inspect panel and in the "Crear monstruo" form. The Master cannot change player tokens.
- A change is logged as "Lyra cambió su token" (visible to players). Hidden monsters are not logged publicly.

## 15.4 UI
**Phone**
- The hero portrait shows a small round edit badge (pencil icon, 28px, bronze) at the bottom right.
- Tapping the portrait or the badge opens the bottom sheet "Tu token", which has two tabs:
  - **Galería**
    - A grid of 4 columns of pool busts at 64px; the selected one gets a bronze ring plus a check badge.
    - Below the grid, a row of 6 swatch circles (32px; the selected one has a ring).
    - A live preview at 96px at the top of the sheet.
    - A primary "Guardar" button and a ghost "Cancelar" button.
  - **Subir imagen**
    - A drop zone / button "Elegir imagen" (file input, `accept="image/png,image/jpeg,image/webp"`).
    - Below it, a hint: "PNG, JPG o WEBP · máx. 5 MB · mínimo 128×128".
    - After a file is chosen, a **crop step**:
      - A 200px circular viewport: the image moves by dragging (pointer events, touch too).
      - A zoom slider from 1× to 3×, styled with a bronze thumb.
      - A live 48px preview of how it looks in the initiative strip.
      - "Guardar" renders the visible circle to a 256×256 canvas and stores it as a JPEG data URL at quality .85.
- Errors are shown as a toast:
  - wrong type: "Formato no válido. Usa PNG, JPG o WEBP."
  - more than 5 MB: "La imagen pesa más de 5 MB."
  - under 128px: "La imagen es muy pequeña (mínimo 128×128)."
  - fails to decode: "No se pudo leer la imagen."

**Master**
- In the inspect panel, a monster's portrait gets the same edit badge. Tapping it opens the same picker as a modal (`.dlg` + `.dlg-in` structure). The gallery shows monsters first, then heroes, and upload is available too.
- For a player creature the Master sees no badge.
- "Crear monstruo" form: add a compact "Token" row with 8 monster pool thumbnails (40px, selectable; `beast` is the default) plus a 6-swatch row. A saved library entry keeps its token, and instances added from it copy the token.

## 15.5 Constraints
- Uploaded images render through an SVG `<image>` (or an `<img>` clipped by a circle) inside the same bronze ring frame, with a thin inner rim stroke, so they match the busts.
- No layout shift: every portrait keeps its size whatever its source.
- The sheet and modal must not overflow horizontally at 360px. Every target is at least 44px, except the swatches, which are 32px with 6px gaps.
- Keep all existing behaviour and checks from v4.

## 15.6 Rule clarified (user, 2026-12-02)
- Players' gallery shows **only the 12 hero busts**. Players can still upload their own image.
- The Master's picker for monsters keeps showing monsters first, then heroes (useful for humanoid NPC enemies).
