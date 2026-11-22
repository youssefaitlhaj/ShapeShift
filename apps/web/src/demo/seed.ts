import type { Food } from "../lib/foods.js";
import { type LocalRepo, createLocalRepo } from "../storage/localRepo.js";
import { generateDemoData } from "./generate.js";
import { DEMO_GENERATED_ON, DEMO_USER_ID, clearDemoData } from "./mode.js";

/**
 * The demo's copy in this browser, kept for the day.
 *
 * A visitor's edits survive a reload, so clicking around feels like a real
 * account. On a later day the copy is made again, because sample data whose
 * "today" was last week reads as an abandoned app rather than a live one.
 */

function generatedOn(): string | null {
  try {
    return window.localStorage.getItem(DEMO_GENERATED_ON);
  } catch {
    return null;
  }
}

export async function ensureDemoData(
  today: string,
  loadFoods: () => Promise<Food[]>,
  nowTime?: string,
): Promise<LocalRepo> {
  const repo = createLocalRepo(DEMO_USER_ID);
  if (generatedOn() === today && repo.read().profile !== null) return repo;

  const foods = new Map((await loadFoods()).map((f) => [f.code, f] as const));
  const snapshot = generateDemoData(today, foods, nowTime);

  clearDemoData();
  try {
    repo.replace(snapshot);
    window.localStorage.setItem(DEMO_GENERATED_ON, today);
  } catch (error) {
    // Half a demo is worse than none: leave nothing behind to be mistaken for it.
    clearDemoData();
    throw new Error(
      "The demo couldn't be saved in this browser. It may be out of storage space, or in a private window that doesn't allow it.",
      { cause: error },
    );
  }
  return repo;
}

/** Puts the demo back as it started. The caller reloads the page. */
export function resetDemoData(): void {
  clearDemoData();
}
