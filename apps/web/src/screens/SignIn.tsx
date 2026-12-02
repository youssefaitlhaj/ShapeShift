import { type FormEvent, useState } from "react";
import type { Sex } from "@shapeshift/core";
import { useAuth } from "../auth.js";
import { DateField } from "../components/DateField.js";
import { PasswordInput } from "../components/PasswordInput.js";
import { Select } from "../components/Select.js";
import { todayIso } from "../lib/format.js";
import { checkBirthDate } from "../lib/birthDate.js";
import { enterDemo } from "../demo/mode.js";

const MIN_PASSWORD = 12;

/**
 * Sign in and create account, in one form.
 *
 * One screen with a mode switch rather than two routes: the shared fields are
 * identical, so someone who mistypes their email on the sign-in screen can
 * create the account without losing what they typed.
 *
 * Registration collects sex and birth date because the body-fat and metabolic
 * equations cannot run without them — gathering them here means setup afterwards
 * is a single question rather than a form.
 */
export function SignIn() {
  const { signIn, register } = useAuth();
  // "Create an account" in the demo lands here with ?register.
  const [mode, setMode] = useState<"signin" | "register">(() =>
    new URLSearchParams(window.location.search).has("register") ? "register" : "signin",
  );

  const [email, setEmail] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [username, setUsername] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [sex, setSex] = useState<Sex>("male");
  const [birthDate, setBirthDate] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const registering = mode === "register";

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (registering) {
      if (password.length < MIN_PASSWORD) {
        setError(`Use at least ${MIN_PASSWORD} characters.`);
        return;
      }
      if (password !== confirm) {
        // Caught here rather than server-side: the server never sees the second
        // field, and this is a typo to correct, not a request to reject.
        setError("The two passwords don't match.");
        return;
      }
      const birthDateError = checkBirthDate(birthDate);
      if (birthDateError !== null) {
        setError(birthDateError);
        return;
      }
    }

    setBusy(true);
    try {
      if (registering) {
        await register({ email, password, username, firstName, lastName, sex, birthDate });
      } else {
        await signIn(identifier, password);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={onSubmit} style={{ maxWidth: 460, margin: "0 auto" }}>
      <div className="card stack" style={{ gap: 16 }}>
        <div>
          <p className="eyebrow">{registering ? "Create account" : "Sign in"}</p>
          <p className="chart-note">
            {registering
              ? "Your measurements are stored against this account and are visible only to you."
              : "Welcome back."}
          </p>
        </div>

        {registering && (
          <>
            <div className="field-row">
              <div className="field">
                <label htmlFor="firstName">First name</label>
                <input
                  id="firstName"
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="field">
                <label htmlFor="lastName">Last name</label>
                <input
                  id="lastName"
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="username">Username</label>
              <input
                id="username"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                minLength={3}
              />
              <span className="hint">Letters, numbers, dots, dashes or underscores.</span>
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="sex">Sex</label>
                <Select
                  id="sex"
                  value={sex}
                  onChange={setSex}
                  options={[
                    { value: "male", label: "Male" },
                    { value: "female", label: "Female" },
                  ]}
                />
                <span className="hint">Used by the body-fat equation.</span>
              </div>
              <div className="field">
                <label htmlFor="birthDate">Date of birth</label>
                <DateField
                  id="birthDate"
                  value={birthDate}
                  onChange={setBirthDate}
                  max={todayIso()}
                  ariaLabel="Date of birth"
                />
              </div>
            </div>
          </>
        )}

        {registering ? (
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
        ) : (
          <div className="field">
            <label htmlFor="identifier">Email or username</label>
            {/*
              type="text", not "email": a username is not an email address, and
              the browser would refuse to submit one as invalid.
            */}
            <input
              id="identifier"
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
              autoFocus
            />
            <span className="hint">Whichever you registered with.</span>
          </div>
        )}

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
          {busy
            ? registering
              ? "Creating account…"
              : "Signing in…"
            : registering
              ? "Create account"
              : "Sign in"}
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

      <div className="demo-entry">
        <p className="hint">Just looking? Explore the app on sample data — no account needed.</p>
        <button
          className="btn"
          data-variant="quiet"
          type="button"
          onClick={() => {
            enterDemo();
            window.location.assign("/");
          }}
        >
          Try the demo
        </button>
      </div>
    </form>
  );
}
