import type { AccountUser } from "../auth.js";
import { createLocalRepo } from "../storage/localRepo.js";

/**
 * The demo: the whole app on sample data, with no account and no server.
 *
 * Whether this tab is in the demo is decided once, before React mounts, and
 * held in sessionStorage so it belongs to this tab alone. A real account open
 * in another tab never sees it, and a fresh tab opened on `/` is never the
 * demo. Entering and leaving reload the page, so nothing below has to react to
 * the flag changing while it is mounted.
 *
 * Everything the demo writes lives under its own keys. A real account's
 * session hint, cached user and data on the same browser are never read,
 * changed or cleared from here.
 */

export const DEMO_USER_ID = "demo";

/** No name, no email: the demo is nobody. */
export const DEMO_USER: AccountUser = {
  id: DEMO_USER_ID,
  email: "",
  username: null,
  firstName: "Demo",
  lastName: "account",
};

export const DEMO_FLAG = "shapeshift.demo";
/** The local date the stored demo copy was generated for. */
export const DEMO_GENERATED_ON = "shapeshift.demo.generatedOn";
/** The theme, scoped so a visitor's choice never carries over to a real user. */
export const DEMO_THEME_KEY = "shapeshift.demo.theme.v1";

const DEMO_MEAL_DRAFTS = `shapeshift.mealDraft.${DEMO_USER_ID}.`;
const DEMO_PHOTOS_DB = `shapeshift.photos.${DEMO_USER_ID}`;

export function isDemo(): boolean {
  try {
    return window.sessionStorage.getItem(DEMO_FLAG) === "1";
  } catch {
    return false;
  }
}

export function enterDemo(): void {
  window.sessionStorage.setItem(DEMO_FLAG, "1");
}

/** Removes everything the demo stored, and nothing else. Keeps the flag. */
export function clearDemoData(): void {
  createLocalRepo(DEMO_USER_ID).clear();
  try {
    window.localStorage.removeItem(DEMO_GENERATED_ON);
    window.localStorage.removeItem(DEMO_THEME_KEY);
  } catch {
    /* Nothing stored, then. */
  }

  const drafts: string[] = [];
  for (let i = 0; i < window.sessionStorage.length; i++) {
    const key = window.sessionStorage.key(i);
    if (key?.startsWith(DEMO_MEAL_DRAFTS) === true) drafts.push(key);
  }
  for (const key of drafts) window.sessionStorage.removeItem(key);

  if (typeof window.indexedDB !== "undefined") window.indexedDB.deleteDatabase(DEMO_PHOTOS_DB);
}

export function leaveDemo(): void {
  clearDemoData();
  window.sessionStorage.removeItem(DEMO_FLAG);
}

/** `/demo` is the link sent to clients: it enters the demo and becomes `/`. */
export function consumeDemoPath(): void {
  if (window.location.pathname !== "/demo") return;
  enterDemo();
  window.history.replaceState(null, "", "/");
}
