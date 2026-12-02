// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFakeStorage } from "../demo/testStorage.js";
import { accessToken, challengeFor, finishSpotifyLogin, parsePlayer, spotifyKey } from "./spotify.js";

beforeEach(() => {
  useFakeStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function tokenResponse(access: string, refresh?: string) {
  return new Response(JSON.stringify({ access_token: access, expires_in: 3600, ...(refresh ? { refresh_token: refresh } : {}) }));
}

describe("PKCE", () => {
  it("derives the challenge as base64url(SHA-256(verifier))", async () => {
    // Expected value from: printf %s <verifier> | openssl dgst -sha256 -binary | base64 | tr '+/' '-_' | tr -d =
    expect(await challengeFor("dBjftJeZ4CVP-mJ92K9qFz9WRp2JVa3lEq5n_5UR8sM")).toBe(
      "d1mwHWX9iQdUCSoo91Ea_cXxAkWRVgoEL2mTsr87qUM",
    );
  });

  it("rejects a callback whose state isn't the one sent, without spending the code", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    sessionStorage.setItem("shapeshift.spotify.pending", JSON.stringify({ userId: "u1", verifier: "v", state: "ours", returnTo: "/" }));
    await expect(finishSpotifyLogin("u1", new URLSearchParams({ code: "c", state: "theirs" }))).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    expect(localStorage.getItem(spotifyKey("u1"))).toBeNull();
  });

  it("rejects a callback for a sign-in another account started in this tab", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    sessionStorage.setItem("shapeshift.spotify.pending", JSON.stringify({ userId: "u1", verifier: "v", state: "s", returnTo: "/" }));
    await expect(finishSpotifyLogin("u2", new URLSearchParams({ code: "c", state: "s" }))).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    expect(localStorage.getItem(spotifyKey("u2"))).toBeNull();
  });

  it("stores the tokens and returns to where the sign-in began", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => tokenResponse("a1", "r1")));
    sessionStorage.setItem("shapeshift.spotify.pending", JSON.stringify({ userId: "u1", verifier: "v", state: "s", returnTo: "/training/workout" }));
    expect(await finishSpotifyLogin("u1", new URLSearchParams({ code: "c", state: "s" }))).toBe("/training/workout");
    expect(await accessToken("u1")).toBe("a1");
  });
});

describe("access token", () => {
  const store = (expiresAt: number) =>
    localStorage.setItem(spotifyKey("u1"), JSON.stringify({ access: "old", refresh: "r1", expiresAt }));

  it("refreshes once when two callers ask as it expires, keeping the refresh token", async () => {
    const fetch = vi.fn(async () => tokenResponse("new"));
    vi.stubGlobal("fetch", fetch);
    store(Date.now());
    expect(await Promise.all([accessToken("u1"), accessToken("u1")])).toEqual(["new", "new"]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(spotifyKey("u1"))!).refresh).toBe("r1");
  });

  it("disconnects when Spotify refuses the refresh", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 400 })));
    store(Date.now());
    expect(await accessToken("u1")).toBeNull();
    expect(localStorage.getItem(spotifyKey("u1"))).toBeNull();
  });
});

describe("player state", () => {
  it("reads the song, the artists and whether it plays", () => {
    expect(
      parsePlayer({ is_playing: true, item: { name: "Song", artists: [{ name: "A" }, { name: "B" }] } }),
    ).toEqual({ title: "Song", artist: "A, B", playing: true });
    expect(parsePlayer({ is_playing: false, item: null })).toBeNull();
  });
});
