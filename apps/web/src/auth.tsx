import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { ApiError, request } from "./api.js";

export interface AccountUser {
  id: string;
  email: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
}

export interface RegistrationDetails {
  email: string;
  password: string;
  username: string;
  firstName: string;
  lastName: string;
  sex: "male" | "female";
  birthDate: string;
}

interface AuthContextValue {
  loading: boolean;
  user: AccountUser | null;
  /** `identifier` is an email address or a username — either works. */
  signIn(identifier: string, password: string): Promise<void>;
  register(details: RegistrationDetails): Promise<void>;
  signOut(): Promise<void>;
  /** Re-reads the account after it has been edited elsewhere. */
  refresh(): Promise<void>;
}

/**
 * A non-secret note that this browser had a session last time it was here.
 *
 * The session itself is an httpOnly cookie, which JavaScript deliberately
 * cannot read -- a token JS can read is a token XSS can steal. The cost of that
 * choice is that the only way to learn "am I signed in?" is to ask the server,
 * and on boot the whole UI used to wait on that round trip before painting
 * anything. For a signed-out visitor that is a wait to be told nothing.
 *
 * This flag is a *hint*, never an authority. It grants no access: forging it
 * only causes an /auth/me call that returns 401 and lands you on sign-in, which
 * is where you already were. The cookie remains the only thing the server
 * trusts. All it buys is knowing which screen to paint first.
 */
const SESSION_HINT = "shapeshift.session";

function rememberedSession(): boolean {
  try {
    return window.localStorage.getItem(SESSION_HINT) === "1";
  } catch {
    // Safari in private mode throws on localStorage. Fall back to the old
    // behaviour rather than breaking sign-in over a performance nicety.
    return true;
  }
}

/**
 * The last account that signed in on this device.
 *
 * Cached so the app can open with no connection. This grants nothing: every API
 * call still needs the httpOnly cookie and returns 401 without it. All it
 * unlocks is the copy of *this account's* data already sitting in this
 * browser's storage, which whoever holds the unlocked device can read anyway.
 * The moment a connection returns, the server has the final say -- if the
 * session is dead, the app signs out.
 */
const CACHED_USER = "shapeshift.user";

function cacheUser(user: AccountUser | null): void {
  try {
    if (user === null) window.localStorage.removeItem(CACHED_USER);
    else window.localStorage.setItem(CACHED_USER, JSON.stringify(user));
  } catch {
    /* Optional by design. */
  }
}

function cachedUser(): AccountUser | null {
  try {
    const raw = window.localStorage.getItem(CACHED_USER);
    return raw === null ? null : (JSON.parse(raw) as AccountUser);
  } catch {
    return null;
  }
}

function rememberSession(active: boolean): void {
  try {
    if (active) window.localStorage.setItem(SESSION_HINT, "1");
    else window.localStorage.removeItem(SESSION_HINT);
  } catch {
    /* Nothing to do: the hint is optional by design. */
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  /*
   * Only block the first paint when we have reason to think a session exists.
   *
   * With no hint we render sign-in immediately and let the check run behind it,
   * so a signed-out visitor never waits on the network to be shown a form that
   * needs no network. The check still runs: if it comes back with a real user
   * -- the hint was cleared but the cookie survived -- state updates and the app
   * replaces the form.
   */
  const [loading, setLoading] = useState(rememberedSession);
  const [user, setUser] = useState<AccountUser | null>(null);

  // The session lives in an httpOnly cookie, so asking the server is the only
  // way to find out who we are. What changed is that we no longer make everyone
  // stare at a spinner while we do it.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const me = await request<AccountUser>("/auth/me");
        if (cancelled) return;
        setUser(me);
        rememberSession(true);
        cacheUser(me);
      } catch (error) {
        if (cancelled) return;
        /*
         * Offline is not signed out. If the request never reached the server we
         * have learned nothing about the session, so falling back to the cached
         * account is what lets the app open on a train. A real 401 is a
         * different thing entirely and does sign you out.
         *
         * The test is `status === 0` -- the code `request` uses for "never
         * completed" -- and deliberately not navigator.onLine, which reports a
         * network interface rather than a reachable API. A captive portal, a
         * sleeping host or a dead API all read as online and would otherwise
         * sign someone out of an app that works perfectly well offline.
         */
        const unreachable = error instanceof ApiError ? error.status === 0 : true;
        const cached = cachedUser();
        if (unreachable && rememberedSession() && cached !== null) {
          setUser(cached);
        } else {
          setUser(null);
          rememberSession(false);
          cacheUser(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (identifier: string, password: string) => {
    const me = await request<AccountUser>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
    setUser(me);
    rememberSession(true);
    cacheUser(me);
  }, []);

  const register = useCallback(async (details: RegistrationDetails) => {
    const me = await request<AccountUser>("/auth/register", {
      method: "POST",
      body: JSON.stringify(details),
    });
    setUser(me);
    rememberSession(true);
    cacheUser(me);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const me = await request<AccountUser>("/auth/me");
      setUser(me);
      rememberSession(true);
      cacheUser(me);
    } catch {
      setUser(null);
      rememberSession(false);
      cacheUser(null);
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await request("/auth/logout", { method: "POST" });
    } catch (error) {
      // A failed logout call must still clear the client. Staying "signed in"
      // in the UI after someone asked to leave is the worse failure.
      if (!(error instanceof ApiError)) throw error;
    }
    setUser(null);
    rememberSession(false);
    cacheUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ loading, user, signIn, register, signOut, refresh }),
    [loading, user, signIn, register, signOut, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (ctx === null) throw new Error("useAuth must be used inside an AuthProvider");
  return ctx;
}
