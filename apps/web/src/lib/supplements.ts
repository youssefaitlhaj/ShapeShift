import { type SupplementProduct, fold } from "./foods.js";
import { addDays, localToday } from "./nutrition.js";
import type { MealTiming, PlanEntry, Supplement, SupplementLog } from "../storage/types.js";

/**
 * The arithmetic of supplements: what a name suggests, what's due, and which
 * days were kept, as pure functions over the plan and the logs, the way
 * `drinks.ts` is over drinks.
 */

export const EVERY_DAY: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

/** The moment things are measured against: a local date and a local "HH:MM". */
export interface Now {
  date: string;
  time: string;
}

export function clockNow(now = new Date()): Now {
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  return { date: localToday(now), time: `${hours}:${minutes}` };
}

export interface TimingSuggestion {
  key: string;
  label: string;
  meal: MealTiming;
  time: string;
  /** Why, in a sentence, for whoever is about to accept it. */
  note: string;
  /** Absent when the app is making its own choice; see `OWN_CHOICES` in sources.ts. */
  sourceUrl?: string;
  pattern: RegExp;
}

/** Clock times are the app's own: the sources speak to food, not to the hour. */
const BEFORE_MEAL = "07:30";
const WITH_MEAL = "13:00";
const ANY_TIME = "09:00";

/**
 * What the app can suggest, and why. Only what a source supports is here: a
 * supplement that isn't is left for you to schedule, not guessed at.
 *
 * A multivitamin comes first because it wins over any ingredient it lists.
 */
export const SUGGESTIONS: readonly TimingSuggestion[] = [
  {
    key: "multivitamin",
    label: "Multivitamin",
    meal: "with",
    time: WITH_MEAL,
    note: "No source sets a rule for multivitamins as a whole. Most contain vitamin D, which absorbs better with some fat, so this is the app's own suggestion.",
    pattern: /\bmulti[\s-]?(vit|mineral)/,
  },
  {
    key: "creatine",
    label: "Creatine",
    meal: "any",
    time: ANY_TIME,
    note: "Research hasn't settled on a best time. Some favours after exercise over before, but not firmly, so after training is a fair choice on days you train.",
    sourceUrl: "https://doi.org/10.3390/nu13082844",
    pattern: /\b(creatin|kreatin|creapure)/,
  },
  {
    key: "vitamin-d",
    label: "Vitamin D",
    meal: "with",
    time: WITH_MEAL,
    note: "Absorbed better with a meal or snack containing some fat.",
    sourceUrl: "https://medlineplus.gov/vitamind.html",
    pattern: /\bvitamine?[\s-]*d[\s-]*\d?\b|\bd3\b|\bcholecalciferol\b/,
  },
  {
    key: "omega-3",
    label: "Omega-3",
    meal: "with",
    time: WITH_MEAL,
    note: "Fish oil is better absorbed with a meal.",
    sourceUrl: "https://ods.od.nih.gov/pubs/Scoop_February_2024.pdf",
    pattern: /\bomega[\s-]*3\b|\bfish\s*oil\b|\bfisch(o|oe)l\b/,
  },
  {
    key: "iron",
    label: "Iron",
    meal: "before",
    time: BEFORE_MEAL,
    note: "Best absorbed on an empty stomach. If it upsets yours, take it with a little food.",
    sourceUrl: "https://medlineplus.gov/ency/article/007478.htm",
    pattern: /\b(iron|eisen|ferrous)\b/,
  },
  {
    key: "magnesium",
    label: "Magnesium",
    meal: "with",
    time: WITH_MEAL,
    note: "Taking magnesium gluconate with meals helps prevent side effects; other forms may differ.",
    sourceUrl: "https://medlineplus.gov/druginfo/meds/a601072.html",
    pattern: /\bmagnesium\b/,
  },
  {
    key: "calcium",
    label: "Calcium",
    meal: "with",
    time: WITH_MEAL,
    note: "Calcium carbonate is absorbed best with food. Check which form yours is.",
    sourceUrl: "https://ods.od.nih.gov/HealthInformation/ODS_Frequently_Asked_Questions.aspx",
    pattern: /\b(calcium|kalzium)\b/,
  },
];

/**
 * The suggestion for a name, or null when there isn't one to stand behind.
 *
 * A combination is left blank: "Calcium + Iron" has two answers that disagree,
 * and choosing one would look more certain than it is.
 */
export function suggestTiming(name: string): TimingSuggestion | null {
  const folded = fold(name);
  const matches = SUGGESTIONS.filter((s) => s.pattern.test(folded));
  if (matches[0]?.key === "multivitamin") return matches[0];
  return matches.length === 1 ? matches[0]! : null;
}

export function entryFrom(suggestion: Pick<TimingSuggestion, "time" | "meal">, newId: () => string): PlanEntry {
  return { id: newId(), time: suggestion.time, meal: suggestion.meal, days: [...EVERY_DAY] };
}

/** A supplement from a product's label, with whatever timing its name suggests. */
export function supplementFromProduct(product: SupplementProduct, today: string, newId: () => string): Supplement {
  const made: Supplement = { id: newId(), name: product.name, code: product.code, startedOn: today, plan: [] };
  if (product.brand !== undefined) made.brand = product.brand;
  if (product.dose !== undefined) made.dose = product.dose;
  const suggestion = suggestTiming(product.name);
  if (suggestion !== null) made.plan = [entryFrom(suggestion, newId)];
  return made;
}

/** A saved supplement with this barcode, so scanning a tub twice doesn't save it twice. */
export function supplementWithCode(supplements: Supplement[], code: string): Supplement | undefined {
  return supplements.find((s) => s.code === code);
}

function weekday(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d).getDay();
}

/** Whole days from `a` to `b`, counted on the calendar so a clock change can't make one 23 hours. */
function daysBetween(a: string, b: string): number {
  const utc = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

/** Longest interval the plan allows: past three months it's no longer a routine. */
export const MAX_EVERY_DAYS = 90;

/**
 * Whether an entry runs on a date. An interval runs on its start date and every
 * `everyDays` after it, whatever the weekday; a missed dose doesn't move the
 * next one, so the schedule stays where you can count on it.
 */
export function isDue(entry: PlanEntry, date: string): boolean {
  if (entry.everyDays !== undefined && entry.startsOn !== undefined) {
    const since = daysBetween(entry.startsOn, date);
    return since >= 0 && since % entry.everyDays === 0;
  }
  return entry.days.includes(weekday(date));
}

/** The next `count` dates the entry runs on, from `from` on (itself included). */
export function nextDates(entry: PlanEntry, from: string, count: number): string[] {
  const out: string[] = [];
  if (entry.everyDays !== undefined && entry.startsOn !== undefined) {
    const since = daysBetween(entry.startsOn, from);
    // The first due date on or after `from`: the start itself, if it's still ahead.
    let next = since <= 0 ? entry.startsOn : addDays(entry.startsOn, Math.ceil(since / entry.everyDays) * entry.everyDays);
    while (out.length < count) {
      out.push(next);
      next = addDays(next, entry.everyDays);
    }
    return out;
  }
  if (entry.days.length === 0) return out;
  for (let date = from; out.length < count; date = addDays(date, 1)) if (isDue(entry, date)) out.push(date);
  return out;
}

/** The entry turned into an interval of `everyDays` from `startsOn`, or back to weekdays. */
export function withInterval(entry: PlanEntry, interval: { everyDays: number; startsOn: string } | null): PlanEntry {
  const { everyDays: _e, startsOn: _s, ...rest } = entry;
  if (interval === null) return rest;
  // Kept as every day so a client that doesn't know intervals still asks daily rather than never.
  return { ...rest, days: [...EVERY_DAY], everyDays: interval.everyDays, startsOn: interval.startsOn };
}

function entriesOn(supplement: Supplement, date: string): PlanEntry[] {
  return supplement.plan.filter((e) => isDue(e, date)).sort((a, b) => a.time.localeCompare(b.time));
}

/**
 * Which planned dose each of a day's logs answers.
 *
 * A log goes to the entry it names. One whose entry has gone -- the plan was
 * edited since -- goes to the earliest dose still open, and past those it's an
 * extra. A second tick of the same dose answers nothing new, so it can't stand
 * in for another: two phones ticking the morning dose don't make the evening
 * one taken.
 */
function matchLogs(entries: PlanEntry[], logs: SupplementLog[]): { byEntry: Map<string, SupplementLog>; extras: number } {
  const byEntry = new Map<string, SupplementLog>();
  const known = new Set(entries.map((e) => e.id));
  const loose: SupplementLog[] = [];
  for (const log of logs) {
    if (log.entryId === undefined || !known.has(log.entryId)) loose.push(log);
    else if (!byEntry.has(log.entryId)) byEntry.set(log.entryId, log);
  }
  let extras = 0;
  for (const log of loose) {
    const open = entries.find((e) => !byEntry.has(e.id));
    if (open === undefined) extras++;
    else byEntry.set(open.id, log);
  }
  return { byEntry, extras };
}

function logsOf(supplement: Supplement, logs: SupplementLog[], date: string): SupplementLog[] {
  return logs.filter((l) => l.supplementId === supplement.id && l.takenOn === date);
}

export interface Dose {
  supplement: Supplement;
  entry: PlanEntry;
  log?: SupplementLog;
  state: "taken" | "due" | "later";
}

/** A day's planned doses in time order, whichever supplement they belong to. */
export function dosesFor(supplements: Supplement[], logs: SupplementLog[], date: string, now: Now): Dose[] {
  const doses: Dose[] = [];
  for (const supplement of supplements) {
    const entries = entriesOn(supplement, date);
    const { byEntry } = matchLogs(entries, logsOf(supplement, logs, date));
    for (const entry of entries) {
      const log = byEntry.get(entry.id);
      if (log !== undefined) doses.push({ supplement, entry, log, state: "taken" });
      // A past day is over, so all of it can be ticked; only today has a "later".
      else doses.push({ supplement, entry, state: date === now.date && entry.time > now.time ? "later" : "due" });
    }
  }
  return doses.sort((a, b) => a.entry.time.localeCompare(b.entry.time));
}

/** What's left to take today. Empty means nothing to ask about. */
export function openDoses(supplements: Supplement[], logs: SupplementLog[], now: Now): Dose[] {
  return dosesFor(supplements, logs, now.date, now).filter((d) => d.state !== "taken");
}

export function logDose(dose: Pick<Dose, "supplement" | "entry">, date: string, now: Now, newId: () => string): SupplementLog {
  const log: SupplementLog = {
    id: newId(),
    takenOn: date,
    supplementId: dose.supplement.id,
    entryId: dose.entry.id,
    name: dose.supplement.name,
  };
  // Ticked afterwards, the time of the tick isn't the time it was taken.
  if (date === now.date) log.takenAt = now.time;
  return log;
}

export type DayState =
  /** Everything planned was taken -- or something was, on a day with no plan. */
  | "taken"
  | "partial"
  | "missed"
  /** Today, still open. It isn't missed until it's over. */
  | "pending"
  /** Nothing was planned: off the plan, or before you started. */
  | "off";

export interface SupplementDay {
  date: string;
  state: DayState;
}

/** The last `days` days up to and including `today`, oldest first. */
export function supplementDays(supplement: Supplement, logs: SupplementLog[], today: string, days: number): SupplementDay[] {
  const out: SupplementDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const entries = entriesOn(supplement, date);
    const { byEntry, extras } = matchLogs(entries, logsOf(supplement, logs, date));
    const taken = byEntry.size + extras;
    let state: DayState;
    if (taken > 0 && taken >= entries.length) state = "taken";
    else if (date === today && entries.length > 0) state = "pending";
    else if (taken > 0) state = "partial";
    else if (entries.length > 0 && date >= supplement.startedOn) state = "missed";
    else state = "off";
    out.push({ date, state });
  }
  return out;
}

/** Days fully taken, out of those that have been decided. An open today isn't one yet. */
export function adherence(days: SupplementDay[]): { taken: number; of: number } {
  return {
    taken: days.filter((d) => d.state === "taken").length,
    of: days.filter((d) => d.state === "taken" || d.state === "partial" || d.state === "missed").length,
  };
}

export const MEAL_LABELS: Readonly<Record<MealTiming, string>> = {
  before: "Before a meal",
  with: "With a meal",
  after: "After a meal",
  any: "Any time",
};

/** "With a meal · 13:00". A time on its own when the meal doesn't matter. */
export function describeWhen(entry: Pick<PlanEntry, "time" | "meal">): string {
  return entry.meal === "any" ? entry.time : `${MEAL_LABELS[entry.meal]} · ${entry.time}`;
}

/** Week order, Monday first, as `days` are shown. */
export const WEEK: ReadonlyArray<{ day: number; short: string; letter: string }> = [
  { day: 1, short: "Mon", letter: "M" },
  { day: 2, short: "Tue", letter: "T" },
  { day: 3, short: "Wed", letter: "W" },
  { day: 4, short: "Thu", letter: "T" },
  { day: 5, short: "Fri", letter: "F" },
  { day: 6, short: "Sat", letter: "S" },
  { day: 0, short: "Sun", letter: "S" },
];

/** The whole of an entry: when, and on which days unless it's all of them. */
export function describeEntry(entry: PlanEntry): string {
  const when = describeWhen(entry);
  if (entry.everyDays !== undefined) return `${when} · every ${entry.everyDays} days`;
  if (entry.days.length >= 7) return when;
  const days = WEEK.filter((w) => entry.days.includes(w.day)).map((w) => w.short);
  return `${when} · ${days.join(", ")}`;
}
