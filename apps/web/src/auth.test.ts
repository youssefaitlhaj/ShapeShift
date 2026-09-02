// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { type AccountUser, initialAuthState } from "./auth.js";

/*
 * An in-memory stand-in for localStorage.
 *
 * jsdom 25 under vitest exposes sessionStorage but not localStorage, and the
 * behaviour under test is entirely about what is read out of storage on boot --
 * so the test supplies the storage rather than depending on the DOM
 * implementation to provide one.
 */
function useFakeStorage(): Storage {
  const map = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, v),
  };
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
  return storage;
}

const user: AccountUser = {
  id: "u1",
  email: "a@b.c",
  username: "ali",
  firstName: "Ali",
  lastName: "Zed",
};

describe("initialAuthState", () => {
  let storage: Storage;

  beforeEach(() => {
    storage = useFakeStorage();
  });

  it("shows sign-in immediately when this browser has no session", () => {
    expect(initialAuthState()).toEqual({ loading: false, user: null });
  });

  it("opens straight into the app on the cached account, without waiting on /auth/me", () => {
    storage.setItem("shapeshift.session", "1");
    storage.setItem("shapeshift.user", JSON.stringify(user));

    // The whole point: `loading` false means the first frame is the real UI,
    // drawn from what this device already knows, while the session check runs
    // behind it. A cold API becomes a background refresh, not a blank screen.
    expect(initialAuthState()).toEqual({ loading: false, user });
  });

  it("still waits when a session is hinted but no account was cached", () => {
    storage.setItem("shapeshift.session", "1");

    // Nothing to paint from: guessing between the app and sign-in would show
    // one and then replace it, which is worse than a brief wait.
    expect(initialAuthState()).toEqual({ loading: true, user: null });
  });

  it("ignores a corrupt cache rather than throwing on boot", () => {
    storage.setItem("shapeshift.session", "1");
    storage.setItem("shapeshift.user", "{not json");

    expect(initialAuthState()).toEqual({ loading: true, user: null });
  });
});
