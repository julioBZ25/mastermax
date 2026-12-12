/**
 * Medición de latencia de turnos (ESPECIFICACION §10.5, T09).
 *
 * Mide, con dos clientes reales de Convex (Master y jugador) suscritos a
 * `combat.masterView` y `combat.playerView`, cuánto pasa desde que el Master llama a
 * `combat.nextTurn` hasta que la suscripción del jugador recibe el cambio.
 *
 * Requisitos: `npx convex dev` en marcha contra el despliegue LOCAL (.env.local con
 * VITE_CONVEX_URL en 127.0.0.1) y su clave de administrador en
 * `.convex/local/default/config.json`.
 *
 *   npm run latency            (N = 50)
 *   node scripts/latency.mjs 100
 *
 * Cómo se autentica sin correo: la mutation interna `devSeed:createUsers` crea dos
 * usuarios con una sesión real del componente de acceso; el script usa la clave de
 * administrador con `setAdminAuth(clave, { subject: <id de sesión> })`, que es lo que
 * lee `getAuthUserId`. El resto del escenario se monta con las mutations públicas,
 * actuando como esos usuarios. Al terminar borra ambas cuentas con su contenido.
 *
 * Solo funciona contra un despliegue local: se niega a ejecutarse contra otro.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { ConvexClient } from 'convex/browser';
import { makeFunctionReference } from 'convex/server';

const N = Number(process.argv[2] ?? 50);
const WARMUP = 3;
const TIMEOUT_MS = 10_000;
const BUDGET_P95_MS = 500;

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
const convexCli = (...args) =>
  execFileSync('npx', ['convex', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function percentile(sorted, p) {
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

function actingAs(session) {
  const client = new ConvexClient(url, { unsavedChangesWarning: false });
  client.setAdminAuth(adminKey, {
    subject: session.sessionId,
    issuer: 'mastermax-latency',
    tokenIdentifier: `mastermax-latency|${session.sessionId}`,
  });
  return client;
}

const clients = [];
const unsubscribes = [];
let seeded = false;
let accounts = [];
try {
  convexCli('env', 'set', 'MASTERMAX_DEV_SEED', '1');
  seeded = true;
  const sessions = JSON.parse(
    convexCli('run', 'devSeed:createUsers', JSON.stringify({ names: ['Master', 'Jugador'] })),
  );
  const master = actingAs(sessions[0]);
  const player = actingAs(sessions[1]);
  clients.push(master, player);
  accounts = [master, player];

  // --- Escenario: campaña, sesión abierta, personaje, encuentro iniciado ------------
  await master.mutation(fn('profiles:setDisplayName'), { displayName: 'Master de prueba' });
  await player.mutation(fn('profiles:setDisplayName'), { displayName: 'Jugador de prueba' });
  const campaignId = await master.mutation(fn('campaigns:create'), { name: 'Latencia (prueba)' });
  await master.mutation(fn('campaigns:addPlayer'), { campaignId, userId: sessions[1].userId });
  const characterId = await player.mutation(fn('characters:create'), {
    name: 'Lyra',
    species: 'Elfa',
    classes: [{ name: 'Guerrero', level: 3 }],
    hpMax: 30,
    ac: 15,
  });
  await player.mutation(fn('characters:complete'), { characterId });
  await player.mutation(fn('campaigns:linkCharacter'), { campaignId, characterId });
  const sessionId = await master.mutation(fn('sessions:open'), { campaignId });
  const { code } = await master.query(fn('sessions:get'), { sessionId });
  await player.mutation(fn('sessions:join'), { code, characterId });
  const encounterId = await master.mutation(fn('encounters:create'), {
    campaignId,
    name: 'Medición',
  });
  for (const name of ['Goblin A', 'Goblin B']) {
    await master.mutation(fn('encounters:addCombatant'), {
      encounterId,
      kind: 'monster',
      name,
      hp: 20,
      ac: 12,
    });
  }
  await master.mutation(fn('combat:startCombat'), { encounterId, characterIds: [characterId] });
  const view = await master.query(fn('combat:masterView'), { encounterId });
  for (const [i, c] of view.combatants.entries()) {
    await master.mutation(fn('combat:setInitiative'), {
      combatantId: c._id,
      initiative: 20 - i,
    });
  }
  await master.mutation(fn('combat:beginRounds'), { encounterId });

  // --- Suscripciones ---------------------------------------------------------------
  let playerSeen = null; // última vista del jugador
  let waiter = null; // { version, resolve } mientras se espera un cambio
  const onPlayer = (v) => {
    if (v === null || v === undefined) return;
    playerSeen = v;
    if (waiter && v.encounter.version > waiter.version) {
      const w = waiter;
      waiter = null;
      w.resolve(performance.now());
    }
  };
  const ignore = () => {};
  unsubscribes.push(
    player.onUpdate(fn('combat:playerView'), { encounterId }, onPlayer, ignore),
    master.onUpdate(fn('combat:masterView'), { encounterId }, ignore, ignore),
  );
  const start = Date.now();
  while (playerSeen === null || playerSeen.encounter.currentCombatantId === null) {
    if (Date.now() - start > TIMEOUT_MS) throw new Error('El jugador no recibió el encuentro.');
    await new Promise((r) => setTimeout(r, 25));
  }

  // --- Medición --------------------------------------------------------------------
  const e2e = [];
  const ack = [];
  for (let i = 0; i < WARMUP + N; i++) {
    const expected = playerSeen.encounter.currentCombatantId;
    const version = playerSeen.encounter.version;
    const seen = new Promise((resolve, reject) => {
      waiter = { version, resolve };
      setTimeout(() => reject(new Error('El jugador no vio el cambio de turno.')), TIMEOUT_MS);
    });
    const t0 = performance.now();
    const result = await master.mutation(fn('combat:nextTurn'), {
      encounterId,
      expectedCombatantId: expected,
    });
    const tAck = performance.now();
    if (result.changed !== true) throw new Error('nextTurn no cambió el turno.');
    const t1 = await seen;
    if (i >= WARMUP) {
      e2e.push(t1 - t0);
      ack.push(tAck - t0);
    }
    await new Promise((r) => setTimeout(r, 40)); // deja reposar entre repeticiones
  }

  const report = (label, xs) => {
    const s = [...xs].sort((a, b) => a - b);
    const f = (x) => `${x.toFixed(0)} ms`;
    console.log(
      `${label}: p50 ${f(percentile(s, 50))} · p95 ${f(percentile(s, 95))} · máx ${f(s[s.length - 1])}`,
    );
    return percentile(s, 95);
  };
  console.log(`Latencia de pasar turno (${N} repeticiones, despliegue local):`);
  const p95 = report('  Master llama a nextTurn -> el jugador lo recibe', e2e);
  report('  (respuesta de la mutation al Master)            ', ack);
  console.log(
    p95 < BUDGET_P95_MS
      ? `OK: p95 < ${BUDGET_P95_MS} ms (§10.5).`
      : `FALLA: p95 >= ${BUDGET_P95_MS} ms (§10.5).`,
  );
  process.exitCode = p95 < BUDGET_P95_MS ? 0 : 1;
} finally {
  // Limpieza: cierra las suscripciones (si no, fallarían al borrar la sesión), borra ambas cuentas con su contenido y retira la variable del despliegue.
  for (const unsubscribe of unsubscribes) unsubscribe();
  for (const c of accounts) {
    await c
      .mutation(fn('account:deleteMyAccount'), { confirmation: 'BORRAR' })
      .catch((e) => console.warn(`(limpieza) ${e.message}`));
  }
  await Promise.all(clients.map((c) => c.close()));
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
