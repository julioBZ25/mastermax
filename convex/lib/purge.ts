import type { Doc, Id, TableNames } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { removeFromRests } from './rests';
import { releaseMonsterTokenFile } from './tokenFiles';

/**
 * Borrado de todo lo que posee un usuario (ESPECIFICACION §12), por lotes.
 *
 * Una mutation de Convex tiene límites de lectura y escritura, así que el
 * borrado trabaja con un presupuesto de documentos (`Budget`). Si se agota, se
 * detiene limpiamente: lo ya borrado queda borrado y quien llama vuelve a
 * invocar `purgeUserData` (el estado vive en la propia base de datos, no hace
 * falta cursor). Devuelve `true` cuando ya no queda nada.
 *
 * Qué se borra:
 * - campañas donde es Master, con sesiones, jugadores de sesión, encuentros,
 *   combatientes, estados, efectos de área, eventos, miembros y vínculos de personajes;
 * - sus personajes, con ataques, conjuros, vínculos a campañas y sus
 *   combatientes en encuentros ajenos;
 * - conjuros y monstruos propios, sus filas de jugador de sesión, sus
 *   membresías en campañas ajenas, su perfil y los archivos subidos que
 *   referencian sus tokens;
 * - por último la fila de `users`.
 * Los personajes de OTROS usuarios vinculados a una campaña borrada se quedan:
 * solo desaparece el vínculo.
 */
export type Budget = { left: number };

const PAGE = 100;

type Children<T extends TableNames> = (doc: Doc<T>) => Promise<boolean>;

/**
 * Borra los documentos que devuelve `fetch` hasta vaciar la consulta o agotar
 * el presupuesto. Con `children`, antes de borrar cada documento se vacían sus
 * dependientes; si no caben en el presupuesto el documento se queda (y se
 * retoma en el siguiente lote).
 */
async function drain<T extends TableNames>(
  ctx: MutationCtx,
  b: Budget,
  table: T,
  fetch: (limit: number) => Promise<Doc<T>[]>,
  children?: Children<T>,
): Promise<boolean> {
  for (;;) {
    if (b.left <= 0) return false;
    const docs = await fetch(children ? 1 : Math.min(b.left, PAGE));
    if (docs.length === 0) return true;
    for (const doc of docs) {
      if (b.left <= 0) return false;
      if (children && !(await children(doc))) return false;
      await ctx.db.delete(table, doc._id);
      b.left -= 1;
    }
  }
}

async function deleteStorageIfExists(ctx: MutationCtx, id: Id<'_storage'>) {
  const meta = await ctx.db.system.get('_storage', id);
  if (meta !== null) await ctx.storage.delete(id);
}

async function deleteUploadedToken(ctx: MutationCtx, token: Doc<'characters'>['token']) {
  if (token?.kind === 'upload') await deleteStorageIfExists(ctx, token.storageId);
}

async function purgeCombatantData(
  ctx: MutationCtx,
  b: Budget,
  combatant: Doc<'combatants'>,
): Promise<boolean> {
  const db = ctx.db;
  // Una instantánea de monstruo con imagen subida: el archivo se borra si nadie más lo usa.
  if (combatant.kind === 'monster' && combatant.token?.kind === 'upload') {
    await releaseMonsterTokenFile(ctx, combatant.token.storageId, { combatantId: combatant._id });
  }
  // §6.12: sus efectos se borran y deja de ser objetivo de los de otros.
  for (const status of ['open', 'applied', 'cancelled'] as const) {
    const effects = await db
      .query('areaEffects')
      .withIndex('by_encounter_status', (q) =>
        q.eq('encounterId', combatant.encounterId).eq('status', status),
      )
      .collect();
    for (const effect of effects) {
      if (effect.casterId === combatant._id) {
        if (b.left <= 0) return false;
        await db.delete('areaEffects', effect._id);
        b.left -= 1;
      } else if (effect.targets.some((t) => t.combatantId === combatant._id)) {
        await db.patch('areaEffects', effect._id, {
          targets: effect.targets.filter((t) => t.combatantId !== combatant._id),
        });
      }
    }
  }
  // §6.14: los sucesos que solo leía su dueño dejan de apuntar a él.
  const events = await db
    .query('events')
    .withIndex('by_subject', (q) => q.eq('subjectCombatantId', combatant._id))
    .collect();
  for (const event of events) {
    if (event.ownerUserId === undefined) continue;
    if (b.left <= 0) return false;
    await db.patch('events', event._id, {
      ownerUserId: undefined,
      ownerText: undefined,
      ownerTextEn: undefined,
    });
    b.left -= 1;
  }
  // Si era el combatiente en turno, el encuentro se queda sin turno actual.
  const encounter = await db.get('encounters', combatant.encounterId);
  if (encounter?.currentCombatantId === combatant._id) {
    await db.patch('encounters', encounter._id, { currentCombatantId: undefined });
  }
  return await drain(ctx, b, 'combatantConditions', (n) =>
    db
      .query('combatantConditions')
      .withIndex('by_combatant', (q) => q.eq('combatantId', combatant._id))
      .take(n),
  );
}

/**
 * Borra todo lo que cuelga de un personaje (ataques, conjuros, vínculos a
 * campañas, jugadores de sesión, combatientes y su archivo de token), pero no el
 * personaje. Devuelve `false` si el presupuesto se agotó (hay que repetir).
 */
export async function purgeCharacterData(
  ctx: MutationCtx,
  b: Budget,
  character: Doc<'characters'>,
): Promise<boolean> {
  const db = ctx.db;
  // Antes de soltar los vínculos, que son el camino hasta los descansos.
  const links = await db
    .query('campaignCharacters')
    .withIndex('by_character', (q) => q.eq('characterId', character._id))
    .take(50);
  for (const link of links) await removeFromRests(ctx, link.campaignId, character._id);
  const steps: (() => Promise<boolean>)[] = [
    () =>
      drain(ctx, b, 'characterAttacks', (n) =>
        db
          .query('characterAttacks')
          .withIndex('by_character', (q) => q.eq('characterId', character._id))
          .take(n),
      ),
    () =>
      drain(ctx, b, 'characterSpells', (n) =>
        db
          .query('characterSpells')
          .withIndex('by_character', (q) => q.eq('characterId', character._id))
          .take(n),
      ),
    () =>
      drain(ctx, b, 'campaignCharacters', (n) =>
        db
          .query('campaignCharacters')
          .withIndex('by_character', (q) => q.eq('characterId', character._id))
          .take(n),
      ),
    () =>
      drain(ctx, b, 'sessionPlayers', (n) =>
        db
          .query('sessionPlayers')
          .withIndex('by_user', (q) => q.eq('userId', character.ownerId))
          .filter((q) => q.eq(q.field('characterId'), character._id))
          .take(n),
      ),
    () =>
      drain(
        ctx,
        b,
        'combatants',
        (n) =>
          db
            .query('combatants')
            .withIndex('by_character', (q) => q.eq('characterId', character._id))
            .take(n),
        (combatant) => purgeCombatantData(ctx, b, combatant),
      ),
  ];
  for (const step of steps) if (!(await step())) return false;
  await deleteUploadedToken(ctx, character.token);
  return true;
}

/** Borra los combatientes (con sus estados) y los eventos de un encuentro, no el encuentro. */
export async function purgeEncounterData(
  ctx: MutationCtx,
  b: Budget,
  encounter: Doc<'encounters'>,
): Promise<boolean> {
  const db = ctx.db;
  const combatantsDone = await drain(
    ctx,
    b,
    'combatants',
    (n) =>
      db
        .query('combatants')
        .withIndex('by_encounter', (q) => q.eq('encounterId', encounter._id))
        .take(n),
    (combatant) => purgeCombatantData(ctx, b, combatant),
  );
  if (!combatantsDone) return false;
  for (const status of ['open', 'applied', 'cancelled'] as const) {
    const effectsDone = await drain(ctx, b, 'areaEffects', (n) =>
      db
        .query('areaEffects')
        .withIndex('by_encounter_status', (q) =>
          q.eq('encounterId', encounter._id).eq('status', status),
        )
        .take(n),
    );
    if (!effectsDone) return false;
  }
  return await drain(ctx, b, 'events', (n) =>
    db
      .query('events')
      .withIndex('by_encounter', (q) => q.eq('encounterId', encounter._id))
      .take(n),
  );
}

/**
 * Borra todo lo que cuelga de una campaña (encuentros, sesiones y sus jugadores,
 * miembros, vínculos de personajes e imagen), pero no la campaña. Los personajes
 * de los jugadores se quedan. Devuelve `false` si el presupuesto se agotó.
 */
export async function purgeCampaignData(
  ctx: MutationCtx,
  b: Budget,
  campaign: Doc<'campaigns'>,
): Promise<boolean> {
  const db = ctx.db;
  const steps: (() => Promise<boolean>)[] = [
    () =>
      drain(
        ctx,
        b,
        'encounters',
        (n) =>
          db
            .query('encounters')
            .withIndex('by_campaign', (q) => q.eq('campaignId', campaign._id))
            .take(n),
        (encounter) => purgeEncounterData(ctx, b, encounter),
      ),
    () =>
      drain(
        ctx,
        b,
        'sessions',
        (n) =>
          db
            .query('sessions')
            .withIndex('by_campaign', (q) => q.eq('campaignId', campaign._id))
            .take(n),
        async (session) =>
          (await drain(ctx, b, 'sessionPlayers', (n) =>
            db
              .query('sessionPlayers')
              .withIndex('by_session', (q) => q.eq('sessionId', session._id))
              .take(n),
          )) &&
          (await drain(ctx, b, 'rests', (n) =>
            db
              .query('rests')
              .withIndex('by_session', (q) => q.eq('sessionId', session._id))
              .take(n),
          )),
      ),
    () =>
      drain(ctx, b, 'campaignMembers', (n) =>
        db
          .query('campaignMembers')
          .withIndex('by_campaign', (q) => q.eq('campaignId', campaign._id))
          .take(n),
      ),
    () =>
      drain(ctx, b, 'campaignCharacters', (n) =>
        db
          .query('campaignCharacters')
          .withIndex('by_campaign', (q) => q.eq('campaignId', campaign._id))
          .take(n),
      ),
  ];
  for (const step of steps) if (!(await step())) return false;
  if (campaign.image !== undefined) await deleteStorageIfExists(ctx, campaign.image);
  return true;
}

export async function purgeUserData(
  ctx: MutationCtx,
  userId: Id<'users'>,
  b: Budget,
): Promise<boolean> {
  const db = ctx.db;

  const purgeCharacter: Children<'characters'> = (character) =>
    purgeCharacterData(ctx, b, character);

  const stages: (() => Promise<boolean>)[] = [
    () =>
      drain(
        ctx,
        b,
        'campaigns',
        (n) =>
          db
            .query('campaigns')
            .withIndex('by_master', (q) => q.eq('masterId', userId))
            .take(n),
        (campaign) => purgeCampaignData(ctx, b, campaign),
      ),
    () =>
      drain(
        ctx,
        b,
        'characters',
        (n) =>
          db
            .query('characters')
            .withIndex('by_owner', (q) => q.eq('ownerId', userId))
            .take(n),
        purgeCharacter,
      ),
    () =>
      drain(ctx, b, 'spellsCustom', (n) =>
        db
          .query('spellsCustom')
          .withIndex('by_owner', (q) => q.eq('ownerId', userId))
          .take(n),
      ),
    () =>
      drain(
        ctx,
        b,
        'monsters',
        (n) =>
          db
            .query('monsters')
            .withIndex('by_owner', (q) => q.eq('ownerId', userId))
            .take(n),
        async (monster) => {
          await deleteUploadedToken(ctx, monster.token);
          return true;
        },
      ),
    () =>
      drain(ctx, b, 'sessionPlayers', (n) =>
        db
          .query('sessionPlayers')
          .withIndex('by_user', (q) => q.eq('userId', userId))
          .take(n),
      ),
    () =>
      drain(ctx, b, 'campaignMembers', (n) =>
        db
          .query('campaignMembers')
          .withIndex('by_user', (q) => q.eq('userId', userId))
          .take(n),
      ),
    () =>
      drain(ctx, b, 'profiles', (n) =>
        db
          .query('profiles')
          .withIndex('by_user', (q) => q.eq('userId', userId))
          .take(n),
      ),
  ];

  for (const stage of stages) if (!(await stage())) return false;

  if (b.left <= 0) return false;
  if ((await db.get('users', userId)) !== null) await db.delete('users', userId);
  b.left -= 1;
  return true;
}
