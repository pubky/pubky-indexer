import { scopeId } from './store.helpers.ts';
import type { IndexStore, ScopeKey } from './store.types.ts';

/**
 * A user's newest packet's homeserver as this device's own lookups found it, `null` before one did, and the one their
 * records are read from (`heldOnOf`). Only the first is ever sent a request for them: a saved file may name any.
 */
export interface Held {
  homeserver: string | null;
  heldOn: string;
}

/**
 * The homeserver a user's records are read from: the one their newest packet names once a scope of theirs is stored
 * there, else the one a scope of theirs was last written on, `null` for none. A homeserver that serves no record of a
 * user proves nothing of them, so a move to one, empty or failing, leaves what the one before served standing until it
 * serves one; before any lookup, what a saved file brought stands the same way.
 */
export function heldOnOf(
  homeserver: string | null,
  stored: ReadonlyArray<{ homeserver: string; stamp: number }>,
): string | null {
  let last: { homeserver: string; stamp: number } | null = null;
  for (const scope of stored) {
    if (scope.homeserver === homeserver) return homeserver;
    if (last === null || scope.stamp > last.stamp) last = scope;
  }
  return last?.homeserver ?? homeserver;
}

/** Each of the users resolved or with a scope stored, with where their records are read from; others are left out. */
export async function readHeld<D>(store: IndexStore<D>, users: Iterable<string>): Promise<Map<string, Held>> {
  const asked = new Set(users);
  if (asked.size === 0) return new Map();
  const resolved = await store.readUserHomeservers([...asked]);
  const own = new Map<string, ScopeKey[]>();
  for (const scope of await store.listScopes()) {
    if (asked.has(scope.author)) own.set(scope.author, [...(own.get(scope.author) ?? []), scope]);
  }
  // Only a user with nothing stored on the homeserver their packet names needs the stamps of the others.
  const away = [...own].flatMap(([user, scopes]) =>
    scopes.some(({ homeserver }) => homeserver === resolved.get(user)?.homeserver) ? [] : scopes,
  );
  const stamps =
    away.length === 0 ? new Map<string, number>() : (await store.exportScopes(away, { runs: false })).stamps;
  const held = new Map<string, Held>();
  for (const user of asked) {
    const homeserver = resolved.get(user)?.homeserver ?? null;
    const stored = (own.get(user) ?? []).map((scope) => ({
      homeserver: scope.homeserver,
      stamp: stamps.get(scopeId(scope)) ?? 0,
    }));
    const heldOn = heldOnOf(homeserver, stored);
    if (heldOn !== null) held.set(user, { homeserver, heldOn });
  }
  return held;
}
