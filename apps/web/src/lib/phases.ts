import type { Entry, Phase } from "../storage/types.js";

/**
 * Phase logic. Pure functions over plain data, no I/O -- the same treatment the
 * calculation engine gets, for the same reason: this is the part that has to be
 * right, so it should be trivial to test in isolation.
 *
 * Phases are sequential and non-overlapping. Everything here relies on that
 * invariant and `sortPhases` establishes it.
 */

/** Oldest first. Every other function in this module assumes this order. */
export function sortPhases(phases: Phase[]): Phase[] {
  return [...phases].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/**
 * The phase you are in now: the one with no end date.
 *
 * At most one phase is ever open. If data somehow contains several, the latest
 * wins rather than throwing -- a broken phase list should not take down the app
 * when the entries themselves are still readable.
 */
export function activePhase(phases: Phase[]): Phase | null {
  const open = sortPhases(phases).filter((p) => p.endedAt === undefined);
  return open.length === 0 ? null : open[open.length - 1]!;
}

/**
 * Which phase a date falls in: the last phase that had started by then.
 *
 * Dates before the first phase began still resolve to that first phase. An entry
 * logged before you got around to naming your first block is not orphaned -- it
 * belongs to the block you were in, you just recorded the boundary later.
 */
export function phaseForDate(phases: Phase[], iso: string): Phase | null {
  const sorted = sortPhases(phases);
  if (sorted.length === 0) return null;

  let found: Phase | null = null;
  for (const phase of sorted) {
    if (phase.startedAt <= iso) found = phase;
    else break;
  }
  return found ?? sorted[0]!;
}

export function phaseForEntry(phases: Phase[], entry: Entry): Phase | null {
  return phaseForDate(phases, entry.recordedAt);
}

export function entriesInPhase(phases: Phase[], entries: Entry[], phaseId: string): Entry[] {
  return entries.filter((entry) => phaseForEntry(phases, entry)?.id === phaseId);
}

/**
 * The span a phase should be drawn across, measured by the entries it owns.
 *
 * Deliberately not the phase's own start/end dates. Phases meet with no gap --
 * one ends the day the next begins -- so drawing them by date makes the older
 * band reach across the newer phase's first reading. Spanning the data instead
 * means a band covers exactly the entries it explains, and nothing it does not.
 *
 * A phase with no entries yet returns a zero-width span; callers drop those
 * rather than drawing a band over a phase that has no presence on the chart.
 */
export function phaseSpan(
  phases: Phase[],
  entries: Entry[],
  phase: Phase,
): { from: string; to: string } {
  const owned = entriesInPhase(phases, entries, phase.id);
  if (owned.length === 0) return { from: phase.startedAt, to: phase.startedAt };

  const first = owned[0]!.recordedAt;
  const last = owned[owned.length - 1]!.recordedAt;

  // An entry predating the phase start (only possible for the earliest phase,
  // which absorbs everything before it) still needs covering.
  return { from: first < phase.startedAt ? first : phase.startedAt, to: last };
}

/**
 * Close the open phase and open a new one, returning every phase that changed.
 *
 * The previous phase ends on the day the new one starts rather than a day
 * earlier, so the bands meet with no gap between them. Membership resolves by
 * "last phase started on or before this date", so the shared boundary date
 * belongs to the new phase -- which is what starting a phase today should mean.
 */
export function startPhase(phases: Phase[], next: Phase): Phase[] {
  const current = activePhase(phases);
  const closed =
    current === null || current.id === next.id
      ? []
      : [{ ...current, endedAt: next.startedAt }];
  return [...closed, next];
}

/** A phase can only be removed once nothing depends on it. */
export function canDeletePhase(phases: Phase[], entries: Entry[], phaseId: string): boolean {
  if (phases.length <= 1) return false;
  return entriesInPhase(phases, entries, phaseId).length === 0;
}
