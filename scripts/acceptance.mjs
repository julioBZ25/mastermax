/**
 * Prueba de aceptación de la fase 1 (ESPECIFICACION §14, T12).
 *
 * Juega, de forma automática y repetible, el escenario de aceptación contra el despliegue
 * LOCAL con 5 clientes de Convex independientes (Master + 4 jugadores), cada uno con su propio
 * WebSocket y su propia sesión de acceso, usando solo mutations y queries PÚBLICAS, como lo
 * hace la interfaz. Al terminar escribe `docs/ACEPTACION-FASE-1.md` con el resultado de cada
 * condición.
 *
 *   npm run acceptance                (escenario + `npm test`)
 *   npm run acceptance -- --keep      (no borra las cuentas creadas)
 *   npm run acceptance -- --skip-tests (no ejecuta `npm test`)
 *   npm run acceptance -- --cleanup    (borra las cuentas que dejó una ejecución con --keep)
 *
 * Requisitos: `npx convex dev` en marcha contra el despliegue local (.env.local con
 * VITE_CONVEX_URL en 127.0.0.1), con el SRD importado (`npm run srd:import`).
 *
 * Autenticación (igual que `latency.mjs`, T09): la mutation interna `devSeed:createUsers`
 * (solo con MASTERMAX_DEV_SEED=1, que el script fija y retira) crea los usuarios y sus sesiones;
 * cada cliente usa `setAdminAuth(claveAdmin, { subject: <id de sesión> })`. Todo lo demás son
 * las mutations y queries públicas, actuando como cada usuario.
 *
 * Solo funciona contra un despliegue local: se niega a ejecutarse contra otro.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConvexClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';

const args = new Set(process.argv.slice(2));
const KEEP = args.has('--keep');
const SKIP_TESTS = args.has('--skip-tests');
const CLEANUP = args.has('--cleanup');
const KEEP_FILE = '.convex/acceptance-keep.json';
const BUDGET_P95_MS = 500;
const WAIT_MS = 10_000;
const DOC_PATH = 'docs/ACEPTACION-FASE-1.md';

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const url = env.VITE_CONVEX_URL;
if (!url) throw new Error('Falta VITE_CONVEX_URL en .env.local (ejecuta `npx convex dev`).');
if (!/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/.test(url)) {
  throw new Error(`Este script solo se ejecuta contra el despliegue local, no contra ${url}.`);
}
const { adminKey } = JSON.parse(readFileSync('.convex/local/default/config.json', 'utf8'));
if (!adminKey) throw new Error('No encuentro la clave de administrador en .convex/local/default.');

const fn = (name) => makeFunctionReference(name);
const convexCli = (...a) =>
  execFileSync('npx', ['convex', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();

/* ------------------------------------------------------------------ */
/* Resultados                                                          */
/* ------------------------------------------------------------------ */

const CHECKS = [
  { id: 1, title: 'Todos ven el turno correcto en menos de 500 ms (p95)' },
  { id: 2, title: 'Ningún jugador ve al Ogro antes de revelarlo, ni en la red' },
  { id: 3, title: 'Tiradas físicas y digitales (iniciativa, ataque, daño, salvación)' },
  { id: 4, title: 'Un PJ cae a 0 PV, hace salvaciones contra muerte y lo curan' },
  { id: 5, title: 'Una concentración se rompe por daño' },
  { id: 6, title: 'Deshacer revierte un daño mal aplicado' },
  { id: 7, title: 'Cerrar la app y volver muestra el estado correcto' },
  { id: 8, title: 'Tests automáticos de reglas (§6), permisos e información oculta' },
].map((c) => ({ ...c, subs: [], extra: [], brief: '' }));
const check = (id) => CHECKS.find((c) => c.id === id);
/** Anota una comprobación parcial: la condición PASA solo si todas las suyas pasan. */
function sub(id, ok, text) {
  check(id).subs.push({ ok: Boolean(ok), text });
  console.log(`  ${ok ? 'OK   ' : 'FALLA'} [${id}] ${text}`);
}
/** Datos de apoyo que van al documento sin ser una comprobación. */
const note = (id, text) => check(id).extra.push(text);
const statusOf = (c) =>
  c.subs.length === 0 ? 'NO EJECUTADA' : c.subs.every((s) => s.ok) ? 'PASA' : 'FALLA';

const doc = {
  scenarioError: null,
  steps: [],
  latencies: [], // { label, fn, player, ms }
  acks: [],
  rolls: [], // { category, source, who, eventId }
  masterLog: new Map(),
  publicLogExcerpts: [],
  stats: {},
  tests: null,
};
const step = (text) => {
  doc.steps.push(text);
  console.log(`- ${text}`);
};

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

const errText = (e) => (typeof e?.data === 'string' ? e.data : (e?.message ?? String(e)));

async function waitFor(pred, label, timeout = WAIT_MS) {
  const t0 = now();
  while (!pred()) {
    if (now() - t0 > timeout) throw new Error(`Tiempo agotado esperando: ${label}.`);
    await sleep(10);
  }
}

function sortKeys(x) {
  if (Array.isArray(x)) return x.map(sortKeys);
  if (x !== null && typeof x === 'object') {
    return Object.fromEntries(
      Object.keys(x)
        .filter((k) => x[k] !== undefined)
        .sort()
        .map((k) => [k, sortKeys(x[k])]),
    );
  }
  return x;
}
const canon = (x) => JSON.stringify(sortKeys(x));

function percentile(sorted, p) {
  if (sorted.length === 0) return NaN;
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}
function summary(xs) {
  const s = [...xs].sort((a, b) => a - b);
  return { n: s.length, p50: percentile(s, 50), p95: percentile(s, 95), max: s[s.length - 1] };
}
const ms = (x) => (Number.isFinite(x) ? `${x.toFixed(0)} ms` : 'n/d');

/* ------------------------------------------------------------------ */
/* Clientes                                                            */
/* ------------------------------------------------------------------ */

/** Clase de WebSocket que apunta TODO lo que recibe el cliente (lo que se ve "en la red"). */
function recordingWebSocket(sink) {
  return class extends WebSocket {
    constructor(...a) {
      super(...a);
      this.addEventListener('message', (e) => {
        sink.push({ t: now(), data: typeof e.data === 'string' ? e.data : '[binario]' });
      });
    }
  };
}

function makeClient(actor) {
  const client = new ConvexClient(url, {
    unsavedChangesWarning: false,
    webSocketConstructor: recordingWebSocket(actor.frames),
  });
  client.setAdminAuth(adminKey, {
    subject: actor.session.sessionId,
    issuer: 'mastermax-acceptance',
    tokenIdentifier: `mastermax-acceptance|${actor.session.sessionId}`,
  });
  return client;
}

const allClients = new Set();
function newActor(name, session) {
  const actor = {
    name,
    session,
    frames: [], // mensajes crudos del WebSocket
    captures: [], // resultados de cada query suscrita (JSON)
    unsubs: [],
    client: null,
    connected: true,
    view: null,
    history: [], // { version, t } de cada actualización de playerView
    log: null,
    active: null,
    combatantId: null,
    characterId: null,
    heartbeat: null,
  };
  actor.client = makeClient(actor);
  allClients.add(actor.client);
  return actor;
}

/* ------------------------------------------------------------------ */
/* Modo --cleanup: borra lo que dejó una ejecución con --keep           */
/* ------------------------------------------------------------------ */

if (CLEANUP) {
  let saved;
  try {
    saved = JSON.parse(readFileSync(KEEP_FILE, 'utf8'));
  } catch {
    console.log('No hay nada que limpiar (no existe .convex/acceptance-keep.json).');
    process.exit(0);
  }
  for (const session of saved) {
    const client = makeClient({ session, frames: [] });
    await client
      .mutation(fn('account:deleteMyAccount'), { confirmation: 'BORRAR' })
      .then(() => console.log(`Cuenta de ${session.name} borrada.`))
      .catch((e) => console.warn(`${session.name}: ${errText(e)}`));
    await client.close();
  }
  rmSync(KEEP_FILE, { force: true });
  process.exit(0);
}

/* ------------------------------------------------------------------ */
/* Estado global del escenario                                         */
/* ------------------------------------------------------------------ */

let master;
let players = [];
let ids = {}; // campaignId, sessionId, encounterId, code...
const state = {
  revealed: false,
  tRevealStart: null,
  revealVersion: null,
  zephyrDown: false,
  undoDone: false,
  healed: false,
  closedApp: null,
  firstMonsterTurn: new Set(),
};

const playersConnected = () => players.filter((p) => p.connected && p.view);

/* ------------------------------------------------------------------ */
/* Suscripciones del jugador (las mismas queries que usa su pantalla)  */
/* ------------------------------------------------------------------ */

function subscribePlayer(p) {
  const capture = (q) => (v) => p.captures.push({ q, t: now(), json: JSON.stringify(v ?? null) });
  const onErr = (e) => p.captures.push({ q: 'error', t: now(), json: JSON.stringify(errText(e)) });
  const on = (name, qargs, cb) => p.unsubs.push(p.client.onUpdate(fn(name), qargs, cb, onErr));
  const subscribeCombat = (encounterId) => {
    if (p.combatSubscribed) return;
    p.combatSubscribed = true;
    on('combat:playerView', { encounterId }, (v) => {
      capture('playerView')(v);
      if (v === null || v === undefined) return;
      p.view = v;
      p.history.push({ version: v.encounter.version, t: now() });
      const mine = v.combatants.find((c) => c.isMine);
      if (mine) p.combatantId = mine._id;
    });
    on('combat:playerLog', { encounterId }, (v) => {
      capture('playerLog')(v);
      p.log = v;
    });
  };
  p.combatSubscribed = false;
  on('sessions:get', { sessionId: ids.sessionId }, capture('sessions.get'));
  on('campaigns:get', { campaignId: ids.campaignId }, capture('campaigns.get'));
  on('characters:get', { characterId: p.characterId }, capture('characters.get'));
  on('combat:activeForSession', { sessionId: ids.sessionId }, (v) => {
    capture('activeForSession')(v);
    p.active = v;
    if (v !== null && v !== undefined) subscribeCombat(v.encounterId);
  });
  p.heartbeat = setInterval(() => {
    p.client.mutation(fn('sessions:heartbeat'), { sessionId: ids.sessionId }).catch(() => {});
  }, 15_000);
}

function unsubscribePlayer(p) {
  for (const u of p.unsubs) u();
  p.unsubs = [];
  clearInterval(p.heartbeat);
}

/* ------------------------------------------------------------------ */
/* Acciones medidas: el tiempo hasta que los jugadores conectados lo ven */
/* ------------------------------------------------------------------ */

/**
 * Llama a una mutation y mide cuánto tarda cada jugador conectado en recibir el cambio en su
 * suscripción a `playerView` (la versión del encuentro sube con cada evento).
 */
async function act(label, who, name, margs, opts = {}) {
  const watchers = opts.measure === false ? [] : playersConnected();
  const base =
    watchers.length === 0 ? 0 : Math.max(...watchers.map((p) => p.view.encounter.version));
  const t0 = now();
  const result = await who.client.mutation(fn(name), margs);
  const tAck = now();
  const bumped = result?.changed !== false && result?.undone !== false;
  if (watchers.length > 0 && bumped) {
    await waitFor(
      () => watchers.every((p) => p.history.some((h) => h.version > base)),
      `que los jugadores vean «${label}»`,
    );
    for (const p of watchers) {
      const seen = p.history.find((h) => h.version > base);
      doc.latencies.push({ label, fn: name, player: p.name, ms: seen.t - t0 });
    }
    doc.acks.push({ label, fn: name, ms: tAck - t0 });
  }
  return result;
}

function trackRoll(category, source, who, eventId) {
  doc.rolls.push({ category, source, who: who.name, eventId });
}

const masterView = () =>
  master.client.query(fn('combat:masterView'), { encounterId: ids.encounterId });

async function snapshotMasterLog() {
  const log = await master.client.query(fn('combat:masterLog'), { encounterId: ids.encounterId });
  for (const e of log) doc.masterLog.set(e.eventId, e);
  return log;
}

/* ------------------------------------------------------------------ */
/* Preparación                                                         */
/* ------------------------------------------------------------------ */

const CHARACTERS = [
  {
    name: 'Aldric',
    species: 'Humano',
    className: 'Guerrero',
    abilities: { str: 16, dex: 12, con: 15, int: 10, wis: 12, cha: 10 },
    hpMax: 31,
    ac: 17,
    initMod: 1,
    saveProfs: ['str', 'con'],
    skillProfs: { atletismo: 1, percepcion: 1 },
    attacks: [
      { name: 'Espada larga', bonus: 5, damage: '1d8+3', damageType: 'cortante' },
      { name: 'Arco largo', bonus: 3, damage: '1d8+1', damageType: 'perforante' },
    ],
    hitDice: { d10: 3 },
  },
  {
    name: 'Sombra',
    species: 'Mediano',
    className: 'Pícaro',
    abilities: { str: 8, dex: 17, con: 13, int: 12, wis: 12, cha: 14 },
    hpMax: 24,
    ac: 14,
    initMod: 3,
    saveProfs: ['dex', 'int'],
    skillProfs: { sigilo: 2, acrobacias: 1, percepcion: 1 },
    attacks: [
      { name: 'Estoque', bonus: 5, damage: '1d8+3', damageType: 'perforante' },
      { name: 'Daga', bonus: 5, damage: '1d4+3', damageType: 'perforante' },
    ],
    hitDice: { d8: 3 },
  },
  {
    name: 'Mirelle',
    species: 'Enano',
    className: 'Clérigo',
    abilities: { str: 12, dex: 10, con: 14, int: 10, wis: 16, cha: 13 },
    hpMax: 24,
    ac: 16,
    initMod: 0,
    saveProfs: ['wis', 'cha'],
    skillProfs: { medicina: 1, religion: 1 },
    attacks: [{ name: 'Maza', bonus: 3, damage: '1d6+1', damageType: 'contundente' }],
    spellAbility: 'wis',
    slots: { 1: 4, 2: 2 },
    spells: ['Bendición', 'Curar heridas'],
    hitDice: { d8: 3 },
  },
  {
    name: 'Zephyr',
    species: 'Gnomo',
    className: 'Mago',
    abilities: { str: 8, dex: 14, con: 12, int: 16, wis: 12, cha: 10 },
    hpMax: 17,
    ac: 12,
    initMod: 2,
    saveProfs: ['int', 'wis'],
    skillProfs: { 'conocimiento-arcano': 1, investigacion: 1 },
    attacks: [{ name: 'Bastón', bonus: 1, damage: '1d6-1', damageType: 'contundente' }],
    spellAbility: 'int',
    slots: { 1: 4, 2: 2 },
    spells: ['Rayo abrasador', 'Proyectil mágico'],
    hitDice: { d6: 3 },
  },
];

async function createCharacter(p, spec) {
  const c = p.client;
  const characterId = await c.mutation(fn('characters:create'), {
    name: spec.name,
    species: spec.species,
    classes: [{ name: spec.className, level: 3 }],
    hpMax: spec.hpMax,
    ac: spec.ac,
    initMod: spec.initMod,
    speed: 9,
  });
  const save = (data) => c.mutation(fn('characters:saveStep'), { characterId, data });
  await save({
    step: 1,
    name: spec.name,
    species: spec.species,
    classes: [{ name: spec.className, level: 3 }],
  });
  await save({ step: 2, abilities: spec.abilities });
  await save({ step: 3, hpMax: spec.hpMax, ac: spec.ac, speed: 9, initMod: spec.initMod });
  await save({ step: 4, saveProfs: spec.saveProfs, skillProfs: spec.skillProfs });
  await save({ step: 5, attacks: spec.attacks });
  const spells = [];
  for (const nameEs of spec.spells ?? []) {
    const res = await c.query(fn('catalog:listSpells'), { search: nameEs });
    const found = res.items.find((s) => s.source === 'srd' && s.nameEs === nameEs);
    if (!found) throw new Error(`No encuentro el conjuro «${nameEs}» en el SRD importado.`);
    spells.push({ source: 'srd', id: found.id, prepared: true });
    p.spellIds ??= {};
    p.spellIds[nameEs] = found.id;
  }
  await save({
    step: 6,
    spellAbility: spec.spellAbility,
    slots: Object.fromEntries(Object.entries(spec.slots ?? {}).map(([k, v]) => [String(k), v])),
    spells,
  });
  await save({ step: 7, features: `${spec.className} de nivel 3 (personaje de la prueba).` });
  await save({ step: 8, hitDice: spec.hitDice });
  await c.mutation(fn('characters:complete'), { characterId });
  return characterId;
}

async function prepare() {
  convexCli('env', 'set', 'MASTERMAX_DEV_SEED', '1');
  seeded = true;
  const sessions = JSON.parse(
    convexCli(
      'run',
      'devSeed:createUsers',
      JSON.stringify({ names: ['Master', ...CHARACTERS.map((c) => c.name)] }),
    ),
  );
  if (KEEP) writeFileSync(KEEP_FILE, JSON.stringify(sessions));
  master = newActor('Master', sessions[0]);
  players = CHARACTERS.map((spec, i) => {
    const p = newActor(spec.name, sessions[i + 1]);
    p.spec = spec;
    return p;
  });
  step('5 clientes independientes (Master + 4 jugadores), cada uno con su WebSocket y su sesión.');

  await master.client.mutation(fn('profiles:setDisplayName'), { displayName: 'Master (prueba)' });
  for (const p of players) {
    await p.client.mutation(fn('profiles:setDisplayName'), { displayName: `Jugador ${p.name}` });
  }
  ids.campaignId = await master.client.mutation(fn('campaigns:create'), {
    name: 'Aceptación fase 1 (prueba)',
  });
  const campaign = await master.client.query(fn('campaigns:get'), { campaignId: ids.campaignId });
  ids.inviteCode = campaign.inviteCode;
  for (const p of players) {
    await p.client.mutation(fn('campaigns:joinByInvite'), { code: ids.inviteCode });
  }
  step(`Master crea la campaña y los 4 jugadores se unen con el código de invitación.`);

  for (const p of players) {
    p.characterId = await createCharacter(p, p.spec);
    await p.client.mutation(fn('campaigns:linkCharacter'), {
      campaignId: ids.campaignId,
      characterId: p.characterId,
    });
  }
  step('Cada jugador crea un personaje completo de nivel 3 (con ataques y conjuros) y lo vincula.');

  // Bestiario: importa del SRD el guerrero goblin y el ogro.
  const importOne = async (nameEs) => {
    const res = await master.client.query(fn('catalog:listMonsters'), { search: nameEs });
    const srd = res.items.find((m) => m.source === 'srd' && m.nameEs === nameEs);
    if (!srd) throw new Error(`No encuentro «${nameEs}» en el SRD importado.`);
    return await master.client.mutation(fn('monsters:importSrd'), { monsterId: srd.id });
  };
  const goblinId = await importOne('Guerrero goblin');
  const ogreId = await importOne('Ogro');
  step('El Master importa del SRD el Guerrero goblin y el Ogro a su bestiario.');

  ids.encounterId = await master.client.mutation(fn('encounters:create'), {
    campaignId: ids.campaignId,
    name: 'Emboscada en el camino',
  });
  await master.client.mutation(fn('encounters:addMonsters'), {
    encounterId: ids.encounterId,
    monsterId: goblinId,
    quantity: 4,
  });
  await master.client.mutation(fn('encounters:addMonsters'), {
    encounterId: ids.encounterId,
    monsterId: ogreId,
    quantity: 1,
    hidden: true,
  });
  step('El Master prepara el encuentro: 4 goblins visibles y el Ogro oculto.');

  ids.sessionId = await master.client.mutation(fn('sessions:open'), {
    campaignId: ids.campaignId,
  });
  const session = await master.client.query(fn('sessions:get'), { sessionId: ids.sessionId });
  ids.code = session.code;
  await master.client.mutation(fn('sessions:heartbeat'), { sessionId: ids.sessionId });
  master.heartbeat = setInterval(() => {
    master.client.mutation(fn('sessions:heartbeat'), { sessionId: ids.sessionId }).catch(() => {});
  }, 15_000);
  for (const p of players) {
    await p.client.mutation(fn('sessions:join'), { code: ids.code, characterId: p.characterId });
    subscribePlayer(p);
    await p.client.mutation(fn('sessions:heartbeat'), { sessionId: ids.sessionId });
  }
  // El lobby del Master ve a los 4 jugadores conectados.
  const lobby = await master.client.query(fn('sessions:get'), { sessionId: ids.sessionId });
  const connected = lobby.players.filter((x) => Date.now() - x.lastSeen < 45_000).length;
  step(
    `Abre la sesión; los 4 jugadores entran con su personaje y laten (el lobby ve ${connected}).`,
  );

  // Un encuentro preparado es invisible para los jugadores.
  const p0 = players[0];
  const pre = await p0.client.query(fn('combat:playerView'), { encounterId: ids.encounterId });
  const preLog = await p0.client.query(fn('combat:playerLog'), { encounterId: ids.encounterId });
  sub(
    2,
    pre === null && preLog.length === 0,
    'Con el encuentro en preparación, `playerView` y `playerLog` de un jugador vienen vacíos.',
  );
  if (connected !== 4) throw new Error(`El lobby debería ver 4 jugadores y ve ${connected}.`);
}

/* ------------------------------------------------------------------ */
/* Acciones de personajes y monstruos                                  */
/* ------------------------------------------------------------------ */

const byName = (view, name) => view.combatants.find((c) => c.name === name);
const isOgre = (c) => /\bogro\b/i.test(c.name);
const alive = (c) => c.hp > 0 && c.dead !== true && !c.defeated;
const pendingOf = (c, kind) => (c.pending ?? []).find((x) => x.kind === kind);

/** Un jugador ataca con su cliente y, si acierta, tira el daño y lo aplica con `rollEventId`. */
async function pcAttack(p, view, target, o) {
  const phys = o.physical !== undefined;
  const attack = await act(`${p.name}: ataque`, p, 'combat:roll', {
    encounterId: ids.encounterId,
    combatantId: p.combatantId,
    kind: 'attack',
    label: o.label,
    bonus: o.bonus,
    ...(phys ? { source: 'physical', physical: [o.physical.d20] } : {}),
  });
  trackRoll('ataque', phys ? 'physical' : 'app', p, attack.eventId);
  const hit = attack.critical || (!attack.fumble && attack.total >= target.ac);
  if (!hit) return { hit: false, attack };
  const dmg = await act(`${p.name}: daño`, p, 'combat:roll', {
    encounterId: ids.encounterId,
    combatantId: p.combatantId,
    kind: 'damage',
    label: o.label,
    formula: o.formula,
    damageType: o.damageType,
    critical: attack.critical,
    ...(phys && !attack.critical ? { source: 'physical', physicalDice: o.physical.dice } : {}),
  });
  trackRoll('daño', phys && !attack.critical ? 'physical' : 'app', p, dmg.eventId);
  const applied = await act(`${p.name}: aplicar daño`, p, 'combat:applyDamage', {
    combatantId: target._id,
    rollEventId: dmg.eventId,
  });
  return { hit: true, attack, dmg, applied };
}

/** El Master actúa por un monstruo: tirada de ataque y, si acierta (o `force`), daño aplicado. */
async function monsterAttack(att, target, o) {
  const phys = o.physical !== undefined;
  const attack = await act(`${att.name}: ataque`, master, 'combat:roll', {
    encounterId: ids.encounterId,
    combatantId: att._id,
    kind: 'attack',
    label: o.label,
    bonus: o.bonus,
    ...(phys ? { source: 'physical', physical: [o.physical.d20] } : {}),
  });
  trackRoll('ataque', phys ? 'physical' : 'app', master, attack.eventId);
  const hit = o.force === true || attack.critical || (!attack.fumble && attack.total >= target.ac);
  if (!hit) return { hit: false, attack };
  const critical = attack.critical === true;
  const dmg = await act(`${att.name}: daño`, master, 'combat:roll', {
    encounterId: ids.encounterId,
    combatantId: att._id,
    kind: 'damage',
    label: o.label,
    formula: o.formula,
    damageType: o.damageType,
    critical,
    ...(phys && !critical ? { source: 'physical', physicalDice: o.physical.dice } : {}),
  });
  trackRoll('daño', phys && !critical ? 'physical' : 'app', master, dmg.eventId);
  const applied = await act(`${att.name}: aplicar daño`, master, 'combat:applyDamage', {
    combatantId: target._id,
    rollEventId: dmg.eventId,
    sourceCombatantId: att._id,
  });
  return { hit: true, attack, dmg, applied };
}

/** Objetivo de los monstruos: el PJ de Aldric o Sombra con más PV (los otros son para las escenas). */
function monsterTarget(view) {
  const tanks = view.combatants.filter(
    (c) => c.kind === 'pc' && alive(c) && ['Aldric', 'Sombra'].includes(c.name),
  );
  tanks.sort((a, b) => b.hp - a.hp);
  return tanks[0] ?? view.combatants.find((c) => c.kind === 'pc' && alive(c)) ?? null;
}

const firstVisibleGoblin = (view) =>
  view.combatants.find((c) => c.kind === 'monster' && !c.hidden && !c.defeated && !isOgre(c));

async function resolveDeath(p, source, d20) {
  const r = await act(`${p.name}: salvación contra muerte`, p, 'combat:resolvePending', {
    combatantId: p.combatantId,
    kind: 'death',
    ...(source === 'physical' ? { source: 'physical', physical: [d20] } : {}),
  });
  trackRoll('salvación', source, p, r.eventId);
  return r;
}

async function pcTurn(p, view, cur, round) {
  let me = cur;
  if (pendingOf(me, 'death')) {
    if (p.name === 'Zephyr') {
      // Mientras tenga la salvación contra muerte pendiente no puede pasar el turno.
      let blocked = null;
      try {
        await p.client.mutation(fn('combat:nextTurn'), {
          encounterId: ids.encounterId,
          expectedCombatantId: me._id,
        });
      } catch (e) {
        blocked = errText(e);
      }
      if (!state.blockedChecked) {
        state.blockedChecked = true;
        sub(
          4,
          blocked !== null,
          `Con la salvación pendiente no puede pasar el turno («${blocked}»).`,
        );
      }
      const d20 = round === 2 ? 14 : 5;
      const r = await resolveDeath(p, 'physical', d20);
      doc.stats.deathSaves ??= [];
      doc.stats.deathSaves.push({ round, d20, ...r });
    } else {
      await resolveDeath(p, 'app');
    }
    view = await masterView();
    me = view.combatants.find((c) => c._id === cur._id);
  }
  if (!alive(me)) return;

  if (p.name === 'Aldric') {
    const target = firstVisibleGoblin(view);
    if (target) {
      await pcAttack(p, view, target, {
        label: 'Espada larga',
        bonus: 5,
        formula: '1d8+3',
        damageType: 'cortante',
      });
    }
    if (round === 2) {
      // Salvación digital (el Master pide una salvación de Destreza).
      const r = await act('Aldric: salvación', p, 'combat:roll', {
        encounterId: ids.encounterId,
        combatantId: p.combatantId,
        kind: 'save',
        label: 'Destreza',
        bonus: 1,
        dc: 12,
      });
      trackRoll('salvación', 'app', p, r.eventId);
    }
  } else if (p.name === 'Sombra') {
    const target = firstVisibleGoblin(view);
    if (target) {
      const physical = round <= 2 ? { d20: 14, dice: 5 } : undefined;
      await pcAttack(p, view, target, {
        label: 'Estoque',
        bonus: 5,
        formula: '1d8+3',
        damageType: 'perforante',
        physical,
      });
    }
  } else if (p.name === 'Mirelle') {
    if (round === 1) {
      const r = await act('Mirelle: lanza Bendición', p, 'combat:castSpell', {
        combatantId: p.combatantId,
        spellId: p.spellIds['Bendición'],
      });
      state.blessCast = r;
    } else if (round === 3 && !state.healed) {
      await healZephyr(p);
    } else {
      const target = firstVisibleGoblin(view);
      if (target) {
        await pcAttack(p, view, target, {
          label: 'Maza',
          bonus: 3,
          formula: '1d6+1',
          damageType: 'contundente',
        });
      }
    }
  } else if (p.name === 'Zephyr') {
    const target = firstVisibleGoblin(view);
    if (target) {
      await act('Zephyr: lanza Rayo abrasador', p, 'combat:castSpell', {
        combatantId: p.combatantId,
        spellId: p.spellIds['Rayo abrasador'],
        castLevel: 2,
      });
      await pcAttack(p, view, target, {
        label: 'Rayo abrasador',
        bonus: 5,
        formula: '2d6',
        damageType: 'fuego',
      });
    }
  }
}

/** Mirelle lanza Curar heridas y cura a Zephyr, que estaba a 0 PV. */
async function healZephyr(mirelle) {
  const view = await masterView();
  const z = byName(view, 'Zephyr');
  if (z.hp !== 0 || z.dead === true) return;
  await act('Mirelle: lanza Curar heridas', mirelle, 'combat:castSpell', {
    combatantId: mirelle.combatantId,
    spellId: mirelle.spellIds['Curar heridas'],
  });
  const before = {
    saves: { ...z.deathSaves },
    conditions: z.conditions.map((c) => c.conditionKey),
  };
  const healed = await act('Mirelle: cura a Zephyr', mirelle, 'combat:heal', {
    combatantId: z._id,
    amount: 9,
  });
  state.healed = true;
  sub(
    4,
    before.saves.successes >= 1 && before.saves.failures >= 1,
    `Antes de curarlo hizo salvaciones contra muerte en su turno: ${before.saves.successes} éxito(s) y ${before.saves.failures} fallo(s).`,
  );
  const after = byName(await masterView(), 'Zephyr');
  doc.stats.heal = { before, healed, after };
  sub(
    4,
    healed.revived === true &&
      after.hp === 9 &&
      after.deathSaves.successes === 0 &&
      after.deathSaves.failures === 0 &&
      after.pending === undefined &&
      !after.conditions.some((c) => c.conditionKey === 'unconscious'),
    `Mirelle lo cura: vuelve consciente con ${after.hp} PV, salvaciones reiniciadas (${after.deathSaves.successes} éxitos, ${after.deathSaves.failures} fallos), sin Inconsciente.`,
  );
}

async function monsterTurn(view, cur, round) {
  const ogre = isOgre(cur);
  const firstOfRound = !state.firstMonsterTurn.has(round);
  state.firstMonsterTurn.add(round);

  // Ronda 2: el Master aplica un daño mal aplicado a Mirelle (concentrada) y lo deshace.
  if (round === 2 && !state.undoDone) {
    state.undoDone = true;
    await undoScenario(view);
    view = await masterView();
  }

  // Ronda 1: el primer goblin deja a Zephyr a 0 PV.
  if (round === 1 && !ogre && !state.zephyrDown) {
    state.zephyrDown = true;
    const z = byName(view, 'Zephyr');
    const attack = await act(`${cur.name}: ataque`, master, 'combat:roll', {
      encounterId: ids.encounterId,
      combatantId: cur._id,
      kind: 'attack',
      label: 'Cimitarra',
      bonus: 4,
    });
    trackRoll('ataque', 'app', master, attack.eventId);
    const dmg = await act(`${cur.name}: aplicar daño`, master, 'combat:applyDamage', {
      combatantId: z._id,
      amount: z.hp,
      damageType: 'cortante',
      sourceCombatantId: cur._id,
    });
    doc.stats.fall = { round, hpBefore: z.hp, result: dmg };
    sub(
      4,
      dmg.droppedToZero === true && dmg.dead !== true,
      `Zephyr cae a 0 PV en la ronda ${round} (de ${z.hp} PV a 0, no muere).`,
    );
    return;
  }

  const target = monsterTarget(view);
  if (target === null) return;

  if (ogre) {
    if (round === 1) {
      // Oculto: Aldric recibe el daño sin que el texto público nombre al origen.
      await monsterAttack(cur, byName(view, 'Aldric'), {
        label: 'Garrote grande',
        bonus: 6,
        formula: '2d8+4',
        damageType: 'contundente',
        physical: { d20: 12, dice: 9 },
        force: true,
      });
    } else if (round === 2) {
      await ogreHitsMirelle(view, cur);
    } else {
      await monsterAttack(cur, target, {
        label: 'Garrote grande',
        bonus: 6,
        formula: '2d8+4',
        damageType: 'contundente',
        physical: { d20: 13, dice: 8 },
      });
    }
    return;
  }
  void firstOfRound;
  await monsterAttack(cur, target, {
    label: 'Cimitarra',
    bonus: 4,
    formula: '1d6+2',
    damageType: 'cortante',
  });
}

/** Ronda 2: el Ogro (ya revelado) golpea a Mirelle y su concentración se rompe. */
async function ogreHitsMirelle(view, ogre) {
  const mirelle = byName(view, 'Mirelle');
  const mp = players.find((x) => x.name === 'Mirelle');
  const concentratingBefore = mirelle.concentration;
  const r = await monsterAttack(ogre, mirelle, {
    label: 'Garrote grande',
    bonus: 6,
    formula: '2d8+4',
    damageType: 'contundente',
    physical: { d20: 15, dice: 10 },
    force: true,
  });
  const afterHit = byName(await masterView(), 'Mirelle');
  const pend = pendingOf(afterHit, 'concentration');
  const playerSees = (mp.view.combatants.find((c) => c.isMine)?.pending ?? []).find(
    (x) => x.kind === 'concentration',
  );
  sub(
    5,
    concentratingBefore === 'Bendición' && pend !== undefined && playerSees !== undefined,
    `Mirelle se concentra en ${concentratingBefore}; el Ogro le hace ${r.applied.adjusted} de daño y queda pendiente una salvación de Constitución (CD ${pend?.dc}), visible para ella.`,
  );
  const save = await act('Mirelle: salvación de concentración', mp, 'combat:resolvePending', {
    combatantId: mp.combatantId,
    kind: 'concentration',
    source: 'physical',
    physical: [2],
  });
  trackRoll('salvación', 'physical', mp, save.eventId);
  const after = byName(await masterView(), 'Mirelle');
  const playerAfter = mp.view.combatants.find((c) => c.isMine);
  doc.stats.concentration = { save, dc: pend?.dc, hpAfter: after.hp };
  sub(
    5,
    save.success === false &&
      after.concentration === undefined &&
      pendingOf(after, 'concentration') === undefined &&
      playerAfter.concentration === undefined,
    `Con dado físico saca 2 (total ${save.total}) contra CD ${save.dc}: falla y la concentración se rompe (Master y jugador ya no ven concentración).`,
  );
}

/** Daño mal aplicado a Mirelle (concentrada) y Deshacer: el estado completo vuelve a ser el mismo. */
async function undoScenario(viewBefore) {
  const mirelle = byName(viewBefore, 'Mirelle');
  const mp = players.find((x) => x.name === 'Mirelle');
  const stripV = (v) => {
    const { version, ...rest } = v.encounter;
    void version;
    return { encounter: rest, combatants: v.combatants };
  };
  const before = stripV(viewBefore);
  const publicBefore = canon(mp.view.combatants);
  const wrong = await act('Master: daño mal aplicado a Mirelle', master, 'combat:applyDamage', {
    combatantId: mirelle._id,
    amount: 9, // el Master quería escribir 2
    damageType: 'cortante',
  });
  const mid = stripV(await masterView());
  const changed = canon(mid) !== canon(before);
  const undone = await act('Master: deshacer', master, 'combat:undo', {
    encounterId: ids.encounterId,
    eventId: wrong.eventId,
  });
  const afterView = await masterView();
  const after = stripV(afterView);
  const same = canon(after) === canon(before);
  await waitFor(() => canon(mp.view.combatants) === publicBefore, 'la vista pública tras deshacer');
  const m0 = byName(viewBefore, 'Mirelle');
  const m1 = byName(afterView, 'Mirelle');
  doc.stats.undo = {
    wrong,
    undone,
    before: m0,
    mid: byName(await masterView(), 'Mirelle'),
    after: m1,
  };
  sub(
    6,
    changed && wrong.concentrationDc !== null,
    `El daño mal aplicado (9 en lugar de 2) deja a Mirelle en ${m0.hp - 9} PV y con una salvación de concentración pendiente (CD ${wrong.concentrationDc}).`,
  );
  sub(
    6,
    undone.undone === true && same,
    `Tras Deshacer, el estado completo de los ${before.combatants.length} combatientes (y del encuentro, salvo su versión) es idéntico al anterior (Mirelle: ${m1.hp} PV, concentración «${m1.concentration}», sin tiradas pendientes).`,
  );
  sub(6, true, 'La vista pública de los jugadores también vuelve a ser idéntica a la anterior.');
}

/* ------------------------------------------------------------------ */
/* Revelar al Ogro (ronda 2) y comprobaciones de información oculta    */
/* ------------------------------------------------------------------ */

async function revealOgre(view) {
  const ogreC = view.combatants.find(isOgre);
  const r = await act('Master: revela al Ogro', master, 'combat:setHidden', {
    combatantId: ogreC._id,
    hidden: false,
  });
  state.revealed = true;
  const log = await snapshotMasterLog();
  state.revealVersion = log.find((e) => e.type === 'combatant_revealed')?.version ?? null;
  step(`Ronda 2: el Master revela al Ogro (evento ${r.eventId}).`);
}

const OGRE_FIELDS_FORBIDDEN = ['hp', 'hpMax', 'hpTemp', 'ac', 'attacks', 'actions', 'monsterId'];
const MONSTER_ALLOWED_KEYS = new Set([
  '_id',
  'name',
  'defeated',
  'retired',
  'token',
  'portrait',
  'conditions',
  'initiative',
  'kind',
  'hpStatus',
  'hpBarPct',
]);

function leakScan(initial) {
  const ogre = initial.ogre;
  const needles = [
    { label: 'id del combatiente Ogro', test: (s) => s.includes(ogre._id) },
    { label: 'id de su ficha de monstruo', test: (s) => s.includes(ogre.monsterId) },
    { label: 'nombre «Ogro»', test: (s) => /\bogro\b/i.test(s) },
    { label: 'PV exactos del Ogro (68)', test: (s) => /"(hp|hpMax)"\s*:\s*68\b/.test(s) },
    { label: 'CA del Ogro (11)', test: (s) => /"ac"\s*:\s*11\b/.test(s) },
    { label: 'sus ataques («Garrote grande»)', test: (s) => /garrote grande/i.test(s) },
  ];
  if (ogre.token?.kind === 'pool') {
    needles.push({
      label: `su token (${ogre.token.key})`,
      test: (s) => s.includes(`"key":"${ogre.token.key}"`),
    });
  } else if (ogre.token?.kind === 'upload') {
    needles.push({ label: 'su storageId', test: (s) => s.includes(ogre.token.storageId) });
  }
  return needles;
}

function scanActor(actor, needles, until) {
  const hits = [];
  let frames = 0;
  let captures = 0;
  let bytes = 0;
  for (const f of actor.frames) {
    if (f.t >= until) continue;
    frames++;
    bytes += f.data.length;
    for (const n of needles) if (n.test(f.data)) hits.push({ where: 'red', what: n.label });
  }
  for (const c of actor.captures) {
    if (c.t >= until) continue;
    captures++;
    for (const n of needles) {
      if (n.test(c.json)) hits.push({ where: `query ${c.q}`, what: n.label });
    }
  }
  return { hits, frames, captures, bytes };
}

async function hiddenInfoChecks(initial) {
  const needles = leakScan(initial);
  const until = state.tRevealStart;
  const rows = [];
  for (const p of players) rows.push({ p, ...scanActor(p, needles, until) });
  const totalFrames = rows.reduce((s, r) => s + r.frames, 0);
  const totalCaps = rows.reduce((s, r) => s + r.captures, 0);
  const totalBytes = rows.reduce((s, r) => s + r.bytes, 0);
  const totalHits = rows.reduce((s, r) => s + r.hits.length, 0);
  doc.stats.scan = { frames: totalFrames, captures: totalCaps, bytes: totalBytes };
  sub(
    2,
    totalHits === 0,
    `Antes de revelarlo, ${totalCaps} actualizaciones de query y ${totalFrames} mensajes crudos del WebSocket (${(totalBytes / 1024).toFixed(0)} KB) de los 4 jugadores: 0 coincidencias con ${needles.map((n) => n.label).join('; ')}.`,
  );
  // Control positivo: el mismo escáner SÍ lo encuentra donde debe estar.
  const masterRes = scanActor(master, needles, until);
  const masterFound = new Set(masterRes.hits.map((h) => h.what));
  sub(
    2,
    masterFound.size >= 4,
    `Control positivo: el mismo escáner aplicado al tráfico del Master encuentra ${masterFound.size} de ${needles.length} de esos datos (el escáner funciona).`,
  );
  // Estructura de cada `playerView` recibida (nunca documentos crudos).
  let views = 0;
  let badKeys = [];
  let pendingLeak = 0;
  for (const p of players) {
    for (const c of p.captures.filter((x) => x.q === 'playerView')) {
      const v = JSON.parse(c.json);
      if (v === null) continue;
      views++;
      for (const m of v.combatants) {
        if (m.kind === 'monster') {
          for (const k of Object.keys(m)) {
            if (!MONSTER_ALLOWED_KEYS.has(k)) badKeys.push(k);
          }
          for (const k of OGRE_FIELDS_FORBIDDEN) if (k in m) badKeys.push(k);
        } else if (!m.isMine && 'pending' in m) pendingLeak++;
      }
    }
  }
  badKeys = [...new Set(badKeys)];
  sub(
    2,
    badKeys.length === 0 && pendingLeak === 0,
    `En las ${views} vistas de jugador recibidas ningún monstruo trae PV, CA ni ataques (solo estado cualitativo), ni las tiradas pendientes de otros PJ.`,
  );

  // Un jugador no puede leer el encuentro del Master ni actuar sobre el Ogro oculto.
  const p0 = players[0];
  const denied = [];
  const probe = async (label, run, okIf) => {
    let outcome;
    try {
      const r = await run();
      outcome = okIf(r) ? 'null' : `DATOS (${JSON.stringify(r).slice(0, 60)})`;
    } catch (e) {
      outcome = `error «${errText(e).slice(0, 70)}»`;
    }
    denied.push({ label, outcome, ok: outcome === 'null' || outcome.startsWith('error') });
  };
  await probe(
    'combat.masterView',
    () => p0.client.query(fn('combat:masterView'), { encounterId: ids.encounterId }),
    (r) => r === null,
  );
  await probe(
    'combat.masterLog',
    () => p0.client.query(fn('combat:masterLog'), { encounterId: ids.encounterId }),
    (r) => r === null,
  );
  await probe(
    'encounters.get',
    () => p0.client.query(fn('encounters:get'), { encounterId: ids.encounterId }),
    (r) => r === null,
  );
  await probe(
    'encounters.listForCampaign',
    () => p0.client.query(fn('encounters:listForCampaign'), { campaignId: ids.campaignId }),
    (r) => r === null,
  );
  await probe(
    'combat.applyDamage al Ogro oculto',
    () =>
      p0.client.mutation(fn('combat:applyDamage'), { combatantId: initial.ogre._id, amount: 5 }),
    () => false,
  );
  await probe(
    'combat.setHidden del Ogro',
    () =>
      p0.client.mutation(fn('combat:setHidden'), { combatantId: initial.ogre._id, hidden: false }),
    () => false,
  );
  sub(
    2,
    denied.every((d) => d.ok),
    `Un jugador recibe error o null al llamar a: ${denied.map((d) => `${d.label} (${d.outcome})`).join('; ')}.`,
  );
}
/** Tras revelarlo y al terminar: el Ogro aparece sin PV ni ataques y su historial oculto no existe. */
async function postRevealChecks(initial) {
  const afterRes = players.map((p) => scanActor(p, leakScan(initial), Infinity));
  const afterFound = new Set(afterRes.flatMap((r) => r.hits.map((h) => h.what)));
  sub(
    2,
    afterFound.has('nombre «Ogro»') && afterFound.has('id del combatiente Ogro'),
    'Control positivo: tras revelarlo, el mismo escáner sí encuentra su nombre y su id en el tráfico de los jugadores.',
  );

  const p0 = players[0];
  const view = p0.view;
  const o = view.combatants.find((c) => c._id === initial.ogre._id);
  const keys = o ? Object.keys(o).sort() : [];
  sub(
    2,
    o !== undefined &&
      o.kind === 'monster' &&
      typeof o.hpStatus === 'string' &&
      !('hp' in o) &&
      !('ac' in o) &&
      !('attacks' in o),
    `Tras revelarlo aparece como «${o?.name}» solo con estado cualitativo («${o?.hpStatus}», barra ${o?.hpBarPct}%), sin PV exactos, CA ni ataques (campos: ${keys.join(', ')}).`,
  );

  const mlog = await snapshotMasterLog();
  const publicLog = await p0.client.query(fn('combat:playerLog'), { encounterId: ids.encounterId });
  const rv = state.revealVersion;
  // Eventos del Ogro mientras estaba oculto: sus tiradas (texto privado «Ogro: …»), y los que lo nombran.
  const hiddenEvents = mlog.filter((e) => e.version < rv && /\bogro\b/i.test(e.text));
  const oName = initial.ogre.name;
  const hiddenRolls = hiddenEvents.filter((e) => e.text.startsWith(`${oName}:`));
  const hiddenInPublic = publicLog.filter((e) => e.version < rv);
  const namedBefore = hiddenInPublic.filter((e) => /\bogro\b/i.test(e.text));
  const rollVersions = new Set(hiddenRolls.map((e) => e.version));
  const rollsLeaked = publicLog.filter((e) => rollVersions.has(e.version));
  const enemyTurns = hiddenInPublic.filter((e) => /Turno de los enemigos/.test(e.text));
  sub(
    2,
    hiddenRolls.length > 0 && rollsLeaked.length === 0 && namedBefore.length === 0,
    `En el registro del Master hay ${hiddenEvents.length} eventos que nombran al Ogro mientras estaba oculto (${hiddenRolls.length} son sus tiradas); en el \`playerLog\` ninguna de esas tiradas aparece, y ninguna de las ${hiddenInPublic.length} líneas públicas anteriores a revelarlo nombra al Ogro. El daño que hizo oculto aparece sin origen.`,
  );
  const afterNames = publicLog.filter((e) => e.version >= rv && /\bogro\b/i.test(e.text));
  sub(
    2,
    afterNames.some((e) => e.text.startsWith(`Aparece ${oName}`)),
    `Al revelarlo, el registro público escribe «${afterNames.find((e) => e.text.startsWith(`Aparece ${oName}`))?.text}».`,
  );
  note(
    2,
    `Por diseño (§7), cuando le toca a un monstruo oculto el registro público dice «Turno de los enemigos» (${enemyTurns.length} ${enemyTurns.length === 1 ? 'vez' : 'veces'} antes de revelarlo): un jugador puede deducir que hay un enemigo que no ve, pero no cuál es.`,
  );
  const hiddenDamage = mlog.filter(
    (e) => e.version < rv && e.type === 'damage' && e.text.startsWith(`${oName} hace`),
  );
  if (hiddenDamage.length > 0) {
    const pub = publicLog.find((e) => e.version === hiddenDamage[0].version);
    note(
      2,
      `Ejemplo: registro del Master «${hiddenDamage[0].text}» → registro público «${pub?.text ?? '(sin entrada)'}».`,
    );
    doc.stats.hiddenDamageExample = { master: hiddenDamage[0].text, public: pub?.text };
  }
  doc.stats.publicLogFull = publicLog;
}

/* ------------------------------------------------------------------ */
/* Escenario                                                           */
/* ------------------------------------------------------------------ */

async function startCombat() {
  await master.client.mutation(fn('combat:startCombat'), { encounterId: ids.encounterId });
  await waitFor(
    () => players.every((p) => p.view !== null && p.combatantId !== null),
    'que los 4 jugadores vean el combate',
  );
  const view = await masterView();
  const pcs = view.combatants.filter((c) => c.kind === 'pc');
  const ogreC = view.combatants.find(isOgre);
  if (pcs.length !== 4) throw new Error(`Deberían entrar 4 PJ y entraron ${pcs.length}.`);
  step(
    `Comienza el combate: entran ${pcs.length} PJ y ${view.combatants.length - pcs.length} monstruos.`,
  );
  return { ogre: ogreC };
}

async function rollInitiatives() {
  const spec = {
    Aldric: {},
    Mirelle: {},
    Sombra: { source: 'physical', mode: 'advantage', physical: [9, 16] },
    Zephyr: { source: 'physical', physical: [20] },
  };
  for (const p of players) {
    const r = await act(`${p.name}: iniciativa`, p, 'combat:rollInitiative', {
      combatantId: p.combatantId,
      ...spec[p.name],
    });
    trackRoll('iniciativa', spec[p.name].source ?? 'app', p, r.eventId);
  }
  await act('Master: comienzan las rondas', master, 'combat:beginRounds', {
    encounterId: ids.encounterId,
  });
  step(
    'Iniciativa: Aldric y Mirelle con dado de la app; Sombra (con ventaja) y Zephyr con dado físico.',
  );
}

/** Reconexión: un cliente nuevo recibe un estado igual al del servidor. */
async function reopenApp(p) {
  const t0 = now();
  p.client = makeClient(p);
  allClients.add(p.client);
  p.view = null;
  p.log = null;
  p.combatSubscribed = false;
  p.history = [];
  subscribePlayer(p);
  await waitFor(() => p.view !== null && p.log !== null, 'que la app reabierta reciba su estado');
  p.connected = true;
  const firstViewMs = now() - t0;
  const server = await masterView();
  const cur = server.combatants.find((c) => c._id === server.encounter.currentCombatantId);
  const expectedCurrent = cur.hidden ? null : cur._id;
  const mismatches = [];
  const v = p.view;
  if (v.encounter.round !== server.encounter.round) mismatches.push('ronda');
  if (v.encounter.version !== server.encounter.version) mismatches.push('versión');
  if (v.encounter.currentCombatantId !== expectedCurrent) mismatches.push('turno');
  for (const c of server.combatants.filter((x) => !x.hidden)) {
    const seen = v.combatants.find((x) => x._id === c._id);
    if (!seen) {
      mismatches.push(`falta ${c.name}`);
      continue;
    }
    if (c.kind === 'pc') {
      if (seen.hp !== c.hp) mismatches.push(`PV de ${c.name}`);
      if (seen.hpTemp !== c.hpTemp) mismatches.push(`PV temporales de ${c.name}`);
      if (canon(seen.deathSaves) !== canon(c.deathSaves))
        mismatches.push(`salvaciones de ${c.name}`);
      if (seen.concentration !== c.concentration) mismatches.push(`concentración de ${c.name}`);
    }
  }
  if (v.combatants.length !== server.combatants.filter((x) => !x.hidden).length) {
    mismatches.push('número de combatientes');
  }
  const peer = players.find((x) => x !== p && x.connected);
  const sameLog = await waitFor(() => canon(p.log) === canon(peer.log), 'registro', 3000).then(
    () => true,
    () => false,
  );
  const mine = v.combatants.find((c) => c.isMine);
  sub(
    7,
    mismatches.length === 0,
    `${p.name} cierra la app durante la ronda ${v.encounter.round} y vuelve con un cliente nuevo: su primera vista (a los ${firstViewMs.toFixed(0)} ms) coincide con el servidor en ronda ${v.encounter.round}, turno ${cur.hidden ? 'de los enemigos' : cur.name}, versión ${v.encounter.version} y los PV de los ${v.combatants.filter((c) => c.kind === 'pc').length} PJ${mismatches.length ? ` (difiere: ${mismatches.join(', ')})` : ''}.`,
  );
  sub(
    7,
    sameLog && p.log.length > 0,
    `Su registro público (${p.log.length} líneas) es idéntico al de otro jugador conectado.`,
  );
  sub(
    7,
    mine !== undefined && mine.isMine,
    'Recupera su propio personaje (`isMine`) sin recargar nada a mano.',
  );
  doc.stats.reconnect = { firstViewMs, round: v.encounter.round, version: v.encounter.version };
}

async function playRounds(initial) {
  let lastRound = 1;
  let guard = 0;
  while (guard++ < 120) {
    const view = await masterView();
    const round = view.encounter.round;
    const cur = view.combatants.find((c) => c._id === view.encounter.currentCombatantId);
    if (cur === undefined) throw new Error('No hay turno actual.');
    const order = view.combatants.filter(
      (c) => !(c.defeated || c.dead === true || c.retired === true),
    );
    const isLastOfRound3 = round === 3 && order[order.length - 1]._id === cur._id;
    const p = players.find((x) => x.combatantId === cur._id);
    console.log(`  Ronda ${round} · turno de ${cur.name}${cur.hidden ? ' (oculto)' : ''}`);

    // Ronda 3: un jugador cierra la app justo al empezar y vuelve después de un turno.
    let closer = null;
    if (round === 3 && state.closedApp === null && !isLastOfRound3) {
      closer = players.find((x) => x.name === 'Aldric' && x !== p) ?? players.find((x) => x !== p);
      state.closedApp = closer.name;
      closer.connected = false;
      unsubscribePlayer(closer);
      await closer.client.close();
      step(`Ronda 3: ${closer.name} cierra la app (su cliente se desconecta).`);
    }

    if (p) await pcTurn(p, view, cur, round);
    else await monsterTurn(view, cur, round);

    if (round === 3 && state.healed === false && isLastOfRound3) {
      await healZephyr(players.find((x) => x.name === 'Mirelle'));
    }
    if (isLastOfRound3) break;

    const passer = p ?? master;
    const res = await act(`${cur.name}: pasar turno`, passer, 'combat:nextTurn', {
      encounterId: ids.encounterId,
      expectedCombatantId: cur._id,
    });
    if (res.changed !== true) throw new Error(`nextTurn no cambió el turno tras ${cur.name}.`);
    doc.stats.turns = (doc.stats.turns ?? 0) + 1;

    if (closer !== null) await reopenApp(closer);
    if (res.round !== lastRound) {
      lastRound = res.round;
      await snapshotMasterLog();
      if (res.round === 2 && !state.revealed) {
        state.tRevealStart = now();
        await hiddenInfoChecks(initial);
        await revealOgre(await masterView());
      }
    }
  }
  if (guard >= 120) throw new Error('El escenario no terminó (demasiados turnos).');
}

async function endAndVerify() {
  const view = await masterView();
  const pcs = view.combatants.filter((c) => c.kind === 'pc');
  await act('Master: termina el combate', master, 'combat:endCombat', {
    encounterId: ids.encounterId,
  });
  const rows = [];
  let allOk = true;
  for (const c of pcs) {
    const p = players.find((x) => x.combatantId === c._id);
    await waitFor(() => p.view?.encounter.status === 'ended', `fin del combate de ${p.name}`);
    const ch = await p.client.query(fn('characters:get'), { characterId: p.characterId });
    const ok =
      ch.hp === c.hp && ch.hpTemp === c.hpTemp && canon(ch.deathSaves) === canon(c.deathSaves);
    allOk &&= ok;
    rows.push({ name: c.name, hpMax: c.hpMax, combat: c.hp, sheet: ch.hp, slots: ch.slots, ok });
  }
  doc.stats.endRows = rows;
  sub(
    7,
    allOk,
    `Al terminar el combate, los PV de los 4 personajes quedan en su hoja: ${rows.map((r) => `${r.name} ${r.sheet}/${r.hpMax}`).join(', ')}.`,
  );
  const mirelle = rows.find((r) => r.name === 'Mirelle');
  const zephyr = rows.find((r) => r.name === 'Zephyr');
  sub(
    7,
    mirelle.slots['1']?.used === 2 && zephyr.slots['2']?.used === 1,
    `Los espacios de conjuro gastados quedan en la hoja (Mirelle: ${mirelle.slots['1']?.used}/4 de nivel 1; Zephyr: ${zephyr.slots['2']?.used}/2 de nivel 2).`,
  );
  await waitFor(
    () => players.every((p) => p.active === null),
    'que el combate deje de estar activo',
  );
  const stillActive = players.every((p) => p.active === null);
  sub(7, stillActive, 'Los jugadores dejan de ver un combate activo en la sesión.');
}

/* ------------------------------------------------------------------ */
/* Condiciones 1 y 3 a partir de lo medido                             */
/* ------------------------------------------------------------------ */

function evaluateLatency() {
  const turns = doc.latencies.filter((l) => l.fn === 'combat:nextTurn');
  const g = summary(turns.map((l) => l.ms));
  const perPlayer = players.map((p) => ({
    name: p.name,
    ...summary(turns.filter((l) => l.player === p.name).map((l) => l.ms)),
  }));
  const others = summary(doc.latencies.filter((l) => l.fn !== 'combat:nextTurn').map((l) => l.ms));
  const perAction = [...new Set(doc.latencies.map((l) => l.fn))].map((f) => ({
    fn: f,
    ...summary(doc.latencies.filter((l) => l.fn === f).map((l) => l.ms)),
  }));
  doc.stats.latency = { global: g, perPlayer, others, perAction };
  const fewer = perPlayer.filter((p) => p.n < g.n / players.length);
  if (fewer.length > 0) {
    note(
      1,
      `${fewer.map((p) => p.name).join(', ')} tiene menos muestras porque tenía la app cerrada durante un cambio de turno (§ condición 7).`,
    );
  }
  sub(
    1,
    g.n > 0 && g.p95 < BUDGET_P95_MS,
    `${g.n} recepciones de cambio de turno (${doc.stats.turns} turnos pasados): p50 ${ms(g.p50)}, p95 ${ms(g.p95)}, máx ${ms(g.max)} (límite p95 < ${BUDGET_P95_MS} ms).`,
  );
  sub(
    1,
    others.n > 0 && others.p95 < BUDGET_P95_MS,
    `Informativo (§10.5, "aplicar daño"): las demás acciones (${others.n} recepciones: tiradas, daño, conjuros…) dan p50 ${ms(others.p50)}, p95 ${ms(others.p95)}, máx ${ms(others.max)}.`,
  );
}

function evaluateRolls() {
  const categories = ['iniciativa', 'ataque', 'daño', 'salvación'];
  const matrix = {};
  for (const r of doc.rolls) {
    const e = doc.masterLog.get(r.eventId);
    const text = e?.text ?? '';
    const marker = r.source === 'physical' ? 'dado físico' : 'dado de la app';
    const logged = text.includes(marker);
    const cell = (matrix[r.category] ??= { app: 0, physical: 0, bad: 0, example: {} });
    if (logged) {
      cell[r.source]++;
      cell.example[r.source] ??= text;
    } else cell.bad++;
  }
  doc.stats.rollMatrix = matrix;
  for (const cat of categories) {
    const c = matrix[cat];
    sub(
      3,
      c !== undefined && c.app > 0 && c.physical > 0 && c.bad === 0,
      `${cat}: ${c?.app ?? 0} con dado de la app y ${c?.physical ?? 0} con dado físico, todas con su origen en el registro del Master (${c?.bad ?? 0} sin él).`,
    );
  }
  const adv = [...doc.masterLog.values()].find(
    (e) => /iniciativa/.test(e.text) && /ventaja/.test(e.text),
  );
  sub(3, adv !== undefined, `Iniciativa con ventaja y dado físico: «${adv?.text}».`);
}

/* ------------------------------------------------------------------ */
/* Tests automáticos (condición 8)                                     */
/* ------------------------------------------------------------------ */

function runTests() {
  if (SKIP_TESTS) {
    note(8, 'No ejecutada: se pasó `--skip-tests`.');
    return;
  }
  console.log('- Ejecutando `npm test` (vitest)…');
  const dir = mkdtempSync(join(tmpdir(), 'mastermax-acc-'));
  const out = join(dir, 'vitest.json');
  try {
    execFileSync('npx', ['vitest', 'run', '--reporter=json', `--outputFile=${out}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    // Si hay fallos, el JSON se escribe igualmente; se evalúa abajo.
  }
  let json;
  try {
    json = JSON.parse(readFileSync(out, 'utf8'));
  } catch {
    sub(8, false, 'No se pudo leer el resultado de `npm test`.');
    return;
  }
  const rel = (f) =>
    f.slice(f.indexOf('mastermax/') + 'mastermax/'.length).replace(/^.*?(convex\/|src\/)/, '$1');
  const files = json.testResults.map((r) => ({
    file: rel(r.name),
    total: r.assertionResults.length,
    passed: r.assertionResults.filter((a) => a.status === 'passed').length,
  }));
  const rules = files.filter((f) => /^convex\/rules\/.*\.test\.ts$/.test(f.file));
  const permisos = files.filter((f) =>
    /^convex\/(access|combatHidden|combatPlayerScreen|combatMasterView|combatUndo|combatActions|combatScenario|combat|sessions|campaigns|encounters|bestiary|characters|account)\.test\.ts$/.test(
      f.file,
    ),
  );
  const sum = (xs, k) => xs.reduce((s, x) => s + x[k], 0);
  doc.tests = {
    total: json.numTotalTests,
    passed: json.numPassedTests,
    failed: json.numFailedTests,
    files: files.length,
    rules,
    permisos,
    hiddenFiles: files.filter((f) =>
      /combatHidden|combatPlayerScreen|combatMasterView|access\.test/.test(f.file),
    ),
  };
  sub(
    8,
    json.numFailedTests === 0 && json.numTotalTests > 0,
    `\`npm test\`: ${json.numPassedTests} de ${json.numTotalTests} tests pasan en ${files.length} archivos (${json.numFailedTests} fallos).`,
  );
  sub(
    8,
    rules.length > 0 && sum(rules, 'passed') === sum(rules, 'total'),
    `Reglas de §6 en \`convex/rules/\`: ${sum(rules, 'total')} tests en ${rules.length} archivos (${rules.map((r) => r.file.replace('convex/rules/', '').replace('.test.ts', '')).join(', ')}).`,
  );
  sub(
    8,
    permisos.length > 0 && sum(permisos, 'passed') === sum(permisos, 'total'),
    `Permisos e información oculta con \`convex-test\`: ${sum(permisos, 'total')} tests en ${permisos.length} archivos (${permisos.map((r) => r.file.replace('convex/', '').replace('.test.ts', '')).join(', ')}).`,
  );
}

/* ------------------------------------------------------------------ */
/* Documento                                                           */
/* ------------------------------------------------------------------ */

function gitInfo() {
  try {
    const hash = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
    const branch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
    const dirty =
      execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim() !== '';
    return `\`${hash}\` en la rama \`${branch}\`${dirty ? ' (con cambios de T12 sin confirmar)' : ''}`;
  } catch {
    return 'desconocida';
  }
}

const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

function setBriefs() {
  const st = doc.stats;
  if (st.latency) {
    const g = st.latency.global;
    check(1).brief =
      `nextTurn: p50 ${ms(g.p50)}, p95 ${ms(g.p95)}, máx ${ms(g.max)} en ${g.n} recepciones`;
  }
  if (st.scan) {
    check(2).brief =
      `0 coincidencias en ${st.scan.frames} mensajes de red y ${st.scan.captures} actualizaciones antes de revelarlo`;
  }
  if (st.rollMatrix) {
    check(3).brief = Object.entries(st.rollMatrix)
      .map(([k, m]) => `${k} ${m.app}+${m.physical}`)
      .join(', ');
  }
  if (st.deathSaves) {
    check(4).brief =
      `cae a 0 PV, salvaciones ${st.deathSaves.map((d) => (d.outcome === 'success' ? 'éxito' : 'fallo')).join(' y ')}, curado`;
  }
  if (st.concentration) check(5).brief = `CD ${st.concentration.dc}, falla con 2 físico`;
  if (st.undo) check(6).brief = 'estado de los 9 combatientes idéntico tras Deshacer';
  if (st.reconnect)
    check(7).brief =
      `primera vista en ${st.reconnect.firstViewMs.toFixed(0)} ms, igual al servidor`;
  if (doc.tests) check(8).brief = `${doc.tests.passed}/${doc.tests.total} tests`;
}

function writeDoc() {
  const date = new Date().toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const allOk = CHECKS.every((c) => statusOf(c) === 'PASA');
  const L = [];
  L.push('# Prueba de aceptación de la fase 1', '');
  L.push(
    `Resultado global: **${allOk ? 'PASA' : 'NO PASA'}**${doc.scenarioError ? ` (el escenario se interrumpió: ${esc(doc.scenarioError)})` : ''}.`,
    '',
  );
  L.push(`- **Fecha:** ${date}.`);
  L.push(`- **Versión:** ${gitInfo()}.`);
  L.push(
    `- **Entorno:** despliegue local de Convex (\`${url}\`), 5 clientes \`ConvexClient\` en una sola máquina (Master + 4 jugadores), cada uno con su WebSocket y su sesión de acceso. Node ${process.version}.`,
  );
  L.push(
    '- **Cómo se genera:** `npm run acceptance` (script `scripts/acceptance.mjs`). Cada ejecución crea sus cuentas de prueba, juega el escenario y las borra; este documento se reescribe entero.',
    '',
  );
  L.push('## Condiciones de aceptación (ESPECIFICACION §14)', '');
  L.push('| # | Condición | Resultado | Evidencia |', '|---|---|---|---|');
  for (const c of CHECKS) {
    const counts = c.subs.length
      ? `${c.subs.filter((s) => s.ok).length}/${c.subs.length} comprobaciones`
      : 'no se ejecutó';
    const ev = c.brief ? `${c.brief} (${counts})` : counts;
    L.push(`| ${c.id} | ${esc(c.title)} | **${statusOf(c)}** | ${esc(ev)} |`);
  }
  L.push('');
  L.push('## Escenario jugado', '');
  for (const s of doc.steps) L.push(`- ${s}`);
  if (doc.stats.turns !== undefined) {
    L.push(
      `- Se pasaron ${doc.stats.turns} turnos en 3 rondas (los jugadores terminan el suyo con \`nextTurn\` desde su cliente; el Master pasa los de los monstruos) y se terminó el combate.`,
    );
  }
  L.push('');
  L.push('## Detalle por condición', '');
  for (const c of CHECKS) {
    L.push(`### ${c.id}. ${c.title}: ${statusOf(c)}`, '');
    for (const s of c.subs) L.push(`- ${s.ok ? 'PASA' : '**FALLA**'}: ${s.text}`);
    for (const e of c.extra) L.push(`- Nota: ${e}`);
    if (c.id === 1 && doc.stats.latency) {
      const lt = doc.stats.latency;
      L.push(
        '',
        'Latencia de pasar turno (de la llamada a `nextTurn` a que el `playerView` del jugador recibe el cambio):',
        '',
      );
      L.push('| Jugador | Muestras | p50 | p95 | Máx |', '|---|---|---|---|---|');
      for (const p of lt.perPlayer) {
        L.push(`| ${p.name} | ${p.n} | ${ms(p.p50)} | ${ms(p.p95)} | ${ms(p.max)} |`);
      }
      L.push(
        `| **Global** | ${lt.global.n} | ${ms(lt.global.p50)} | ${ms(lt.global.p95)} | ${ms(lt.global.max)} |`,
        '',
      );
      L.push('Todas las acciones del escenario, por tipo de mutation (informativo):', '');
      L.push('| Mutation | Recepciones | p50 | p95 | Máx |', '|---|---|---|---|---|');
      for (const a of lt.perAction) {
        L.push(`| \`${a.fn}\` | ${a.n} | ${ms(a.p50)} | ${ms(a.p95)} | ${ms(a.max)} |`);
      }
      L.push('');
    }
    if (c.id === 3 && doc.stats.rollMatrix) {
      L.push(
        '',
        '| Tirada | Dado de la app | Dado físico | Ejemplo en el registro del Master |',
        '|---|---|---|---|',
      );
      for (const [cat, m] of Object.entries(doc.stats.rollMatrix)) {
        L.push(
          `| ${cat} | ${m.app} | ${m.physical} | ${esc(m.example.physical ?? m.example.app ?? '')} |`,
        );
      }
      L.push('');
    }
    if (c.id === 4 && doc.stats.deathSaves) {
      L.push('', 'Salvaciones contra muerte de Zephyr (dado físico):', '');
      for (const d of doc.stats.deathSaves) {
        L.push(
          `- Ronda ${d.round}: d20 = ${d.d20} → ${d.outcome === 'success' ? 'éxito' : 'fallo'} (${d.deathSaves.successes} éxitos, ${d.deathSaves.failures} fallos).`,
        );
      }
      L.push('');
    }
    L.push('');
  }

  if (doc.stats.publicLogFull) {
    const keep = doc.stats.publicLogFull
      .filter((e) =>
        /salvación contra muerte|concentración|Aparece|recupera|conocimiento|Comienza|Termina el combate|cae a 0|Lanza|lanza/.test(
          e.text,
        ),
      )
      .sort((a, b) => a.version - b.version)
      .slice(0, 24);
    L.push('## Extractos del registro público (lo que ven los jugadores)', '');
    L.push('```text');
    for (const e of keep) L.push(`v${String(e.version).padStart(3, ' ')}  ${e.text}`);
    L.push('```', '');
  }

  L.push('## Tests automáticos', '');
  if (doc.tests) {
    const t = doc.tests;
    L.push(
      `\`npm test\` (vitest): **${t.passed} de ${t.total} tests pasan** en ${t.files} archivos, ${t.failed} fallos.`,
      '',
    );
    L.push('| Grupo | Archivos | Tests |', '|---|---|---|');
    const sum = (xs) => xs.reduce((s, x) => s + x.total, 0);
    L.push(`| Reglas de §6 (\`convex/rules/\`) | ${t.rules.length} | ${sum(t.rules)} |`);
    L.push(
      `| Permisos e información oculta (\`convex-test\`) | ${t.permisos.length} | ${sum(t.permisos)} |`,
      '',
    );
    L.push(
      'Archivos de reglas: ' +
        t.rules.map((r) => `\`${r.file.replace('convex/rules/', '')}\` (${r.total})`).join(', ') +
        '.',
      '',
    );
    L.push(
      'Archivos de permisos e información oculta: ' +
        t.permisos.map((r) => `\`${r.file.replace('convex/', '')}\` (${r.total})`).join(', ') +
        '.',
      '',
    );
  } else {
    L.push('No se ejecutaron en esta pasada.', '');
  }

  L.push('## Limitaciones', '');
  L.push(
    '- **Es una prueba local.** Los 5 clientes corren en una sola máquina contra un despliegue local de Convex: no hay red de hogar, ni Wi-Fi, ni latencia de internet. La cifra de < 500 ms mide el servidor y la sincronización, no el aire; con la red de casa se debe repetir (lista de abajo).',
    '- **No hay 5 dispositivos físicos.** No se ejerce un celular real (pantalla táctil, teclado en pantalla, ahorro de batería, pestaña en segundo plano). "Cerrar la app" se simula cerrando el cliente y abriendo otro; no se prueba el service worker (PWA) ni el regreso desde un celular bloqueado.',
    '- **No se ejercita la interfaz.** Los clientes del script llaman a las mismas queries y mutations que la interfaz (`combat.playerView`, `combat.playerLog`, `combat.nextTurn`, `combat.roll`, `combat.applyDamage`, `combat.castSpell`, `combat.resolvePending`, etc.), pero no pintan nada: no se comprueba el diseño, el desbordamiento horizontal, las animaciones, los diálogos ni los errores de consola. Eso queda cubierto por los tests de componentes y por la revisión visual de T10 y T11.',
    '- **Las tiradas digitales son aleatorias.** Las del escenario que deciden aciertos (ataques de goblins y jugadores) varían de una ejecución a otra; los momentos exigidos por la aceptación (caída a 0 PV, concentración rota, daño mal aplicado) se fuerzan con dado físico o con ajustes del Master para que cada ejecución los pase por el mismo camino.',
    '- **La inspección de red es del lado del cliente.** Se revisan los mensajes crudos que recibe el WebSocket de cada jugador y los resultados de sus queries. No se captura el tráfico con un proxy ni se prueba un cliente malicioso que fabrique ids; esa parte la cubren los tests de permisos de `convex-test`.',
    '- **Un Ogro oculto no es indetectable para un jugador atento.** Por diseño (§7), el registro dice "Turno de los enemigos" cuando actúa un monstruo oculto y la versión del encuentro sube con eventos que el jugador no ve.',
    '- **Muestra pequeña.** Un combate tiene decenas de cambios de turno, no miles; el p95 es casi el máximo. La medición repetida de `npm run latency` (50 repeticiones) complementa esta.',
    '',
  );
  L.push('## Lista de comprobación manual (5 celulares o laptops en la red de casa)', '');
  L.push('Marcar a mano, con el servidor desplegado y cada persona en su propio dispositivo:', '');
  for (const s of [
    'El Master crea la campaña y 4 personas se unen escribiendo el código de invitación; cada una crea su personaje (nivel 3, con ataques; una con un conjuro de concentración como Bendición).',
    'El Master prepara 4 goblins visibles y el Ogro oculto, abre la sesión y los 4 jugadores entran con su personaje. El lobby los muestra conectados.',
    'Iniciar combate: dos jugadores tiran la iniciativa con la app y dos con dado físico (uno de ellos con ventaja). El orden queda bien.',
    'Cada jugador termina su turno desde su celular: el turno cambia en los demás dispositivos de forma inmediata (a ojo, sin esperar). Cronometrar con el celular 10 cambios: ninguno debería tardar medio segundo.',
    'Mirar la pantalla de los jugadores durante la ronda 1: no aparece ningún monstruo extra, ni el Ogro en el orden de iniciativa ni en el registro. Abrir las herramientas de desarrollo del navegador (Red / WebSocket) en un jugador y buscar "Ogro": no debe salir nada.',
    'Ronda 2: el Master revela al Ogro. Aparece en todos los dispositivos como "Ogro", con barra de estado (Ileso, Herido…) pero sin números de PV ni CA.',
    'El clérigo lanza Bendición; el Ogro lo golpea; aparece la salvación de concentración y la falla con dado físico: la concentración se rompe en su celular y en el del Master.',
    'Un PJ cae a 0 PV: en su turno hace salvaciones contra muerte (al menos un éxito y un fallo) y otro jugador lo cura: vuelve consciente y los contadores se reinician.',
    'El Master aplica un daño equivocado y toca Deshacer: PV, concentración y registro vuelven a como estaban en todos los dispositivos.',
    'Un jugador cierra la app (o apaga la pantalla 30 segundos), otro turno pasa, y la vuelve a abrir: ve el turno, la ronda y los PV correctos sin recargar a mano. Probar también con el Wi-Fi apagado y encendido: aparece "Sin conexión, reintentando" y se recupera.',
    'Terminar el combate: los PV quedan en las hojas de los personajes.',
  ]) {
    L.push(`- [ ] ${s}`);
  }
  L.push('');
  writeFileSync(DOC_PATH, L.join('\n'));
  try {
    execFileSync('npx', ['prettier', '--write', DOC_PATH], { stdio: 'ignore' });
  } catch {
    /* el formato es solo estético */
  }
  console.log(`\nDocumento escrito en ${DOC_PATH}`);
}

/* ------------------------------------------------------------------ */
/* Principal                                                           */
/* ------------------------------------------------------------------ */

let seeded = false;
const started = Date.now();
try {
  await prepare();
  const initial = await startCombat();
  await rollInitiatives();
  await playRounds(initial);
  await postRevealChecks(initial);
  await endAndVerify();
  evaluateLatency();
  // La verificación de tiradas necesita el registro completo del Master.
  await snapshotMasterLog().catch(() => {});
  evaluateRolls();
  if (state.revealVersion === null) throw new Error('El Ogro nunca se reveló.');
} catch (e) {
  doc.scenarioError = errText(e);
  console.error(`\nEl escenario falló: ${doc.scenarioError}`);
  console.error(e?.stack ?? '');
  process.exitCode = 1;
} finally {
  // Limpieza: cierra suscripciones, borra las cuentas (con su contenido) y retira la variable.
  for (const p of players) unsubscribePlayer(p);
  clearInterval(master?.heartbeat);
  if (!KEEP) {
    for (const actor of [...players, master].filter(Boolean)) {
      let client = actor.client;
      if (!actor.connected && actor !== master) {
        client = makeClient(actor);
        allClients.add(client);
      }
      await client
        .mutation(fn('account:deleteMyAccount'), { confirmation: 'BORRAR' })
        .catch((e) => console.warn(`(limpieza) ${actor.name}: ${errText(e)}`));
    }
  } else {
    console.log(
      '--keep: no se borran las cuentas ni sus datos. Para limpiar: npm run acceptance -- --cleanup',
    );
  }
  await Promise.all([...allClients].map((c) => c.close().catch(() => {})));
  if (seeded) {
    try {
      convexCli('env', 'remove', 'MASTERMAX_DEV_SEED');
    } catch {
      console.warn(
        'No pude retirar MASTERMAX_DEV_SEED: ejecuta `npx convex env remove MASTERMAX_DEV_SEED`.',
      );
    }
  }
}

try {
  runTests();
} catch (e) {
  sub(8, false, `Error al ejecutar los tests: ${errText(e)}`);
}
setBriefs();
writeDoc();
const failed = CHECKS.filter((c) => statusOf(c) !== 'PASA');
console.log(
  `\nResultado: ${CHECKS.length - failed.length} de ${CHECKS.length} condiciones PASAN${
    failed.length ? ` (no pasan: ${failed.map((c) => c.id).join(', ')})` : ''
  } en ${((Date.now() - started) / 1000).toFixed(0)} s.`,
);
if (failed.length > 0) process.exitCode = 1;
