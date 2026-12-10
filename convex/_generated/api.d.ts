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
import type * as campaigns from "../campaigns.js";
import type * as catalog from "../catalog.js";
import type * as characters from "../characters.js";
import type * as combat from "../combat.js";
import type * as devEmail from "../devEmail.js";
import type * as encounters from "../encounters.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_campaignAccess from "../lib/campaignAccess.js";
import type * as lib_campaignName from "../lib/campaignName.js";
import type * as lib_character from "../lib/character.js";
import type * as lib_events from "../lib/events.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_profiles from "../lib/profiles.js";
import type * as lib_purge from "../lib/purge.js";
import type * as lib_spells from "../lib/spells.js";
import type * as lib_text from "../lib/text.js";
import type * as lib_tokens from "../lib/tokens.js";
import type * as monsters from "../monsters.js";
import type * as profiles from "../profiles.js";
import type * as rules_codes from "../rules/codes.js";
import type * as rules_sheet from "../rules/sheet.js";
import type * as rules_tokens from "../rules/tokens.js";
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
  campaigns: typeof campaigns;
  catalog: typeof catalog;
  characters: typeof characters;
  combat: typeof combat;
  devEmail: typeof devEmail;
  encounters: typeof encounters;
  "lib/access": typeof lib_access;
  "lib/campaignAccess": typeof lib_campaignAccess;
  "lib/campaignName": typeof lib_campaignName;
  "lib/character": typeof lib_character;
  "lib/events": typeof lib_events;
  "lib/limits": typeof lib_limits;
  "lib/profiles": typeof lib_profiles;
  "lib/purge": typeof lib_purge;
  "lib/spells": typeof lib_spells;
  "lib/text": typeof lib_text;
  "lib/tokens": typeof lib_tokens;
  monsters: typeof monsters;
  profiles: typeof profiles;
  "rules/codes": typeof rules_codes;
  "rules/sheet": typeof rules_sheet;
  "rules/tokens": typeof rules_tokens;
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
  resend: import("@convex-dev/resend/_generated/component.js").ComponentApi<"resend">;
  authGoogle: import("@convex-dev/auth/components/google/_generated/component.js").ComponentApi<"authGoogle">;
};
