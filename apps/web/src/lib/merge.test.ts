import { describe, expect, it } from "vitest";
import {
  type Tracked,
  type Watermarks,
  applyResolutions,
  mergeRecords,
  sameContent,
} from "./merge.js";

interface Row {
  id: string;
  weightKg: number;
  notes?: string;
}

/** Last sync happened at noon, on both clocks. */
const marks: Watermarks = { local: "2026-08-20T12:00:00.000Z", server: "2026-08-20T12:00:00.000Z" };

const BEFORE = "2026-08-20T09:00:00.000Z";
const AFTER = "2026-08-20T18:00:00.000Z";
const LATER = "2026-08-20T20:00:00.000Z";

function row(id: string, weightKg: number, updatedAt: string, extra: Partial<Tracked<Row>> = {}) {
  return { id, weightKg, updatedAt, ...extra } as Tracked<Row>;
}

describe("sameContent", () => {
  it("compares nested lists by structure, not reference or key order", () => {
    const a = { id: "w", sets: [{ reps: 8, weightKg: 60 }], updatedAt: BEFORE } as unknown as Tracked<Row>;
    const b = { id: "w", sets: [{ weightKg: 60, reps: 8 }], updatedAt: AFTER } as unknown as Tracked<Row>;
    const c = { id: "w", sets: [{ weightKg: 62.5, reps: 8 }], updatedAt: AFTER } as unknown as Tracked<Row>;
    expect(sameContent(a, b)).toBe(true);
    expect(sameContent(a, c)).toBe(false);
  });

  it("ignores the timestamp", () => {
    expect(sameContent(row("a", 80, BEFORE), row("a", 80, AFTER))).toBe(true);
  });

  it("sees a differing measurement", () => {
    expect(sameContent(row("a", 80, BEFORE), row("a", 81, BEFORE))).toBe(false);
  });

  it("treats two tombstones as equal regardless of their fields", () => {
    const a = row("a", 80, BEFORE, { deleted: true });
    const b = row("a", 99, AFTER, { deleted: true });
    expect(sameContent(a, b)).toBe(true);
  });

  it("treats a tombstone and a live record as different", () => {
    expect(sameContent(row("a", 80, BEFORE, { deleted: true }), row("a", 80, BEFORE))).toBe(false);
  });

  it("treats an absent optional and an undefined one as the same", () => {
    const a = { id: "a", weightKg: 80, updatedAt: BEFORE } as Tracked<Row>;
    // Cast through unknown: exactOptionalPropertyTypes rejects an explicit
    // undefined for `notes?: string`, which is exactly the shape arriving from
    // JSON round-trips that this comparison has to tolerate.
    const b = { id: "a", weightKg: 80, notes: undefined, updatedAt: BEFORE } as unknown as Tracked<Row>;
    expect(sameContent(a, b)).toBe(true);
  });
});

describe("mergeRecords", () => {
  it("pushes a record the server has never seen", () => {
    const plan = mergeRecords([row("a", 80, AFTER)], [], marks);
    expect(plan.toServer.map((r) => r.id)).toEqual(["a"]);
    expect(plan.toLocal).toEqual([]);
    expect(plan.conflicts).toEqual([]);
  });

  it("pulls a record this device has never seen", () => {
    const plan = mergeRecords([], [row("a", 80, AFTER)], marks);
    expect(plan.toLocal.map((r) => r.id)).toEqual(["a"]);
    expect(plan.toServer).toEqual([]);
  });

  it("does nothing when both sides already agree", () => {
    const plan = mergeRecords([row("a", 80, AFTER)], [row("a", 80, BEFORE)], marks);
    expect(plan).toEqual({ toLocal: [], toServer: [], conflicts: [] });
  });

  it("pushes when only this device changed", () => {
    const plan = mergeRecords([row("a", 81, AFTER)], [row("a", 80, BEFORE)], marks);
    expect(plan.toServer.map((r) => r.weightKg)).toEqual([81]);
    expect(plan.conflicts).toEqual([]);
  });

  it("pulls when only the server changed", () => {
    const plan = mergeRecords([row("a", 80, BEFORE)], [row("a", 82, AFTER)], marks);
    expect(plan.toLocal.map((r) => r.weightKg)).toEqual([82]);
    expect(plan.conflicts).toEqual([]);
  });

  it("asks only when both sides changed", () => {
    const plan = mergeRecords([row("a", 81, AFTER)], [row("a", 82, LATER)], marks);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0]?.local.weightKg).toBe(81);
    expect(plan.conflicts[0]?.server.weightKg).toBe(82);
    expect(plan.toLocal).toEqual([]);
    expect(plan.toServer).toEqual([]);
  });

  /*
   * The scenario from the design: two entries added offline, one entry added
   * and one edited on the server. Exactly one prompt; the other three survive.
   */
  it("keeps every non-conflicting record while asking about the one clash", () => {
    const local = [row("aug20", 80, AFTER), row("aug21", 79, AFTER)];
    const server = [row("aug19", 82, AFTER), row("aug20", 77, LATER)];
    const plan = mergeRecords(local, server, marks);

    expect(plan.conflicts.map((c) => c.id)).toEqual(["aug20"]);
    expect(plan.toServer.map((r) => r.id)).toEqual(["aug21"]);
    expect(plan.toLocal.map((r) => r.id)).toEqual(["aug19"]);
  });

  it("propagates a local delete to the server", () => {
    const plan = mergeRecords(
      [row("a", 80, AFTER, { deleted: true })],
      [row("a", 80, BEFORE)],
      marks,
    );
    expect(plan.toServer[0]?.deleted).toBe(true);
  });

  it("propagates a server delete to this device", () => {
    const plan = mergeRecords(
      [row("a", 80, BEFORE)],
      [row("a", 80, AFTER, { deleted: true })],
      marks,
    );
    expect(plan.toLocal[0]?.deleted).toBe(true);
  });

  /*
   * Deleting here while it was edited there is the case a naive union gets
   * wrong: the edit would resurrect a record the user deliberately removed.
   */
  it("asks when one side deleted and the other edited", () => {
    const plan = mergeRecords(
      [row("a", 80, AFTER, { deleted: true })],
      [row("a", 85, LATER)],
      marks,
    );
    expect(plan.conflicts).toHaveLength(1);
  });

  it("does not ask when both sides deleted the same record", () => {
    const plan = mergeRecords(
      [row("a", 80, AFTER, { deleted: true })],
      [row("a", 80, LATER, { deleted: true })],
      marks,
    );
    expect(plan).toEqual({ toLocal: [], toServer: [], conflicts: [] });
  });

  /*
   * A phone whose clock is days fast must not be able to win merges it did not
   * earn. Each side is compared only against its own watermark, so a local
   * timestamp far in the future says nothing about whether the server changed.
   */
  it("does not let a skewed device clock decide a server-only change", () => {
    const skewed: Watermarks = { local: "2026-09-30T00:00:00.000Z", server: marks.server };
    const plan = mergeRecords([row("a", 80, AFTER)], [row("a", 82, LATER)], skewed);
    // Local's stamp is behind its own (future) watermark, so only the server
    // counts as changed -- a pull, not a conflict and not a wrongful push.
    expect(plan.toLocal.map((r) => r.weightKg)).toEqual([82]);
    expect(plan.conflicts).toEqual([]);
  });

  it("falls back to the server when neither side looks changed but they differ", () => {
    const plan = mergeRecords([row("a", 81, BEFORE)], [row("a", 82, BEFORE)], marks);
    expect(plan.toLocal.map((r) => r.weightKg)).toEqual([82]);
  });
});

describe("applyResolutions", () => {
  const plan = mergeRecords([row("a", 81, AFTER)], [row("a", 82, LATER)], marks);

  it("pushes the local version when the user keeps theirs", () => {
    const out = applyResolutions(plan, new Map([["a", "local" as const]]));
    expect(out.toServer.map((r) => r.weightKg)).toEqual([81]);
    expect(out.conflicts).toEqual([]);
  });

  it("writes the server version when the user keeps the server's", () => {
    const out = applyResolutions(plan, new Map([["a", "server" as const]]));
    expect(out.toLocal.map((r) => r.weightKg)).toEqual([82]);
    expect(out.conflicts).toEqual([]);
  });

  it("changes nothing on either side when the choice is left unmade", () => {
    const out = applyResolutions(plan, new Map());
    expect(out.toLocal).toEqual([]);
    expect(out.toServer).toEqual([]);
    expect(out.conflicts).toHaveLength(1);
  });
});

describe("mergeRecords with a changes-only server list", () => {
  it("leaves alone a record the server didn't send and this device didn't change", () => {
    const plan = mergeRecords([row("a", 80, BEFORE)], [], marks, true);
    expect(plan.toServer).toEqual([]);
  });

  it("still pushes one this device changed or created", () => {
    const plan = mergeRecords([row("a", 80, BEFORE), row("b", 81, AFTER)], [], marks, true);
    expect(plan.toServer.map((r) => r.id)).toEqual(["b"]);
  });

  it("pushes every record the server lacks when the list is complete", () => {
    const plan = mergeRecords([row("a", 80, BEFORE)], [], marks);
    expect(plan.toServer.map((r) => r.id)).toEqual(["a"]);
  });
});
