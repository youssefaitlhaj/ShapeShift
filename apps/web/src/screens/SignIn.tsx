import { type FormEvent, useState } from "react";
import { useAuth } from "../auth.js";
import { PasswordInput } from "../components/PasswordInput.js";

const MIN_PASSWORD = 12;

/**
 * Sign in and create account, in one form.
 *
 * One screen with a mode switch rather than two routes: the fields are
 * identical, and it means someone who mistypes their email on the sign-in
 * screen can create the account without losing what they typed.
 */
export function SignIn() {
  const { signIn, register } = useAuth();
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const registering = mode === "register";

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (registering && password.length < MIN_PASSWORD) {
      setError(`Use at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (registering && password !== confirm) {
      // Caught here rather than server-side: the server never sees the second
      // field, and this is a typo to correct, not a request to reject.
      setError("The two passwords don't match.");
      return;
    }

    setBusy(true);
    try {
      if (registering) await register(email, password);
      else await signIn(email, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={onSubmit} style={{ maxWidth: 420, margin: "0 auto" }}>
      <div className="card stack" style={{ gap: 16 }}>
        <div>
          <p className="eyebrow">{registering ? "Create account" : "Sign in"}</p>
          <p className="chart-note">
            {registering
              ? "Your measurements are stored against this account and are visible only to you."
              : "Welcome back."}
          </p>
        </div>

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoFocus
          />
        </div>

        <PasswordInput
          id="password"
          label="Password"
          value={password}
          onChange={setPassword}
          // Tells password managers whether to offer a saved password or to
          // generate a new one.
          autoComplete={registering ? "new-password" : "current-password"}
          minLength={registering ? MIN_PASSWORD : undefined}
          hint={
            registering
              ? `At least ${MIN_PASSWORD} characters. Length beats punctuation — a few plain words you will actually remember is a strong password.`
              : undefined
          }
        />

        {registering && (
          <PasswordInput
            id="confirm"
            label="Confirm password"
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
            {...(confirm !== "" && confirm !== password
              ? { hint: "These don't match yet." }
              : {})}
          />
        )}
      </div>

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      <div className="row spread">
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "Working…" : registering ? "Create account" : "Sign in"}
        </button>
        <button
          className="btn"
          data-variant="quiet"
          type="button"
          onClick={() => {
            setMode(registering ? "signin" : "register");
            setConfirm("");
            setError(null);
          }}
        >
          {registering ? "I already have an account" : "Create an account"}
        </button>
      </div>
    </form>
  );
}
