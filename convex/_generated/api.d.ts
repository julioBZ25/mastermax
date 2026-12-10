/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as campaigns from "../campaigns.js";
import type * as characters from "../characters.js";
import type * as combat from "../combat.js";
import type * as encounters from "../encounters.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_events from "../lib/events.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_tokens from "../lib/tokens.js";
import type * as monsters from "../monsters.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  campaigns: typeof campaigns;
  characters: typeof characters;
  combat: typeof combat;
  encounters: typeof encounters;
  "lib/access": typeof lib_access;
  "lib/events": typeof lib_events;
  "lib/limits": typeof lib_limits;
  "lib/tokens": typeof lib_tokens;
  monsters: typeof monsters;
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
};
