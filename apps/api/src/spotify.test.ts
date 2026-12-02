import { describe, expect, it, vi } from "vitest";
import { connectSpotify, spotifyAccessToken } from "./spotify.ts";

interface Row {
  userId: string;
  refreshToken: string;
  accessToken: string;
  expiresAt: Date;
}

/** The slice of Prisma the module uses, over one in-memory row per user. */
function fakeDb(initial?: Row) {
  const rows = new Map<string, Row>(initial ? [[initial.userId, { ...initial }]] : []);
  const db = {
    spotifyLink: {
      findUnique: vi.fn(async ({ where }: { where: { userId: string } }) => rows.get(where.userId) ?? null),
      upsert: vi.fn(async ({ where, create }: { where: { userId: string }; create: Row }) => {
        rows.set(where.userId, { ...create });
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { userId: string; refreshToken: string }; data: Partial<Row> }) => {
        const row = rows.get(where.userId);
        if (row?.refreshToken === where.refreshToken) rows.set(where.userId, { ...row, ...data });
      }),
      deleteMany: vi.fn(async ({ where }: { where: { userId: string; refreshToken?: string } }) => {
        const row = rows.get(where.userId);
        if (row !== undefined && (where.refreshToken === undefined || row.refreshToken === where.refreshToken)) rows.delete(where.userId);
      }),
    },
  };
  return { db: db as never, rows };
}

const NOW = Date.parse("2026-12-02T12:00:00Z");
const ok = (body: object) => new Response(JSON.stringify(body), { status: 200 });

describe("connecting", () => {
  it("keeps the tokens for the user and hands back the access token", async () => {
    const { db, rows } = fakeDb();
    const fetchFn = vi.fn(async () => ok({ access_token: "a1", refresh_token: "r1", expires_in: 3600 }));
    const token = await connectSpotify(db, fetchFn, "u1", { code: "c", verifier: "v".repeat(43), redirectUri: "https://x/spotify" }, NOW);
    expect(token).toEqual({ accessToken: "a1", expiresAt: NOW + 3600_000 });
    expect(rows.get("u1")?.refreshToken).toBe("r1");
  });
});

describe("access token", () => {
  const row = (expiresAt: number): Row => ({ userId: "u1", refreshToken: "r1", accessToken: "old", expiresAt: new Date(expiresAt) });

  it("is null when Spotify isn't connected", async () => {
    expect(await spotifyAccessToken(fakeDb().db, vi.fn(), "u1", NOW)).toBeNull();
  });

  it("is the stored one while it has more than a minute left, without calling Spotify", async () => {
    const fetchFn = vi.fn();
    expect(await spotifyAccessToken(fakeDb(row(NOW + 120_000)).db, fetchFn, "u1", NOW)).toEqual({
      accessToken: "old",
      expiresAt: NOW + 120_000,
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("refreshes once for callers that arrive together, saving a rotated refresh token", async () => {
    const { db, rows } = fakeDb(row(NOW));
    const fetchFn = vi.fn(async () => ok({ access_token: "new", refresh_token: "r2", expires_in: 3600 }));
    const [a, b] = await Promise.all([spotifyAccessToken(db, fetchFn, "u1", NOW), spotifyAccessToken(db, fetchFn, "u1", NOW)]);
    expect(a?.accessToken).toBe("new");
    expect(b?.accessToken).toBe("new");
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(rows.get("u1")).toMatchObject({ accessToken: "new", refreshToken: "r2" });
  });

  it("uses a refresh another server won instead of disconnecting", async () => {
    const { db, rows } = fakeDb(row(NOW));
    const fetchFn = vi.fn(async () => {
      // The other instance rotated the token first, so ours is now spent.
      rows.set("u1", { userId: "u1", refreshToken: "r2", accessToken: "theirs", expiresAt: new Date(NOW + 3600_000) });
      return new Response("", { status: 400 });
    });
    expect((await spotifyAccessToken(db, fetchFn, "u1", NOW))?.accessToken).toBe("theirs");
    expect(rows.has("u1")).toBe(true);
  });

  it("disconnects when Spotify refuses the refresh outright", async () => {
    const { db, rows } = fakeDb(row(NOW));
    expect(await spotifyAccessToken(db, vi.fn(async () => new Response("", { status: 400 })), "u1", NOW)).toBeNull();
    expect(rows.has("u1")).toBe(false);
  });

  it("keeps the connection when Spotify is down", async () => {
    const { db, rows } = fakeDb(row(NOW));
    await expect(spotifyAccessToken(db, vi.fn(async () => new Response("", { status: 503 })), "u1", NOW)).rejects.toThrow();
    expect(rows.has("u1")).toBe(true);
  });
});
