// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFakeStorage } from "../demo/testStorage.js";
import {
  accessToken,
  challengeFor,
  finishSpotifyLogin,
  forgetSpotify,
  parsePlayer,
  parsePlaylists,
  parseRecent,
  parseSearch,
  pickDevice,
  playBody,
} from "./spotify.js";

beforeEach(() => {
  useFakeStorage();
  forgetSpotify();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function pending(userId = "u1") {
  sessionStorage.setItem(
    "shapeshift.spotify.pending",
    JSON.stringify({ userId, verifier: "v".repeat(43), state: "s", returnTo: "/training/workout" }),
  );
}

describe("PKCE", () => {
  it("derives the S256 challenge", async () => {
    // Checked against: printf %s <verifier> | openssl dgst -sha256 -binary | base64url
    expect(await challengeFor("dBjftJeZ4CVP-mJ92K9qFz9WRp2JVa3lEq5n_5UR8sM")).toBe(
      "d1mwHWX9iQdUCSoo91Ea_cXxAkWRVgoEL2mTsr87qUM",
    );
  });
});

describe("finishing the sign-in", () => {
  it("refuses a state it didn't send, without asking the server", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    pending();
    await expect(finishSpotifyLogin("u1", new URLSearchParams({ code: "c", state: "other" }))).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses a sign-in another account started in this tab", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    pending("u1");
    await expect(finishSpotifyLogin("u2", new URLSearchParams({ code: "c", state: "s" }))).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("hands the code to the server and returns to where it began", async () => {
    const fetch = vi.fn(async () => json({ accessToken: "a1", expiresAt: Date.now() + 3600_000 }));
    vi.stubGlobal("fetch", fetch);
    pending();
    expect(await finishSpotifyLogin("u1", new URLSearchParams({ code: "c", state: "s" }))).toBe("/training/workout");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/spotify/connect");
    expect(JSON.parse(init.body as string)).toMatchObject({ code: "c", verifier: "v".repeat(43) });
    // The token came back with the connect, so no second request is needed.
    expect(await accessToken("u1")).toBe("a1");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("access token", () => {
  it("asks the server once for callers that arrive together", async () => {
    const fetch = vi.fn(async () => json({ accessToken: "a1", expiresAt: Date.now() + 3600_000 }));
    vi.stubGlobal("fetch", fetch);
    expect(await Promise.all([accessToken("u1"), accessToken("u1")])).toEqual(["a1", "a1"]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("is null when the account has no Spotify connected", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "Spotify isn't connected." }, 404)));
    expect(await accessToken("u1")).toBeNull();
  });

  it("never hands one account's request to the next account to sign in", async () => {
    let answer!: (r: Response) => void;
    const fetch = vi
      .fn()
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)))
      .mockImplementation(async () => json({ accessToken: "b1", expiresAt: Date.now() + 3600_000 }));
    vi.stubGlobal("fetch", fetch);
    const forA = accessToken("u1");
    forgetSpotify(); // A signs out while A's request is still running
    expect(await accessToken("u2")).toBe("b1");
    answer(json({ accessToken: "a1", expiresAt: Date.now() + 3600_000 }));
    expect(await forA).toBe("a1");
    expect(await accessToken("u2")).toBe("b1");
  });

  it("isn't reused for a different account", async () => {
    const fetch = vi.fn(async () => json({ accessToken: "a1", expiresAt: Date.now() + 3600_000 }));
    vi.stubGlobal("fetch", fetch);
    await accessToken("u1");
    await accessToken("u2");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("player state", () => {
  it("reads the song, artists and whether it is playing", () => {
    expect(parsePlayer({ is_playing: true, item: { name: "Song", artists: [{ name: "A" }, { name: "B" }] } })).toEqual({
      title: "Song",
      artist: "A, B",
      playing: true,
    });
    expect(parsePlayer({ is_playing: false, item: null })).toBeNull();
  });
});

describe("music picker", () => {
  const song = (id: string) => ({ uri: `spotify:track:${id}`, name: `Song ${id}`, artists: [{ name: "A" }, { name: "B" }], album: { images: [{ url: "big" }, { url: "small" }] } });

  it("lists playlists with their song count and the small cover", () => {
    const items = parsePlaylists({ items: [{ uri: "spotify:playlist:1", name: "Push Day", images: [{ url: "big" }, { url: "small" }], tracks: { total: 35 } }, null] });
    expect(items).toEqual([{ uri: "spotify:playlist:1", title: "Push Day", sub: "Playlist · 35 songs", image: "small", round: false }]);
    // The later API's name for the count.
    expect(parsePlaylists({ items: [{ uri: "u", name: "n", images: null, items: { total: 3 } }] })[0]).toMatchObject({ sub: "Playlist · 3 songs", image: null });
  });

  it("puts songs first in search and skips the null entries Spotify sends", () => {
    const items = parseSearch({
      tracks: { items: [song("1"), null] },
      artists: { items: [{ uri: "spotify:artist:1", name: "Iron Pulse", images: [] }] },
      playlists: { items: [null, { uri: "spotify:playlist:2", name: "Power", owner: { display_name: "Sam" } }] },
    });
    expect(items.map((i) => [i.title, i.sub, i.round])).toEqual([
      ["Song 1", "Song · A, B", false],
      ["Iron Pulse", "Artist", true],
      ["Power", "Playlist · Sam", false],
    ]);
  });

  it("shows each recent song once", () => {
    expect(parseRecent({ items: [{ track: song("1") }, { track: song("2") }, { track: song("1") }] }).map((i) => i.title)).toEqual(["Song 1", "Song 2"]);
  });

  it("plays on the active device, else a phone, and never a restricted one", () => {
    const d = (id: string, type: string, active = false, restricted = false) => ({ id, type, is_active: active, is_restricted: restricted });
    expect(pickDevice({ devices: [d("pc", "Computer"), d("tv", "TV", true)] })).toBe("tv");
    expect(pickDevice({ devices: [d("pc", "Computer"), d("phone", "Smartphone")] })).toBe("phone");
    expect(pickDevice({ devices: [d("car", "Automobile", true, true)] })).toBeNull();
    expect(pickDevice({ devices: [] })).toBeNull();
  });

  it("plays a song by itself and anything else as its context", () => {
    expect(playBody("spotify:track:1")).toEqual({ uris: ["spotify:track:1"] });
    expect(playBody("spotify:playlist:1")).toEqual({ context_uri: "spotify:playlist:1" });
  });
});
