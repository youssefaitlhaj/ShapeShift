/**
 * Meal drafts: a plate being put together that hasn't been logged yet.
 *
 * They live in sessionStorage, written as they change. Any write anywhere in
 * the app -- starring a food in the picker, a sync arriving -- remounts every
 * screen (see SignedIn in main.tsx), and a plate of six weighed ingredients is
 * too much to lose to that. Session-scoped: a draft, not a record.
 *
 * Keys carry the account, like localRepo's. A tab outlives a sign-out, so
 * without that the next person to sign in on it would open the last one's
 * half-built meal, photo and all. Drafts are also wiped at sign-out.
 */

const PREFIX = "shapeshift.mealDraft.";

const keyFor = (userId: string, id: string) => `${PREFIX}${userId}.${id}`;

export function readMealDraft<T>(userId: string, id: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(keyFor(userId, id));
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

export function writeMealDraft(userId: string, id: string, draft: unknown): void {
  try {
    if (draft === null) window.sessionStorage.removeItem(keyFor(userId, id));
    else window.sessionStorage.setItem(keyFor(userId, id), JSON.stringify(draft));
  } catch {
    // A full session store costs the safety net, not the edit.
  }
}

/** Every account's drafts on this tab. Run at sign-out. */
export function clearMealDrafts(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i);
      if (key?.startsWith(PREFIX) === true) keys.push(key);
    }
    for (const key of keys) window.sessionStorage.removeItem(key);
  } catch {
    // Storage unavailable: there is nothing in it to clear.
  }
}
