import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

/**
 * Esquema de MasterMax (ESPECIFICACION §11).
 * Convex Auth 2.x es un componente: guarda las sesiones en su propio espacio y
 * la app define su tabla `users` (aquí, mínima; T03 la amplía con el método de
 * acceso). No existe `authTables` en esta versión.
 */

// §8: token de pool o imagen subida.
export const tokenValidator = v.union(
  v.object({ kind: v.literal('pool'), key: v.string(), color: v.string() }),
  v.object({ kind: v.literal('upload'), storageId: v.id('_storage') }),
);

const abilities = v.object({
  str: v.number(),
  dex: v.number(),
  con: v.number(),
  int: v.number(),
  wis: v.number(),
  cha: v.number(),
});

const deathSaves = v.object({ successes: v.number(), failures: v.number() });

// §6.4 y §6.10: cómo termina un estado. `rounds.n` son las rondas que le quedan.
export const durationValidator = v.union(
  v.object({ kind: v.literal('none') }),
  v.object({ kind: v.literal('rounds'), n: v.number() }),
  v.object({ kind: v.literal('untilStartOfTurn'), combatantId: v.id('combatants') }),
  v.object({ kind: v.literal('untilEndOfTurn'), combatantId: v.id('combatants') }),
  v.object({ kind: v.literal('untilSave'), ability: v.string(), dc: v.number() }),
);

// §6.10: tiradas pendientes de un combatiente. Como mucho una de concentración y una de
// muerte, y una por cada estado "hasta que pase una salvación".
export const pendingValidator = v.union(
  v.object({ kind: v.literal('concentration'), dc: v.number(), spell: v.optional(v.string()) }),
  v.object({ kind: v.literal('death') }),
  v.object({
    kind: v.literal('condition'),
    conditionId: v.id('combatantConditions'),
    ability: v.string(),
    dc: v.number(),
  }),
);

export const rechargeValidator = v.union(
  v.literal('shortOne'),
  v.literal('short'),
  v.literal('long'),
  v.literal('manual'),
);

// §6.14: un rasgo con usos limitados.
export const counterValidator = v.object({
  id: v.string(),
  name: v.string(),
  key: v.optional(v.string()),
  total: v.number(),
  used: v.number(),
  recharge: rechargeValidator,
});

// §6.13: lo que un descanso puede cambiar de una hoja (antes y después, para deshacer).
const usePool = v.record(v.string(), v.object({ total: v.number(), used: v.number() }));
const restState = v.object({
  counters: v.optional(v.array(counterValidator)),
  hp: v.number(),
  hpTemp: v.number(),
  hitDice: usePool,
  slots: usePool,
  exhaustion: v.optional(v.number()),
});

const spellFields = {
  nameEs: v.string(),
  nameEn: v.optional(v.string()),
  level: v.number(),
  school: v.string(),
  time: v.string(),
  range: v.string(),
  components: v.string(),
  duration: v.string(),
  concentration: v.boolean(),
  // "attack" | "save" | "auto" | "none". Opcional: en el SRD queda vacío cuando el texto es ambiguo.
  resolution: v.optional(v.string()),
  saveAbility: v.optional(v.string()),
  damage: v.optional(v.string()),
  damageType: v.optional(v.string()),
  scaling: v.optional(v.string()),
  description: v.string(),
  // Añadidos en T04 (no cambian los nombres de §11):
  ritual: v.optional(v.boolean()),
  material: v.optional(v.string()),
  classes: v.optional(v.array(v.string())),
  // Nombres en minúsculas y sin acentos (ES + EN) para buscar.
  searchText: v.optional(v.string()),
};

// Acción/rasgo de un monstruo. `description` es el texto (§11); los demás campos
// son una lectura best-effort del ataque (T04).
export const monsterFeature = v.object({
  name: v.string(),
  description: v.string(),
  attackType: v.optional(v.string()),
  bonus: v.optional(v.number()),
  damage: v.optional(v.string()),
  damageType: v.optional(v.string()),
  extraDamage: v.optional(v.array(v.object({ damage: v.string(), damageType: v.string() }))),
});

export default defineSchema({
  users: defineTable({
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    image: v.optional(v.string()),
  }),

  profiles: defineTable({
    userId: v.id('users'),
    displayName: v.string(),
  }).index('by_user', ['userId']),

  characters: defineTable({
    ownerId: v.id('users'),
    name: v.string(),
    species: v.optional(v.string()),
    classes: v.array(v.object({ name: v.string(), level: v.number() })),
    level: v.number(),
    abilities,
    saveProfs: v.array(v.string()),
    skillProfs: v.record(v.string(), v.number()),
    hpMax: v.number(),
    hp: v.number(),
    hpTemp: v.number(),
    ac: v.number(),
    speed: v.number(),
    initMod: v.number(),
    hitDice: v.record(v.string(), v.object({ total: v.number(), used: v.number() })),
    deathSaves,
    spellAbility: v.optional(v.string()),
    slots: v.record(v.string(), v.object({ total: v.number(), used: v.number() })),
    features: v.string(),
    token: v.optional(tokenValidator),
    // Añadidos en T05 (aprobados para §11): el editor se guarda a medias.
    // `editorStep`: paso del editor (1-8) donde se retoma.
    status: v.union(v.literal('draft'), v.literal('complete')),
    editorStep: v.number(),
    // §6.13: nivel de Cansancio (0 a 6) que pasa de un combate a otro.
    exhaustion: v.optional(v.number()),
    // §6.14: los personajes anteriores no lo tienen.
    counters: v.optional(v.array(counterValidator)),
  }).index('by_owner', ['ownerId']),

  characterAttacks: defineTable({
    characterId: v.id('characters'),
    name: v.string(),
    bonus: v.number(),
    damage: v.string(),
    damageType: v.string(),
    note: v.optional(v.string()),
    sort: v.number(),
  }).index('by_character', ['characterId']),

  characterSpells: defineTable({
    characterId: v.id('characters'),
    spellId: v.optional(v.id('spellsSrd')),
    customSpellId: v.optional(v.id('spellsCustom')),
    prepared: v.boolean(),
  })
    .index('by_character', ['characterId'])
    .index('by_custom_spell', ['customSpellId']),

  spellsSrd: defineTable({ ...spellFields, srdKey: v.optional(v.string()) })
    .index('by_level', ['level'])
    .index('by_srdKey', ['srdKey']),

  // Estados del SRD (T04; añadido a §11). `hasLevels`: Cansancio.
  conditionsSrd: defineTable({
    srdKey: v.string(),
    nameEs: v.string(),
    nameEn: v.string(),
    description: v.string(),
    hasLevels: v.boolean(),
    searchText: v.string(),
  }).index('by_srdKey', ['srdKey']),

  // §9.3: textos en inglés del SRD (tipos en rules/srdTextsEn.ts), aparte para no cargarlos en las listas.
  srdTextsEn: defineTable({
    kind: v.union(v.literal('spell'), v.literal('monster'), v.literal('condition')),
    srdKey: v.string(),
    text: v.any(),
  }).index('by_kind_srdKey', ['kind', 'srdKey']),

  spellsCustom: defineTable({
    ownerId: v.id('users'),
    ...spellFields,
    sharedCampaignId: v.optional(v.id('campaigns')),
  })
    .index('by_owner', ['ownerId'])
    .index('by_shared_campaign', ['sharedCampaignId']),

  monsters: defineTable({
    ownerId: v.optional(v.id('users')),
    source: v.union(v.literal('srd'), v.literal('custom')),
    name: v.string(),
    type: v.string(),
    cr: v.string(),
    ac: v.number(),
    hp: v.number(),
    speed: v.string(),
    abilities,
    resist: v.array(v.string()),
    vuln: v.array(v.string()),
    immune: v.array(v.string()),
    condImmune: v.array(v.string()),
    actions: v.array(monsterFeature),
    token: v.optional(tokenValidator),
    // Añadidos en T04 (SRD): todos opcionales para no romper el contenido propio.
    srdKey: v.optional(v.string()),
    nameEn: v.optional(v.string()),
    category: v.optional(v.string()), // "monster" | "animal" (apéndice de animales)
    size: v.optional(v.string()),
    alignment: v.optional(v.string()),
    tags: v.optional(v.string()),
    acNote: v.optional(v.string()),
    initiative: v.optional(v.number()),
    hpFormula: v.optional(v.string()),
    saves: v.optional(v.record(v.string(), v.number())),
    skills: v.optional(v.string()),
    gear: v.optional(v.string()),
    senses: v.optional(v.string()),
    languages: v.optional(v.string()),
    xp: v.optional(v.number()),
    xpLair: v.optional(v.number()),
    traits: v.optional(v.array(monsterFeature)),
    bonusActions: v.optional(v.array(monsterFeature)),
    reactions: v.optional(v.array(monsterFeature)),
    legendaryActions: v.optional(v.array(monsterFeature)),
    legendaryIntro: v.optional(v.string()),
    searchText: v.optional(v.string()),
    // Añadido en T07: clave del monstruo del SRD del que se copió (la copia es editable).
    basedOnSrdKey: v.optional(v.string()),
  })
    .index('by_owner', ['ownerId'])
    .index('by_source', ['source'])
    .index('by_srdKey', ['srdKey'])
    // Para saber si un archivo de token sigue en uso antes de borrarlo (T07).
    .index('by_token_file', ['token.storageId']),

  campaigns: defineTable({
    masterId: v.id('users'),
    name: v.string(),
    image: v.optional(v.id('_storage')),
    showMonsterAc: v.boolean(),
    // Añadido en T06: código de invitación de 8 caracteres (único).
    inviteCode: v.string(),
  })
    .index('by_master', ['masterId'])
    .index('by_inviteCode', ['inviteCode']),

  campaignMembers: defineTable({
    campaignId: v.id('campaigns'),
    userId: v.id('users'),
    role: v.union(v.literal('master'), v.literal('player')),
  })
    .index('by_campaign', ['campaignId'])
    .index('by_user', ['userId'])
    .index('by_campaign_user', ['campaignId', 'userId']),

  campaignCharacters: defineTable({
    campaignId: v.id('campaigns'),
    characterId: v.id('characters'),
  })
    .index('by_campaign', ['campaignId'])
    .index('by_character', ['characterId']),

  sessions: defineTable({
    campaignId: v.id('campaigns'),
    code: v.string(),
    status: v.union(v.literal('open'), v.literal('closed')),
    openedAt: v.number(),
    closedAt: v.optional(v.number()),
    // Añadido en T06: último latido del Master en el lobby (presencia).
    masterLastSeen: v.optional(v.number()),
  })
    .index('by_campaign', ['campaignId'])
    .index('by_campaign_status', ['campaignId', 'status'])
    .index('by_code', ['code']),

  sessionPlayers: defineTable({
    sessionId: v.id('sessions'),
    userId: v.id('users'),
    characterId: v.id('characters'),
    lastSeen: v.number(),
  })
    .index('by_session', ['sessionId'])
    .index('by_session_user', ['sessionId', 'userId'])
    .index('by_user', ['userId']),

  // §6.13: un descanso. Como mucho uno abierto por sesión.
  rests: defineTable({
    sessionId: v.id('sessions'),
    kind: v.union(v.literal('short'), v.literal('long')),
    status: v.union(v.literal('open'), v.literal('finished'), v.literal('cancelled')),
    participants: v.array(
      v.object({
        characterId: v.id('characters'),
        userId: v.id('users'),
        ready: v.boolean(),
        dice: v.array(
          v.object({
            die: v.string(),
            roll: v.number(),
            healed: v.number(),
            source: v.union(v.literal('app'), v.literal('physical')),
          }),
        ),
        // Brujo multiclase: espacios que recupera por nivel.
        pact: v.optional(v.record(v.string(), v.number())),
        // Al terminar.
        before: v.optional(restState),
        after: v.optional(restState),
        hpMax: v.optional(v.number()),
        skipped: v.optional(v.boolean()),
      }),
    ),
    startedAt: v.number(),
    endedAt: v.optional(v.number()),
    undone: v.boolean(),
    // Empezó otro descanso o un combate: ya no se puede deshacer.
    locked: v.optional(v.boolean()),
  })
    .index('by_session', ['sessionId'])
    .index('by_session_status', ['sessionId', 'status']),

  encounters: defineTable({
    campaignId: v.id('campaigns'),
    sessionId: v.optional(v.id('sessions')),
    name: v.string(),
    status: v.union(v.literal('prepared'), v.literal('active'), v.literal('ended')),
    round: v.number(),
    currentCombatantId: v.optional(v.id('combatants')),
    version: v.number(),
  })
    .index('by_campaign', ['campaignId'])
    .index('by_session', ['sessionId']),

  combatants: defineTable({
    encounterId: v.id('encounters'),
    kind: v.union(v.literal('pc'), v.literal('monster')),
    characterId: v.optional(v.id('characters')),
    monsterId: v.optional(v.id('monsters')),
    name: v.string(),
    // §9.3: nombre en inglés con la misma letra. Se borra si el Master cambia el nombre.
    nameEn: v.optional(v.string()),
    // T08: sin valor hasta que se tira (§6.10).
    initiative: v.optional(v.number()),
    initMod: v.number(),
    hp: v.number(),
    hpMax: v.number(),
    hpTemp: v.number(),
    ac: v.number(),
    acRevealed: v.boolean(),
    hidden: v.boolean(),
    defeated: v.boolean(),
    concentration: v.optional(v.string()),
    deathSaves,
    token: v.optional(tokenValidator),
    sortOverride: v.optional(v.number()),
    // T08 (§6.10). Un `undefined` en estos tres booleanos equivale a `false`.
    retired: v.optional(v.boolean()),
    stable: v.optional(v.boolean()),
    dead: v.optional(v.boolean()),
    pending: v.optional(v.array(pendingValidator)),
    // §6.11: reacción ya gastada. `undefined` = disponible.
    reactionUsed: v.optional(v.boolean()),
  })
    .index('by_encounter', ['encounterId'])
    .index('by_character', ['characterId'])
    // T07: soltar la referencia al borrar un monstruo; saber si un archivo sigue en uso.
    .index('by_monster', ['monsterId'])
    .index('by_token_file', ['token.storageId']),

  combatantConditions: defineTable({
    combatantId: v.id('combatants'),
    conditionKey: v.string(),
    custom: v.optional(v.object({ name: v.string(), description: v.string(), color: v.string() })),
    level: v.optional(v.number()),
    duration: durationValidator,
    sourceCombatantId: v.optional(v.id('combatants')),
    createdEventId: v.optional(v.id('events')),
    // T08: quitado (no se borra, para que Deshacer conserve los ids). Ver `lib/combat/tx.ts`.
    removed: v.optional(v.boolean()),
    // T08 (§6.7): depende de la concentración de `sourceCombatantId`; `orphaned` = esa
    // concentración terminó y el Master decide si lo quita.
    fromConcentration: v.optional(v.boolean()),
    orphaned: v.optional(v.boolean()),
  }).index('by_combatant', ['combatantId']),

  // §6.12: un efecto de área o conjuro de salvación. No se borra al actuar: cambia de estado.
  areaEffects: defineTable({
    encounterId: v.id('encounters'),
    casterId: v.id('combatants'),
    creatorUserId: v.id('users'),
    nameEs: v.string(),
    nameEn: v.optional(v.string()),
    saveAbility: v.string(),
    dc: v.number(),
    formula: v.string(),
    damageType: v.optional(v.string()),
    onSave: v.union(v.literal('half'), v.literal('none')),
    total: v.number(),
    source: v.union(v.literal('app'), v.literal('physical')),
    status: v.union(v.literal('open'), v.literal('applied'), v.literal('cancelled')),
    targets: v.array(
      v.object({
        combatantId: v.id('combatants'),
        status: v.union(v.literal('pending'), v.literal('success'), v.literal('fail')),
        d20: v.optional(v.number()),
        bonus: v.optional(v.number()),
        total: v.optional(v.number()),
        autoFail: v.boolean(),
        source: v.optional(v.union(v.literal('app'), v.literal('physical'))),
        // Al aplicar: daño recibido, o saltado porque se retiró o murió.
        dealt: v.optional(v.number()),
        skipped: v.optional(v.boolean()),
      }),
    ),
  }).index('by_encounter_status', ['encounterId', 'status']),

  events: defineTable({
    encounterId: v.id('encounters'),
    sessionId: v.optional(v.id('sessions')),
    actorUserId: v.id('users'),
    // Combatiente sobre el que trata el evento. Permite excluir del registro
    // público los eventos de combatientes ocultos (§7).
    subjectCombatantId: v.optional(v.id('combatants')),
    type: v.string(),
    payload: v.any(),
    publicText: v.optional(v.string()),
    privateText: v.string(),
    // §9.3: el mismo suceso en inglés. Faltan en los eventos anteriores.
    publicTextEn: v.optional(v.string()),
    privateTextEn: v.optional(v.string()),
    // §6.14: lo que lee en su registro, además del Master, el dueño de una hoja y nadie más.
    ownerUserId: v.optional(v.id('users')),
    ownerText: v.optional(v.string()),
    ownerTextEn: v.optional(v.string()),
    inverse: v.any(),
    undoneBy: v.optional(v.id('events')),
    version: v.number(),
    // T10: ronda en la que se escribió (etiqueta "R2" del registro del Master).
    round: v.optional(v.number()),
  })
    .index('by_encounter', ['encounterId', 'version'])
    .index('by_subject', ['subjectCombatantId']),
});
