import { type FormEvent, useState } from "react";
import type { ActivityLevel, Goal, Sex, UnitSystem } from "@shapeshift/core";
import { useData } from "../data.js";
import { lengthIn, lengthLabel, lengthOut, round, todayIso } from "../lib/format.js";
import type { Phase, Profile } from "../storage/types.js";

const ACTIVITY: Array<[ActivityLevel, string]> = [
  ["sedentary", "Sedentary — desk job, little exercise"],
  ["light", "Lightly active — 1–3 days a week"],
  ["moderate", "Moderately active — 3–5 days a week"],
  ["very", "Very active — 6–7 days a week"],
  ["extra", "Extra active — physical job or twice daily"],
];

const GOALS: Array<[Goal, string]> = [
  ["cut", "Lose fat"],
  ["maintain", "Maintain"],
  ["bulk", "Build muscle"],
  ["sedentary", "Not training right now"],
];

/**
 * Collects the body facts the equations need. Sex and birth date are here
 * because the Navy and Mifflin-St Jeor equations take them as inputs -- the form
 * says so rather than asking and leaving the user to wonder why.
 *
 * Goal and activity level are NOT here. They belong to a phase, so on first run
 * this form also opens your first phase; afterwards they are edited on the
 * Phases screen and this form is body facts only.
 */
export function Onboarding({ existing }: { existing?: Profile }) {
  const { saveProfile, startPhase, activePhase } = useData();
  const firstRun = existing === undefined;
  const [units, setUnits] = useState<UnitSystem>(existing?.unitSystem ?? "metric");
  const [sex, setSex] = useState<Sex>(existing?.sex ?? "male");
  const [birthDate, setBirthDate] = useState(existing?.birthDate ?? "");
  const [height, setHeight] = useState(
    existing === undefined ? "" : String(round(lengthOut(existing.heightCm, units))),
  );
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(
    activePhase?.activityLevel ?? "moderate",
  );
  const [goal, setGoal] = useState<Goal>(activePhase?.goal ?? "maintain");
  const [error, setError] = useState<string | null>(null);

  function switchUnits(next: UnitSystem) {
    // Convert whatever is already typed so the number keeps meaning the same
    // body, rather than silently becoming a different height.
    if (next !== units && height !== "") {
      const parsed = Number(height);
      if (Number.isFinite(parsed)) {
        setHeight(String(round(lengthOut(lengthIn(parsed, units), next))));
      }
    }
    setUnits(next);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    const heightValue = Number(height);
    if (!Number.isFinite(heightValue) || heightValue <= 0) {
      setError("Enter your height.");
      return;
    }
    if (birthDate === "") {
      setError("Enter your date of birth — the BMR equation needs your age.");
      return;
    }
    if (new Date(birthDate).getTime() > Date.now()) {
      setError("That date of birth is in the future.");
      return;
    }

    await saveProfile({
      sex,
      birthDate,
      heightCm: lengthIn(heightValue, units),
      unitSystem: units,
    });

    // First run opens the phase everything gets logged into. Later edits leave
    // phases alone -- they are managed on their own screen by then.
    if (firstRun) {
      const phase: Phase = {
        id: crypto.randomUUID(),
        name: "Tracking",
        goal,
        activityLevel,
        startedAt: todayIso(),
      };
      await startPhase(phase);
    }
  }

  return (
    <form className="stack" onSubmit={onSubmit} style={{ maxWidth: 560 }}>
      <div className="card stack" style={{ gap: 16 }}>
        <div className="field">
          <span className="legend">Units</span>
          <div className="toggle">
            <button
              type="button"
              aria-pressed={units === "metric"}
              onClick={() => switchUnits("metric")}
            >
              kg / cm
            </button>
            <button
              type="button"
              aria-pressed={units === "imperial"}
              onClick={() => switchUnits("imperial")}
            >
              lb / in
            </button>
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="sex">Sex</label>
            <select id="sex" value={sex} onChange={(e) => setSex(e.target.value as Sex)}>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
            <span className="hint">Used by the body-fat and BMR equations.</span>
          </div>

          <div className="field">
            <label htmlFor="birthDate">Date of birth</label>
            <input
              id="birthDate"
              type="date"
              value={birthDate}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setBirthDate(e.target.value)}
              required
            />
            <span className="hint">Age is recalculated per entry.</span>
          </div>
        </div>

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
            required
          />
        </div>

        {firstRun && (
          <div className="field">
          <label htmlFor="activity">Activity level</label>
          <select
            id="activity"
            value={activityLevel}
            onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
          >
            {ACTIVITY.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
          </div>
        )}

        {firstRun && (
          <div className="field">
            <label htmlFor="goal">Goal</label>
            <select id="goal" value={goal} onChange={(e) => setGoal(e.target.value as Goal)}>
              {GOALS.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
            <span className="hint">
              Starts your first phase. You can change it or begin a new phase later.
            </span>
          </div>
        )}
      </div>

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      <div className="row">
        <button className="btn" type="submit">
          {firstRun ? "Start tracking" : "Save profile"}
        </button>
      </div>
    </form>
  );
}
