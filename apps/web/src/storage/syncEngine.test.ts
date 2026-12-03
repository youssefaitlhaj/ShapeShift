// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFakeStorage } from "../demo/testStorage.js";
import { createLocalRepo, stamp } from "./localRepo.js";
import { applySync, planSync } from "./syncEngine.js";
import type { Entry } from "./types.js";

/*
 * A stand-in for POST/GET /sync over weigh-ins alone, following the server's
 * rules: every write takes the server's own stamp, `since` returns only rows
 * stamped after it and adds the counts, and the profile is left out of a
 * changes-only reply when it hasn't changed. The server clock moves an hour
 * per stamp, so the 5-minute overlap never reaches back to the previous one.
 */
type Row = Entry & { updatedAt: string; deletedAt: string | null };

const EMPTY = ["phases", "plans", "workouts", "meals", "savedMeals", "favoriteFoods", "drinks", "drinkLogs", "supplements", "supplementLogs"];

function fakeServer() {
  let tick = 0;
  const stampNow = () => new Date(Date.UTC(2026, 11, 1) + ++tick * 3_600_000).toISOString();
  const rows = new Map<string, Row>();
  const profile = { sex: "male", birthDate: "1990-01-01", unitSystem: "metric", updatedAt: stampNow() };
  const sent: Array<{ method: string; since: string | undefined; entries: Row[]; profile: boolean; pushed: Entry[] }> = [];

  function reply(since: string | undefined, method: string, pushed: Entry[]) {
    const entries = [...rows.values()].filter((r) => since === undefined || r.updatedAt > since);
    const withProfile = since === undefined || profile.updatedAt > since;
    sent.push({ method, since, entries, profile: withProfile, pushed });
    return {
      ...(withProfile ? { profile } : {}),
      entries,
      ...Object.fromEntries(EMPTY.map((name) => [name, []])),
      serverTime: stampNow(),
      ...(since === undefined
        ? {}
        : { partial: true, counts: { entries: rows.size, ...Object.fromEntries(EMPTY.map((name) => [name, 0])) } }),
    };
  }

  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    let body: object;
    if (init?.method === "POST") {
      const push = JSON.parse(init.body as string) as { since?: string; entries: Array<Entry & { deleted?: boolean }> };
      for (const { deleted, ...entry } of push.entries) {
        rows.set(entry.id, { ...entry, updatedAt: stampNow(), deletedAt: deleted === true ? stampNow() : null });
      }
      body = reply(push.since, "POST", push.entries);
    } else {
      body = reply(new URL(url, "http://x").searchParams.get("since") ?? undefined, "GET", []);
    }
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  });

  /** Another device's write, landing straight on the server. */
  const add = (id: string, weightKg: number) =>
    rows.set(id, { id, recordedAt: "2026-12-01", weightKg, updatedAt: stampNow(), deletedAt: null });

  return { fetch, sent, add };
}

async function sync(repo: ReturnType<typeof createLocalRepo>, full = false) {
  return applySync(repo, await planSync(repo, full), new Map());
}

let server: ReturnType<typeof fakeServer>;
let repo: ReturnType<typeof createLocalRepo>;

beforeEach(async () => {
  useFakeStorage();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
  server = fakeServer();
  vi.stubGlobal("fetch", server.fetch);
  server.add("e1", 80);
  server.add("e2", 81);
  repo = createLocalRepo("u1");
  await sync(repo); // the device's first sync
  server.sent.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ids = () =>
  repo
    .read()
    .entries.map((e) => e.id)
    .sort();

describe("sync after the first one", () => {
  it("downloads only what changed and uploads nothing unchanged", async () => {
    server.add("e3", 82);
    const result = await sync(repo);

    const [get, post] = server.sent;
    expect(get?.since).toBeDefined();
    expect(get?.entries.map((e) => e.id)).toEqual(["e3"]);
    expect(get?.profile).toBe(false);
    expect(post?.pushed).toEqual([]);
    expect(ids()).toEqual(["e1", "e2", "e3"]);
    expect(result.incomplete).toBe(false);
  });

  it("keeps the profile when it wasn't sent", async () => {
    await sync(repo);
    expect(repo.read().profile?.sex).toBe("male");
  });

  it("uploads what this device changed", async () => {
    vi.setSystemTime(new Date("2026-12-02T11:00:00Z"));
    repo.saveEntry(stamp({ id: "e1", recordedAt: "2026-12-01", weightKg: 79.5 }));
    await sync(repo);

    expect(server.sent[1]?.pushed.map((e) => e.id)).toEqual(["e1"]);
    expect(repo.read().entries.find((e) => e.id === "e1")?.weightKg).toBe(79.5);
  });

  it("notices a device that lost a record, and a full sync brings it back", async () => {
    const local = repo.read();
    repo.replace({ ...local, entries: local.entries.filter((e) => e.id !== "e2") });

    expect((await sync(repo)).incomplete).toBe(true);
    const result = await sync(repo, true);

    expect(server.sent[2]?.since).toBeUndefined();
    expect(result.incomplete).toBe(false);
    expect(ids()).toEqual(["e1", "e2"]);
  });

  it("takes a deletion made on another device", async () => {
    vi.setSystemTime(new Date("2026-12-02T11:00:00Z"));
    const other = createLocalRepo("u1-other");
    await sync(other);
    vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
    other.saveEntry(stamp({ id: "e2", recordedAt: "2026-12-01", weightKg: 81 }, true));
    await sync(other);

    await sync(repo);
    expect(repo.read().entries.find((e) => e.id === "e2")?.deleted).toBe(true);
  });
});
