import { type FormEvent, useState } from "react";
import type { ActivityLevel, FemaleStage, Goal, Sex } from "@shapeshift/core";
import { request } from "../api.js";
import { useAuth } from "../auth.js";
import { AvatarPicker } from "../components/AvatarPicker.js";
import { DateField } from "../components/DateField.js";
import { Select } from "../components/Select.js";
import { useData } from "../data.js";
import { lengthIn, lengthLabel, lengthOut, massIn, massLabel, massOut, round, todayIso } from "../lib/format.js";
import type { Entry } from "../storage/types.js";
import { checkBirthDate } from "../lib/birthDate.js";

const ACTIVITY: Array<[ActivityLevel, string]> = [
  ["sedentary", "Sedentary — desk job, little exercise"],
  ["light", "Lightly active — 1–3 days a week"],
  ["moderate", "Moderately active — 3–5 days a week"],
  ["very", "Very active — 6–7 days a week"],
  ["extra", "Extra active — physical job or twice daily"],
];

/** Asked of women only: it changes the iron reference and, for two of them, pauses calorie targets. */
const FEMALE_STAGES: Array<[FemaleStage | "", string]> = [
  ["", "Prefer not to say"],
  ["menstruating", "I have periods"],
  ["menopause", "Around menopause"],
  ["not-menstruating", "No periods (after menopause, or for another reason)"],
  ["pregnant", "Pregnant"],
  ["breastfeeding", "Breastfeeding"],
];

const GOALS: Array<[Goal, string]> = [
  ["cut", "Lose fat"],
  ["maintain", "Maintain"],
  ["bulk", "Build muscle"],
  ["sedentary", "Not training right now"],
];

/**
 * Everything about you, on one screen.
 *
 * It writes to three places, which is worth knowing when reading this file:
 * name and username belong to the account, the body facts to the profile, and
 * goal and activity level to the phase you are currently in. Weight is not a
 * profile field at all -- see the note on saving.
 */
export function ProfileScreen() {
  const { user, refresh } = useAuth();
  const { profile, activePhase, latest, saveProfile, savePhase, saveEntry } = useData();

  const units = profile?.unitSystem ?? "metric";

  const [firstName, setFirstName] = useState(user?.firstName ?? "");
  const [lastName, setLastName] = useState(user?.lastName ?? "");
  const [username, setUsername] = useState(user?.username ?? "");
  const [sex, setSex] = useState<Sex>(profile?.sex ?? "male");
  const [birthDate, setBirthDate] = useState(profile?.birthDate ?? "");
  const [femaleStage, setFemaleStage] = useState<FemaleStage | "">(profile?.femaleStage ?? "");
  const [avatar, setAvatar] = useState<string | undefined>(profile?.avatar);
  const [height, setHeight] = useState(
    profile?.heightCm === undefined ? "" : String(round(lengthOut(profile.heightCm, units))),
  );
  const [weight, setWeight] = useState(
    latest === null ? "" : String(round(massOut(latest.weightKg, units))),
  );
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(
    activePhase?.activityLevel ?? "moderate",
  );
  const [goal, setGoal] = useState<Goal>(activePhase?.goal ?? "maintain");

  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);

  /**
   * Saves the picture on its own, the moment it is chosen.
   *
   * Choosing a file reads as an action that has happened, so leaving it staged
   * until the Save button meant an upload silently vanished on refresh. It
   * merges onto the *stored* profile rather than the form's current values, so
   * saving a picture never commits half-finished edits to the fields around it.
   */
  async function changeAvatar(next: string | undefined) {
    setAvatar(next);
    setError(null);
    if (profile === null) return;

    const merged = { ...profile };
    if (next === undefined) delete merged.avatar;
    else merged.avatar = next;

    setSavingAvatar(true);
    try {
      await saveProfile(merged);
    } catch (e) {
      // Put the preview back to what is actually stored, so the picture on
      // screen never claims to be saved when it is not.
      setAvatar(profile.avatar);
      setError(e instanceof Error ? e.message : "Couldn't save the picture.");
    } finally {
      setSavingAvatar(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);

    const heightValue = Number(height);
    if (!Number.isFinite(heightValue) || heightValue <= 0) {
      setError("Enter your height.");
      return;
    }
    const birthDateError = checkBirthDate(birthDate);
    if (birthDateError !== null) {
      setError(birthDateError);
      return;
    }

    setBusy(true);
    try {
      await request("/account", {
        method: "PUT",
        body: JSON.stringify({ username, firstName, lastName }),
      });

      await saveProfile({
        sex,
        birthDate,
        heightCm: lengthIn(heightValue, units),
        unitSystem: units,
        ...(avatar === undefined ? {} : { avatar }),
        // Dropped when the profile is a man's, so a stale stage can't linger.
        ...(sex === "female" && femaleStage !== "" ? { femaleStage } : {}),
        ...(profile?.theme === undefined ? {} : { theme: profile.theme }),
      });

      if (activePhase !== null) {
        await savePhase({ ...activePhase, goal, activityLevel });
      }

      /*
       * Weight is time-series data, so there is nowhere on the profile to put
       * it. Saving it here writes today's entry instead -- updating today's if
       * one exists rather than logging a second reading for the same day. That
       * keeps entries the single record of what you weighed and when.
       */
      const weightValue = Number(weight);
      if (weight.trim() !== "" && Number.isFinite(weightValue) && weightValue > 0) {
        const today = todayIso();
        const existingToday = latest?.recordedAt === today ? latest : null;
        const entry: Entry = {
          ...(existingToday ?? { id: crypto.randomUUID(), recordedAt: today, weightKg: 0 }),
          weightKg: massIn(weightValue, units),
        };
        await saveEntry(entry);
      }

      await refresh();
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={onSubmit} style={{ maxWidth: 620 }}>
      <div className="card stack" style={{ gap: 16 }}>
        <AvatarPicker
          src={avatar}
          saving={savingAvatar}
          onPick={(dataUrl) => void changeAvatar(dataUrl)}
          onClear={() => void changeAvatar(undefined)}
        />

        <div className="field-row">
          <div className="field">
            <label htmlFor="firstName">First name</label>
            <input id="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="lastName">Last name</label>
            <input id="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label htmlFor="username">Username</label>
          <input id="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        </div>
      </div>

      <div className="card stack" style={{ gap: 16 }}>
        <p className="eyebrow" style={{ margin: 0 }}>
          Body
        </p>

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

        {sex === "female" && (
          <div className="field">
            <label htmlFor="femaleStage">Menstrual status</label>
            <Select
              id="femaleStage"
              value={femaleStage}
              onChange={setFemaleStage}
              options={FEMALE_STAGES.map(([value, label]) => ({ value, label }))}
            />
            <span className="hint">
              Sets your iron target. While pregnant or breastfeeding, calorie targets pause — the equations weren't made for
              it. Only you see this.
            </span>
          </div>
        )}

        <div className="field-row">
          <div className="field">
            <label htmlFor="height">Height ({lengthLabel(units)})</label>
            <input
              id="height"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="weight">Weight ({massLabel(units)})</label>
            <input
              id="weight"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
            <span className="hint">Saves as today's entry.</span>
          </div>
        </div>
      </div>

      <div className="card stack" style={{ gap: 16 }}>
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>
            Current phase
          </p>
          <p className="chart-note">
            These belong to “{activePhase?.name ?? "your phase"}”, not to you — start a new phase on
            the Phases screen when your training changes.
          </p>
        </div>

        <div className="field">
          <label htmlFor="activity">Activity level</label>
          <Select
            id="activity"
            value={activityLevel}
            onChange={setActivityLevel}
            options={ACTIVITY.map(([value, label]) => ({ value, label }))}
          />
        </div>

        <div className="field">
          <label htmlFor="goal">Goal</label>
          <Select
            id="goal"
            value={goal}
            onChange={setGoal}
            options={GOALS.map(([value, label]) => ({ value, label }))}
          />
        </div>
      </div>

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className="notice" role="status">
          Profile saved.
        </p>
      )}

      <div className="row">
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "Saving profile…" : "Save profile"}
        </button>
      </div>
    </form>
  );
}
