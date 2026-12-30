/**
 * Genera las capturas del README en `docs/capturas/` (herramienta de desarrollo).
 *
 *   npm run screenshots
 *   npm run screenshots -- --only=jugador-turno,dados   (guarda solo esas)
 *
 * Requisitos:
 * - `npx convex dev` en marcha contra el despliegue local, con el SRD importado
 *   (`npm run srd:import`) y SITE_URL apuntando al front.
 * - `npx vite --port 5173` en marcha.
 * - Google Chrome (otra ruta con CHROME_PATH) y Node 24 (WebSocket global).
 *
 * Cómo funciona: lanza Chrome sin ventana con un perfil temporal y lo controla por CDP. Cada
 * persona (Master y 4 jugadores) usa su propio contexto de navegador y entra con el enlace
 * mágico de desarrollo, que se lee de los logs de Convex (MASTERMAX_DEV_EMAIL_LOG=1; el script
 * la fija si hace falta y deja el valor anterior). Los datos de demostración se crean con las
 * mutations públicas, actuando como cada usuario. Al terminar borra las cuentas creadas.
 * No añade nada al servidor y solo funciona contra un despliegue local.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { ConvexHttpClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';

const APP = process.env.APP_URL ?? 'http://localhost:5173';
const CHROME =
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = 'docs/capturas';
const MAX_BYTES = 600 * 1024;
const only = process.argv
  .find((a) => a.startsWith('--only='))
  ?.slice('--only='.length)
  .split(',');

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const url = env.VITE_CONVEX_URL;
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/;
if (!url) throw new Error('Falta VITE_CONVEX_URL en .env.local (ejecuta `npx convex dev`).');
if (!LOCAL.test(url) || !LOCAL.test(APP)) {
  throw new Error(`Este script solo se ejecuta en local, no contra ${url} / ${APP}.`);
}

const fn = (name) => makeFunctionReference(name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const convexCli = (...a) =>
  execFileSync('npx', ['convex', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

async function waitFor(pred, label, timeout = 20_000) {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await pred();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Tiempo agotado esperando: ${label}.`);
    await sleep(100);
  }
}

/* PNG ---------------------------------------------------------------------- */

/**
 * Recomprime el PNG de Chrome (RGB o RGBA de 8 bits, sin entrelazar): quita el
 * canal alfa (la captura es opaca), elige el mejor filtro por fila y usa zlib al máximo.
 * Sin pérdida con `step` 1; con `step` 4 redondea cada canal (error máximo de 2 niveles, no se
 * aprecia) para que los fondos con textura de las capturas grandes pesen mucho menos.
 */
function optimizePng(png, step = 1) {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const [depth, colorType] = [png[24], png[25]];
  if (depth !== 8 || (colorType !== 2 && colorType !== 6) || png[28] !== 0) return png;
  const idat = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') {
      idat.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
    }
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  const predict = [
    () => 0,
    (a) => a,
    (a, b) => b,
    (a, b) => (a + b) >> 1,
    (a, b, c) => paeth(a, b, c),
  ];
  const rgb = Buffer.alloc(width * height * 3);
  let previous = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = predict[raw[y * (stride + 1)]];
    const row = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? row[x - bpp] : 0;
      const c = x >= bpp ? previous[x - bpp] : 0;
      row[x] = (row[x] + filter(a, previous[x], c)) & 255;
    }
    for (let x = 0; x < width; x++) row.copy(rgb, (y * width + x) * 3, x * bpp, x * bpp + 3);
    previous = row;
  }
  if (step > 1) {
    for (let i = 0; i < rgb.length; i++) {
      rgb[i] = Math.min(255, Math.round(rgb[i] / step) * step);
    }
  }
  const out = Buffer.alloc(height * (width * 3 + 1));
  const line = width * 3;
  for (let y = 0; y < height; y++) {
    let best;
    let bestCost = Infinity;
    for (let type = 0; type < 5; type++) {
      const candidate = Buffer.alloc(line);
      let cost = 0;
      for (let x = 0; x < line; x++) {
        const i = y * line + x;
        const a = x >= 3 ? rgb[i - 3] : 0;
        const b = y > 0 ? rgb[i - line] : 0;
        const c = x >= 3 && y > 0 ? rgb[i - line - 3] : 0;
        const v = (rgb[i] - predict[type](a, b, c)) & 255;
        candidate[x] = v;
        cost += v < 128 ? v : 256 - v;
      }
      if (cost < bestCost) [best, bestCost] = [{ type, candidate }, cost];
    }
    out[y * (line + 1)] = best.type;
    best.candidate.copy(out, y * (line + 1) + 1);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const result = Buffer.alloc(body.length + 8);
    result.writeUInt32BE(data.length, 0);
    body.copy(result, 4);
    result.writeUInt32BE(crc32(body), body.length + 4);
    return result;
  };
  const header = Buffer.from(png.subarray(16, 29));
  header[9] = 2; // RGB
  const smaller = Buffer.concat([
    png.subarray(0, 8),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(out, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return step > 1 || smaller.length < png.length ? smaller : png;
}

/* Chrome y CDP ------------------------------------------------------------- */

const profile = mkdtempSync(join(tmpdir(), 'mastermax-shots-'));
let chrome;
let cdp;

async function startChrome() {
  chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--lang=es-ES',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const portFile = join(profile, 'DevToolsActivePort');
  await waitFor(
    () => existsSync(portFile) && readFileSync(portFile, 'utf8').includes('\n'),
    'Chrome',
  );
  const [port, path] = readFileSync(portFile, 'utf8').split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', reject);
  });
  let id = 0;
  const waiting = new Map();
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    const pending = waiting.get(msg.id);
    if (!pending) return;
    waiting.delete(msg.id);
    if (msg.error) pending.reject(new Error(`${pending.method}: ${msg.error.message}`));
    else pending.resolve(msg.result);
  });
  cdp = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      waiting.set(++id, { resolve, reject, method });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
}

/** Una pestaña en su propio contexto (almacenamiento separado: una sesión por persona). */
async function newPage(width = 390, height = 844) {
  const { browserContextId } = await cdp('Target.createBrowserContext');
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => cdp(method, params, sessionId);
  await send('Page.enable');
  await send('Runtime.enable');

  const page = {
    async viewport(w, h, dsf = 2) {
      await send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: dsf,
        mobile: w < 768,
      });
    },
    async eval(expression) {
      const r = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      }
      return r.result.value;
    },
    async go(path) {
      await send('Page.navigate', { url: path.startsWith('http') ? path : `${APP}${path}` });
      await sleep(300);
      await waitFor(() => page.eval('document.readyState === "complete"'), path);
    },
    waitText(text) {
      return waitFor(
        // Sin distinguir mayúsculas: varios títulos se muestran con `text-transform`.
        () =>
          page.eval(
            `document.body.innerText.toLowerCase().includes(${JSON.stringify(text.toLowerCase())})`,
          ),
        `el texto «${text}»`,
      );
    },
    /** Clic en el primer elemento que case con el selector (y con el texto, si se da). */
    async click(selector, text) {
      const q = `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => !el.disabled && (${JSON.stringify(text ?? null)} === null || (el.getAttribute('aria-label') ?? el.textContent).includes(${JSON.stringify(text ?? '')})))`;
      await waitFor(() => page.eval(`Boolean(${q})`), `${selector} ${text ?? ''}`);
      await page.eval(`${q}.click()`);
      await sleep(250);
    },
    async type(selector, value) {
      await waitFor(
        () => page.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`),
        selector,
      );
      await page.eval(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await send('Input.insertText', { text: value });
    },
    send,
  };
  await page.viewport(width, height);
  return page;
}

/** Espera a que la pantalla esté quieta y completa, y guarda el PNG. */
async function shot(page, name, width, height, { scrollTo, center } = {}) {
  if (only && !only.includes(name)) return;
  await page.viewport(width, height);
  await waitFor(
    () =>
      page.eval(`(async () => {
        await document.fonts.ready;
        const text = document.body.innerText;
        return !/Cargando|Sin conexión|Reconectando/.test(text) &&
          [...document.images].every((i) => i.complete);
      })()`),
    `que termine de cargar «${name}»`,
  );
  // `scrollTo`: selector que queda arriba. `center`: expresión JS del elemento que queda al centro.
  await page.eval(
    center
      ? `(${center}).scrollIntoView({ block: 'center' })`
      : scrollTo
        ? `document.querySelector(${JSON.stringify(scrollTo)}).scrollIntoView({ block: 'start' })`
        : 'window.scrollTo(0, 0)',
  );
  await sleep(1500);
  const overflow = await page.eval(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  if (overflow > 0) console.warn(`  AVISO: «${name}» desborda ${overflow}px en horizontal.`);
  // Primero sin pérdida; si pesa demasiado, redondeo suave; y solo después, menos densidad.
  let png;
  let scale;
  for (scale of [2, 1.5]) {
    await page.viewport(width, height, scale);
    await sleep(400);
    // La primera captura tras cambiar el tamaño puede traer zonas sin repintar: se descarta.
    await page.send('Page.captureScreenshot', { format: 'png' });
    await sleep(600);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    const raw = Buffer.from(data, 'base64');
    png = optimizePng(raw);
    if (png.length > MAX_BYTES) png = optimizePng(raw, 4);
    if (png.length <= MAX_BYTES) break;
  }
  writeFileSync(`${OUT}/${name}.png`, png);
  console.log(`  ${name}.png  ${width}×${height} @${scale}  ${(png.length / 1024).toFixed(0)} KB`);
}

/* Acceso ------------------------------------------------------------------- */

let logs = '';
let logProcess;
const people = [];

async function signIn(name, stamp) {
  const email = `${name.toLowerCase()}.demo${stamp}@example.com`;
  const page = await newPage();
  const marker = `Enlace de acceso para ${email}: `;
  const linkInLogs = () => logs.split(marker)[1]?.match(/https?:\/\/[^\s'"]+/)?.[0];
  let link;
  // El servidor limita los enlaces pedidos (p. ej. tras varias ejecuciones seguidas).
  for (let attempt = 0; !link; attempt++) {
    await page.go('/acceso');
    await page.type('input[type=email]', email);
    await page.click('button[type=submit]');
    const limited = await waitFor(
      async () =>
        linkInLogs() ??
        ((await page.eval('document.body.innerText.includes("demasiados enlaces")')) && 'limit'),
      `el enlace de ${name} en los logs`,
      30_000,
    );
    if (limited !== 'limit') link = limited;
    else if (attempt < 5) {
      console.log('  Límite de enlaces alcanzado: espero 2 minutos…');
      await sleep(125_000);
    } else throw new Error('El límite de enlaces no se libera: prueba más tarde.');
  }
  await page.go(link);
  await page.waitText('Hola,');
  const client = new ConvexHttpClient(url, { logger: false });
  // El token de acceso dura poco y el navegador lo va renovando: se lee antes de cada llamada.
  const authed = async () => {
    const token = await page.eval(
      `Object.entries(localStorage).find(([k]) => k.startsWith('__convexAuthJWT'))?.[1]`,
    );
    if (!token) throw new Error(`No encuentro la sesión de ${name} en el navegador.`);
    client.setAuth(token);
    return client;
  };
  const person = {
    name,
    page,
    m: async (f, a = {}) => (await authed()).mutation(fn(f), a),
    q: async (f, a = {}) => (await authed()).query(fn(f), a),
  };
  people.push(person);
  await person.m('profiles:setDisplayName', { displayName: name });
  return person;
}

/* Datos de demostración ---------------------------------------------------- */

const CHARACTERS = [
  {
    player: 'Bruno',
    name: 'Kael Piedrahierro',
    species: 'Humano',
    className: 'Guerrero',
    token: { key: 'fighter', color: 'rojo' },
    abilities: { str: 17, dex: 12, con: 15, int: 10, wis: 12, cha: 10 },
    hpMax: 31,
    ac: 18,
    initMod: 1,
    speed: 9,
    saveProfs: ['str', 'con'],
    skillProfs: { atletismo: 1, percepcion: 1, intimidacion: 1 },
    attacks: [
      { name: 'Espada larga', bonus: 5, damage: '1d8+3', damageType: 'cortante' },
      { name: 'Arco largo', bonus: 3, damage: '1d8+1', damageType: 'perforante' },
    ],
    features: 'Estilo de combate: Defensa. Segundo aliento. Acción súbita.',
    hitDice: { d10: 3 },
  },
  {
    player: 'Nora',
    name: 'Lyra Sombraveloz',
    species: 'Mediano',
    className: 'Pícaro',
    token: { key: 'rogue', color: 'purpura' },
    abilities: { str: 8, dex: 17, con: 13, int: 12, wis: 12, cha: 14 },
    hpMax: 24,
    ac: 15,
    initMod: 3,
    speed: 9,
    saveProfs: ['dex', 'int'],
    skillProfs: { sigilo: 2, acrobacias: 1, percepcion: 1 },
    attacks: [
      { name: 'Estoque', bonus: 5, damage: '1d8+3', damageType: 'perforante' },
      { name: 'Arco corto', bonus: 5, damage: '1d6+3', damageType: 'perforante' },
    ],
    features: 'Ataque furtivo (2d6). Acción astuta.',
    hitDice: { d8: 3 },
  },
  {
    player: 'Elisa',
    name: 'Mirelle Roblefirme',
    species: 'Enano',
    className: 'Clérigo',
    token: { key: 'cleric', color: 'ambar' },
    abilities: { str: 14, dex: 10, con: 14, int: 10, wis: 16, cha: 13 },
    hpMax: 27,
    ac: 18,
    initMod: 0,
    speed: 9,
    saveProfs: ['wis', 'cha'],
    skillProfs: { medicina: 1, religion: 1 },
    attacks: [{ name: 'Maza', bonus: 4, damage: '1d6+2', damageType: 'contundente' }],
    spellAbility: 'wis',
    slots: { 1: 4, 2: 2 },
    spells: [
      'Llama sagrada',
      'Bendición',
      'Curar heridas',
      'Saeta guía',
      'Palabra de curación',
      'Arma espiritual',
      'Santuario',
    ],
    features: 'Discípula de la vida. Canalizar divinidad.',
    hitDice: { d8: 3 },
  },
  {
    player: 'Teo',
    name: 'Zephyr Tintalarga',
    species: 'Gnomo',
    className: 'Mago',
    token: { key: 'mage', color: 'azul' },
    abilities: { str: 8, dex: 14, con: 13, int: 16, wis: 12, cha: 10 },
    hpMax: 20,
    ac: 12,
    initMod: 2,
    speed: 9,
    saveProfs: ['int', 'wis'],
    skillProfs: { 'conocimiento-arcano': 1, investigacion: 1 },
    attacks: [{ name: 'Bastón', bonus: 1, damage: '1d6-1', damageType: 'contundente' }],
    spellAbility: 'int',
    slots: { 1: 4, 2: 2 },
    spells: ['Rayo de escarcha', 'Proyectil mágico', 'Escudo', 'Rayo abrasador'],
    features: 'Recuperación arcana. Erudito.',
    hitDice: { d6: 3 },
  },
];

async function createCharacter(p, spec) {
  const basics = {
    name: spec.name,
    species: spec.species,
    classes: [{ name: spec.className, level: 3 }],
  };
  const combat = { hpMax: spec.hpMax, ac: spec.ac, initMod: spec.initMod, speed: spec.speed };
  const characterId = await p.m('characters:create', basics);
  const spells = [];
  for (const nameEs of spec.spells ?? []) {
    const res = await p.q('catalog:listSpells', { search: nameEs });
    const found = res.items.find((s) => s.source === 'srd' && s.nameEs === nameEs);
    if (!found) throw new Error(`No encuentro «${nameEs}» (¿falta \`npm run srd:import\`?).`);
    spells.push({ source: 'srd', id: found.id, prepared: true });
    (p.spellIds ??= {})[nameEs] = found.id;
  }
  const steps = [
    { step: 1, ...basics },
    { step: 2, abilities: spec.abilities },
    { step: 3, ...combat },
    { step: 4, saveProfs: spec.saveProfs, skillProfs: spec.skillProfs },
    { step: 5, attacks: spec.attacks },
    { step: 6, spellAbility: spec.spellAbility, slots: spec.slots ?? {}, spells },
    { step: 7, features: spec.features },
    { step: 8, hitDice: spec.hitDice },
  ];
  for (const data of steps) await p.m('characters:saveStep', { characterId, data });
  await p.m('characters:complete', { characterId });
  await p.m('characters:setToken', { characterId, token: { kind: 'pool', ...spec.token } });
  return characterId;
}

/* Escenario ---------------------------------------------------------------- */

async function run() {
  const stamp = String(Date.now()).slice(-6);
  console.log('Entrando con el enlace mágico de desarrollo…');
  const dana = await signIn('Dana', stamp);
  const players = [];
  for (const spec of CHARACTERS) players.push(await signIn(spec.player, stamp));
  const [bruno, , elisa, teo] = players;

  console.log('Creando los datos de demostración…');
  const campaignId = await dana.m('campaigns:create', { name: 'La Mina Perdida' });
  const { inviteCode } = await dana.q('campaigns:get', { campaignId });
  for (const [i, p] of players.entries()) {
    await p.m('campaigns:joinByInvite', { code: inviteCode });
    p.characterId = await createCharacter(p, CHARACTERS[i]);
    await p.m('campaigns:linkCharacter', { campaignId, characterId: p.characterId });
  }

  const srdMonster = async (nameEs) => {
    const res = await dana.q('catalog:listMonsters', { search: nameEs });
    const found = res.items.find((m) => m.source === 'srd' && m.nameEs === nameEs);
    if (!found) throw new Error(`No encuentro «${nameEs}» (¿falta \`npm run srd:import\`?).`);
    return found.id;
  };
  const ogreSrd = await srdMonster('Ogro');
  const goblinId = await dana.m('monsters:importSrd', {
    monsterId: await srdMonster('Guerrero goblin'),
  });
  const ogreId = await dana.m('monsters:importSrd', { monsterId: ogreSrd });
  const encounterId = await dana.m('encounters:create', {
    campaignId,
    name: 'Emboscada en la mina',
  });
  await dana.m('encounters:addMonsters', { encounterId, monsterId: goblinId, quantity: 4 });
  await dana.m('encounters:addMonsters', {
    encounterId,
    monsterId: ogreId,
    quantity: 1,
    hidden: true,
  });

  console.log('Capturas de preparación…');
  await elisa.page.go('/');
  await elisa.page.waitText('Mirelle Roblefirme');
  await elisa.page.waitText('La Mina Perdida');
  await shot(elisa.page, 'inicio', 390, 844);

  await elisa.page.go(`/personajes/${elisa.characterId}/editar?paso=6`);
  await elisa.page.waitText('Paso 6 de');
  await elisa.page.waitText('Bendición');
  await shot(elisa.page, 'editor-personaje', 390, 844);

  await dana.page.viewport(1280, 800);
  await dana.page.go(`/campanas/${campaignId}`);
  await dana.page.waitText('Emboscada en la mina');
  await dana.page.waitText('Zephyr Tintalarga');
  await shot(dana.page, 'campana', 1280, 800);

  await dana.page.go(`/campanas/${campaignId}/encuentros/${encounterId}`);
  await dana.page.waitText('Ogro');
  await shot(dana.page, 'encuentro', 1280, 800, {
    center: `[...document.querySelectorAll('input')].find((i) => i.value === 'Ogro A')`,
  });

  await dana.page.go(`/catalogo/monstruos/${ogreSrd}`);
  await dana.page.waitText('Ogro');
  await shot(dana.page, 'catalogo', 1280, 800);

  const sessionId = await dana.m('sessions:open', { campaignId });
  const { code } = await dana.q('sessions:get', { sessionId });
  for (const p of players) {
    await p.m('sessions:join', { code, characterId: p.characterId });
    await p.page.go(`/sesion/${sessionId}`); // su pestaña late: aparece como conectado
  }
  await dana.page.viewport(390, 844);
  await dana.page.go(`/sesion/${sessionId}`);
  await dana.page.waitText('Zephyr Tintalarga');
  await sleep(1000);
  await shot(dana.page, 'lobby', 390, 844, { scrollTo: 'section[aria-labelledby="l-codigo"]' });

  console.log('Combate…');
  await dana.m('combat:startCombat', {
    encounterId,
    characterIds: players.map((p) => p.characterId),
  });
  const master = () => dana.q('combat:masterView', { encounterId });
  const byName = async (name) => {
    const c = (await master()).combatants.find((x) => x.name.startsWith(name));
    if (!c) throw new Error(`No hay combatiente «${name}».`);
    return c;
  };
  const view = await master();
  const goblins = view.combatants.filter((c) => c.kind === 'monster' && !/Ogro/.test(c.name));
  goblins.sort((a, b) => a.name.localeCompare(b.name));
  const [gA, gB, gC, gD] = goblins;
  const ogre = await byName('Ogro');
  const kael = await byName('Kael');
  const lyra = await byName('Lyra');
  const mirelle = await byName('Mirelle');
  const zephyr = await byName('Zephyr');
  const order = [
    [kael, 19],
    [gA, 16],
    [gB, 15],
    [mirelle, 14],
    [lyra, 12],
    [gC, 11],
    [gD, 10],
    [ogre, 8],
    [zephyr, 7],
  ];
  for (const [c, initiative] of order) {
    await dana.m('combat:setInitiative', { combatantId: c._id, initiative });
  }
  await dana.m('combat:beginRounds', { encounterId });

  const current = async () => (await master()).encounter.currentCombatantId;
  const next = async () =>
    dana.m('combat:nextTurn', { encounterId, expectedCombatantId: await current() });
  const advanceTo = async (c) => {
    for (let i = 0; i < 12; i++) {
      if ((await current()) === c._id) return;
      await next();
    }
    throw new Error(`No llego al turno de ${c.name}.`);
  };
  const hit = (source, target, amount, damageType) =>
    dana.m('combat:applyDamage', {
      combatantId: target._id,
      amount,
      damageType,
      sourceCombatantId: source._id,
    });

  // Ronda 1
  await bruno.m('combat:roll', {
    encounterId,
    combatantId: kael._id,
    kind: 'attack',
    label: 'Espada larga',
    bonus: 5,
    source: 'physical',
    physical: [15],
  });
  await hit(kael, gA, 6, 'cortante');
  await advanceTo(gA);
  await hit(gA, kael, 7, 'cortante');
  await advanceTo(gB);
  await hit(gB, lyra, 5, 'perforante');
  await advanceTo(mirelle);
  await elisa.m('combat:castSpell', {
    combatantId: mirelle._id,
    spellId: elisa.spellIds['Bendición'],
  });
  await advanceTo(lyra);
  await hit(lyra, gC, 10, 'perforante');
  await advanceTo(zephyr);
  await hit(zephyr, gB, 4, 'fuego');

  // Ronda 2
  await advanceTo(kael);
  await hit(kael, gB, 3, 'cortante');
  await advanceTo(gA);
  await dana.m('combat:addCondition', {
    combatantId: mirelle._id,
    conditionKey: 'prone',
    duration: { kind: 'rounds', n: 2 },
    sourceCombatantId: gA._id,
  });
  await hit(gA, mirelle, 5, 'cortante');
  await elisa.m('combat:resolvePending', {
    combatantId: mirelle._id,
    kind: 'concentration',
    source: 'physical',
    physical: [16],
  });
  await advanceTo(mirelle);

  await dana.page.viewport(1440, 900);
  await dana.page.go(`/campanas/${campaignId}/encuentros/${encounterId}/combate`);
  await dana.page.waitText('Mirelle Roblefirme');
  await shot(dana.page, 'combate-master', 1440, 900);

  await elisa.page.waitText('Tu turno');
  await sleep(5500); // que desaparezcan avisos y el botón «Deshacer»
  await shot(elisa.page, 'jugador-turno', 390, 844);

  await elisa.page.click('[role=tab]', 'Mesa');
  await elisa.page.waitText('Últimos sucesos');
  await shot(elisa.page, 'jugador-mesa', 390, 844, { scrollTo: '[role=tablist]' });

  await elisa.page.click('[role=tab]', 'Hechizos');
  await elisa.page.click('button[aria-label^="Santuario"]');
  await elisa.page.waitText('Alcance');
  await waitFor(
    () => elisa.page.eval('!document.querySelector("[role=dialog]").innerText.includes("…")'),
    'el detalle del conjuro',
  );
  await shot(elisa.page, 'jugador-hechizos', 390, 844, { scrollTo: '[role=tablist]' });

  // Diálogo de dados: turno de un goblin, ataque y daño con la app.
  await advanceTo(gD);
  await dana.page.viewport(1440, 900);
  await dana.page.go(`/campanas/${campaignId}/encuentros/${encounterId}/combate`);
  await dana.page.click('button[aria-label="Tirar Cimitarra"]');
  await dana.page.click('[role=dialog] button', 'Mirelle');
  // Ataque con un d20 físico alto, para que la captura muestre siempre un golpe que acierta.
  await dana.page.type('input[aria-label="Resultado del d20 físico"]', '17');
  await dana.page.click('[role=dialog] button', 'Usar dado físico');
  await dana.page.waitText('Ataque ');
  await dana.page.click('[role=dialog] button', 'Tirar daño en la app');
  await waitFor(
    () =>
      dana.page.eval(
        'document.querySelector("[role=dialog]").innerText.includes("Cambiar objetivo")',
      ),
    'el daño tirado',
  );
  await sleep(1500);
  await shot(dana.page, 'dados', 1440, 900);
  await dana.page.click('[role=dialog] button', 'Cerrar');

  // Salvaciones contra muerte: Zephyr cae, supera una y vuelve a tocarle.
  const z = await byName('Zephyr');
  await hit(gD, zephyr, z.hp, 'cortante');
  await advanceTo(zephyr);
  await teo.m('combat:resolvePending', {
    combatantId: zephyr._id,
    kind: 'death',
    source: 'physical',
    physical: [14],
  });
  await next();
  await advanceTo(zephyr);
  await teo.page.waitText('Tirar salvación contra muerte');
  await sleep(5500);
  await shot(teo.page, 'jugador-muerte', 390, 844);
}

/* Limpieza ----------------------------------------------------------------- */

let previousEmailLog;
async function cleanup() {
  // Los jugadores primero y el Master al final.
  for (const p of [...people].reverse()) {
    try {
      // Recargar Inicio deja un token recién renovado.
      await p.page.go('/');
      await p.page.waitText('Hola,');
      await p.m('account:deleteMyAccount', { confirmation: 'BORRAR' });
    } catch (e) {
      console.warn(`No pude borrar la cuenta de ${p.name}: ${e.message}`);
      process.exitCode = 1;
    }
  }
  console.log(`Cuentas de demostración borradas (${people.length}).`);
  chrome?.kill();
  if (logProcess) {
    try {
      process.kill(-logProcess.pid); // el grupo entero: npx y sus hijos
    } catch {
      /* ya terminó */
    }
  }
  if (previousEmailLog !== undefined && previousEmailLog !== '1') {
    if (previousEmailLog === '') convexCli('env', 'remove', 'MASTERMAX_DEV_EMAIL_LOG');
    else convexCli('env', 'set', 'MASTERMAX_DEV_EMAIL_LOG', previousEmailLog);
  }
  await sleep(500);
  rmSync(profile, { recursive: true, force: true });
}

try {
  if (!(await fetch(APP).catch(() => null))?.ok) {
    throw new Error(`No responde ${APP}: arranca \`npx vite --port 5173\`.`);
  }
  mkdirSync(OUT, { recursive: true });
  const names = convexCli('env', 'list');
  previousEmailLog = /^MASTERMAX_DEV_EMAIL_LOG\b/m.test(names)
    ? convexCli('env', 'get', 'MASTERMAX_DEV_EMAIL_LOG').trim()
    : '';
  if (previousEmailLog !== '1') convexCli('env', 'set', 'MASTERMAX_DEV_EMAIL_LOG', '1');
  logProcess = spawn('npx', ['convex', 'logs'], {
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  logProcess.stdout.on('data', (d) => (logs += d));
  await startChrome();
  await run();
} finally {
  await cleanup();
}
