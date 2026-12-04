import { type FormEvent, useState } from "react";
import type { UnitSystem } from "@shapeshift/core";
import { request } from "../api.js";
import { PasswordInput } from "../components/PasswordInput.js";
import { useData } from "../data.js";
import { THEMES, useTheme } from "../theme.js";
import { useSpotify } from "../lib/useSpotify.js";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth.js";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { isDemo } from "../demo/mode.js";

const MIN_PASSWORD = 12;

/**
 * Preferences, as opposed to facts about your body.
 *
 * Units live on the profile because they change what the app shows everywhere;
 * the theme is saved there too, so it follows you to every device.
 */
export function Settings() {
  const { profile, saveProfile } = useData();
  const { choice, setChoice } = useTheme();
  const music = useSpotify(false);

  const [unitsSaved, setUnitsSaved] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwDone, setPwDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onUnits(units: UnitSystem) {
    if (profile === null || profile.unitSystem === units) return;
    await saveProfile({ ...profile, unitSystem: units });
    setUnitsSaved(true);
  }

  async function onPassword(event: FormEvent) {
    event.preventDefault();
    setPwError(null);
    setPwDone(false);

    if (next.length < MIN_PASSWORD) {
      setPwError(`Use at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (next !== confirm) {
      setPwError("The two new passwords don't match.");
      return;
    }

    setBusy(true);
    try {
      await request("/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      setCurrent("");
      setNext("");
      setConfirm("");
      setPwDone(true);
    } catch (e) {
      setPwError(e instanceof Error ? e.message : "Couldn't change the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ maxWidth: 620 }}>
      <section className="card stack" style={{ gap: 14 }}>
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>
            Units
          </p>
          <p className="chart-note">
            Changes what you type and what you read. Everything is stored in metric either way, so
            switching never alters a measurement you have already logged.
          </p>
        </div>
        <div className="toggle">
          <button
            type="button"
            aria-pressed={profile?.unitSystem === "metric"}
            onClick={() => void onUnits("metric")}
          >
            kg / cm
          </button>
          <button
            type="button"
            aria-pressed={profile?.unitSystem === "imperial"}
            onClick={() => void onUnits("imperial")}
          >
            lb / in
          </button>
        </div>
        {unitsSaved && (
          <p className="notice" role="status">
            Units saved.
          </p>
        )}
      </section>

      <section className="card stack" style={{ gap: 14 }}>
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>
            Appearance
          </p>
          <p className="chart-note">Saved to your account, so every device you sign in on uses it.</p>
        </div>
        <div className="theme-choices">
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              className="theme-choice"
              aria-pressed={choice === theme.id}
              onClick={() => {
                setChoice(theme.id);
                if (profile !== null) void saveProfile({ ...profile, theme: theme.id }).catch(() => undefined);
              }}
            >
              <span className="theme-swatch" style={{ background: theme.ground }} aria-hidden="true">
                <span style={{ background: theme.accent }} />
              </span>
              <span className="theme-choice-name">{theme.name}</span>
              <span className="theme-choice-desc">
                {theme.desc} · {theme.mode}
              </span>
            </button>
          ))}
        </div>
      </section>

      {music.available && (
        <section className="card stack" style={{ gap: 14 }}>
          <div>
            <p className="eyebrow" style={{ margin: 0 }}>
              Music
            </p>
            <p className="chart-note">
              Choose a playlist, search, and play, pause or skip Spotify from gym mode. ShapeShift can read your
              playlists and recent plays to list them, nothing else. Needs Spotify Premium. You sign in on
              Spotify's own page; once connected, every device you sign in on can use it.
            </p>
          </div>
          {music.connected === null ? (
            <p className="chart-note">{music.error ?? "Checking…"}</p>
          ) : music.connected ? (
            <div className="row">
              <span>Spotify is connected.</span>
              <button className="btn" data-variant="quiet" type="button" onClick={music.disconnect}>
                Disconnect
              </button>
            </div>
          ) : (
            <div className="row">
              <button className="btn" type="button" onClick={() => music.connect("/settings")}>
                Connect Spotify
              </button>
            </div>
          )}
        </section>
      )}

      <form className="card stack" style={{ gap: 14 }} onSubmit={onPassword}>
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>
            Password
          </p>
          <p className="chart-note">
            Changing it signs out your other devices, but keeps you signed in here.
          </p>
        </div>

        <PasswordInput
          id="current-password"
          label="Current password"
          value={current}
          onChange={setCurrent}
          autoComplete="current-password"
        />
        <PasswordInput
          id="new-password"
          label="New password"
          value={next}
          onChange={setNext}
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          hint={`At least ${MIN_PASSWORD} characters.`}
        />
        <PasswordInput
          id="confirm-password"
          label="Confirm new password"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
          {...(confirm !== "" && confirm !== next ? { hint: "These don't match yet." } : {})}
        />

        {pwError !== null && (
          <p className="notice" data-tone="error" role="alert">
            {pwError}
          </p>
        )}
        {pwDone && (
          <p className="notice" role="status">
            Password changed.
          </p>
        )}

        <div className="row">
          <button className="btn" type="submit" disabled={busy}>
            {busy ? "Changing password…" : "Change password"}
          </button>
        </div>
      </form>

      {!isDemo() && <DeleteAccount />}
    </div>
  );
}

/** Erases the account on the server, then everything of it on this device. */
function DeleteAccount() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onDelete() {
    setBusy(true);
    setError(null);
    try {
      await request("/account", { method: "DELETE", body: JSON.stringify({ password }) });
      navigate("/");
      await signOut(); // also removes this account's data from the device
    } catch (e) {
      setConfirming(false);
      setError(e instanceof Error ? e.message : "The account couldn't be deleted.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="card stack"
      style={{ gap: 14 }}
      onSubmit={(event) => {
        event.preventDefault();
        setConfirming(true);
      }}
    >
      <div>
        <p className="eyebrow" style={{ margin: 0 }}>
          Delete account
        </p>
        <p className="chart-note">
          Erases your account and everything in it, on every device: entries, workouts, meals, photos and settings.
          This can't be undone.
        </p>
      </div>

      <PasswordInput
        id="delete-password"
        label="Password"
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
      />

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      <div className="row">
        <button className="btn" data-tone="danger" type="submit" disabled={password === ""}>
          Delete account
        </button>
      </div>

      {confirming && (
        <ConfirmDialog
          eyebrow="Delete account"
          title="Delete your account for good?"
          confirmLabel="Delete everything"
          pendingLabel="Deleting…"
          pending={busy}
          tone="danger"
          onConfirm={() => void onDelete()}
          onCancel={() => setConfirming(false)}
        >
          <p>Everything you've logged is erased from ShapeShift and from this device. There is no way to get it back.</p>
        </ConfirmDialog>
      )}
    </form>
  );
}
