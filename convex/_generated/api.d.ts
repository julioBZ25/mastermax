/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as auth from "../auth.js";
import type * as bestiary from "../bestiary.js";
import type * as campaigns from "../campaigns.js";
import type * as catalog from "../catalog.js";
import type * as characters from "../characters.js";
import type * as combat from "../combat.js";
import type * as devEmail from "../devEmail.js";
import type * as devSeed from "../devSeed.js";
import type * as encounters from "../encounters.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_campaignAccess from "../lib/campaignAccess.js";
import type * as lib_campaignName from "../lib/campaignName.js";
import type * as lib_character from "../lib/character.js";
import type * as lib_combat_access from "../lib/combat/access.js";
import type * as lib_combat_area from "../lib/combat/area.js";
import type * as lib_combat_areaAccess from "../lib/combat/areaAccess.js";
import type * as lib_combat_areaView from "../lib/combat/areaView.js";
import type * as lib_combat_concentration from "../lib/combat/concentration.js";
import type * as lib_combat_conditions from "../lib/combat/conditions.js";
import type * as lib_combat_counters from "../lib/combat/counters.js";
import type * as lib_combat_d20 from "../lib/combat/d20.js";
import type * as lib_combat_damage from "../lib/combat/damage.js";
import type * as lib_combat_reaction from "../lib/combat/reaction.js";
import type * as lib_combat_rng from "../lib/combat/rng.js";
import type * as lib_combat_rolls from "../lib/combat/rolls.js";
import type * as lib_combat_setup from "../lib/combat/setup.js";
import type * as lib_combat_spells from "../lib/combat/spells.js";
import type * as lib_combat_state from "../lib/combat/state.js";
import type * as lib_combat_text from "../lib/combat/text.js";
import type * as lib_combat_turns from "../lib/combat/turns.js";
import type * as lib_combat_tx from "../lib/combat/tx.js";
import type * as lib_combat_undo from "../lib/combat/undo.js";
import type * as lib_combatants from "../lib/combatants.js";
import type * as lib_counters from "../lib/counters.js";
import type * as lib_events from "../lib/events.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_monster from "../lib/monster.js";
import type * as lib_profiles from "../lib/profiles.js";
import type * as lib_purge from "../lib/purge.js";
import type * as lib_rests from "../lib/rests.js";
import type * as lib_spells from "../lib/spells.js";
import type * as lib_text from "../lib/text.js";
import type * as lib_tokenFiles from "../lib/tokenFiles.js";
import type * as lib_tokens from "../lib/tokens.js";
import type * as monsters from "../monsters.js";
import type * as profiles from "../profiles.js";
import type * as rests from "../rests.js";
import type * as rules_area from "../rules/area.js";
import type * as rules_codes from "../rules/codes.js";
import type * as rules_concentration from "../rules/concentration.js";
import type * as rules_conditions from "../rules/conditions.js";
import type * as rules_counters from "../rules/counters.js";
import type * as rules_deathSaves from "../rules/deathSaves.js";
import type * as rules_dice from "../rules/dice.js";
import type * as rules_encounterNames from "../rules/encounterNames.js";
import type * as rules_hp from "../rules/hp.js";
import type * as rules_initiative from "../rules/initiative.js";
import type * as rules_inverse from "../rules/inverse.js";
import type * as rules_monsterToken from "../rules/monsterToken.js";
import type * as rules_monsters from "../rules/monsters.js";
import type * as rules_random from "../rules/random.js";
import type * as rules_rest from "../rules/rest.js";
import type * as rules_sheet from "../rules/sheet.js";
import type * as rules_slots from "../rules/slots.js";
import type * as rules_srdTextsEn from "../rules/srdTextsEn.js";
import type * as rules_tokens from "../rules/tokens.js";
import type * as rules_turns from "../rules/turns.js";
import type * as sessions from "../sessions.js";
import type * as spells from "../spells.js";
import type * as srd from "../srd.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  auth: typeof auth;
  bestiary: typeof bestiary;
  campaigns: typeof campaigns;
  catalog: typeof catalog;
  characters: typeof characters;
  combat: typeof combat;
  devEmail: typeof devEmail;
  devSeed: typeof devSeed;
  encounters: typeof encounters;
  "lib/access": typeof lib_access;
  "lib/campaignAccess": typeof lib_campaignAccess;
  "lib/campaignName": typeof lib_campaignName;
  "lib/character": typeof lib_character;
  "lib/combat/access": typeof lib_combat_access;
  "lib/combat/area": typeof lib_combat_area;
  "lib/combat/areaAccess": typeof lib_combat_areaAccess;
  "lib/combat/areaView": typeof lib_combat_areaView;
  "lib/combat/concentration": typeof lib_combat_concentration;
  "lib/combat/conditions": typeof lib_combat_conditions;
  "lib/combat/counters": typeof lib_combat_counters;
  "lib/combat/d20": typeof lib_combat_d20;
  "lib/combat/damage": typeof lib_combat_damage;
  "lib/combat/reaction": typeof lib_combat_reaction;
  "lib/combat/rng": typeof lib_combat_rng;
  "lib/combat/rolls": typeof lib_combat_rolls;
  "lib/combat/setup": typeof lib_combat_setup;
  "lib/combat/spells": typeof lib_combat_spells;
  "lib/combat/state": typeof lib_combat_state;
  "lib/combat/text": typeof lib_combat_text;
  "lib/combat/turns": typeof lib_combat_turns;
  "lib/combat/tx": typeof lib_combat_tx;
  "lib/combat/undo": typeof lib_combat_undo;
  "lib/combatants": typeof lib_combatants;
  "lib/counters": typeof lib_counters;
  "lib/events": typeof lib_events;
  "lib/limits": typeof lib_limits;
  "lib/monster": typeof lib_monster;
  "lib/profiles": typeof lib_profiles;
  "lib/purge": typeof lib_purge;
  "lib/rests": typeof lib_rests;
  "lib/spells": typeof lib_spells;
  "lib/text": typeof lib_text;
  "lib/tokenFiles": typeof lib_tokenFiles;
  "lib/tokens": typeof lib_tokens;
  monsters: typeof monsters;
  profiles: typeof profiles;
  rests: typeof rests;
  "rules/area": typeof rules_area;
  "rules/codes": typeof rules_codes;
  "rules/concentration": typeof rules_concentration;
  "rules/conditions": typeof rules_conditions;
  "rules/counters": typeof rules_counters;
  "rules/deathSaves": typeof rules_deathSaves;
  "rules/dice": typeof rules_dice;
  "rules/encounterNames": typeof rules_encounterNames;
  "rules/hp": typeof rules_hp;
  "rules/initiative": typeof rules_initiative;
  "rules/inverse": typeof rules_inverse;
  "rules/monsterToken": typeof rules_monsterToken;
  "rules/monsters": typeof rules_monsters;
  "rules/random": typeof rules_random;
  "rules/rest": typeof rules_rest;
  "rules/sheet": typeof rules_sheet;
  "rules/slots": typeof rules_slots;
  "rules/srdTextsEn": typeof rules_srdTextsEn;
  "rules/tokens": typeof rules_tokens;
  "rules/turns": typeof rules_turns;
  sessions: typeof sessions;
  spells: typeof spells;
  srd: typeof srd;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authEmail: import("@convex-dev/auth/components/email/_generated/component.js").ComponentApi<"authEmail">;
  authGoogle: import("@convex-dev/auth/components/google/_generated/component.js").ComponentApi<"authGoogle">;
};
