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

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<AccountUser | null>(null);

  // On boot, ask the server who we are. The session lives in an httpOnly
  // cookie, so this is the only way to find out -- by design, since a token
  // JavaScript can read is a token XSS can steal.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const me = await request<AccountUser>("/auth/me");
        if (!cancelled) setUser(me);
      } catch {
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (identifier: string, password: string) => {
    setUser(
      await request<AccountUser>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier, password }),
      }),
    );
  }, []);

  const register = useCallback(async (details: RegistrationDetails) => {
    setUser(
      await request<AccountUser>("/auth/register", {
        method: "POST",
        body: JSON.stringify(details),
      }),
    );
  }, []);

  const refresh = useCallback(async () => {
    try {
      setUser(await request<AccountUser>("/auth/me"));
    } catch {
      setUser(null);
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
