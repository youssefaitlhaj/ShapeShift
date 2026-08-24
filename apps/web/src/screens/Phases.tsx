import { type FormEvent, useState } from "react";
import type { ActivityLevel, Goal } from "@shapeshift/core";
import { useData } from "../data.js";
import { canDeletePhase, entriesInPhase, sortPhases } from "../lib/phases.js";
import { formatDate, label, todayIso } from "../lib/format.js";
import type { Phase } from "../storage/types.js";

const ACTIVITY: Array<[ActivityLevel, string]> = [
  ["sedentary", "Sedentary"],
  ["light", "Lightly active"],
  ["moderate", "Moderately active"],
  ["very", "Very active"],
  ["extra", "Extra active"],
];

const GOALS: Array<[Goal, string]> = [
  ["cut", "Lose fat"],
  ["maintain", "Maintain"],
  ["bulk", "Build muscle"],
  ["sedentary", "Not training right now"],
];

/**
 * Managing training phases.
 *
 * There is no phase switcher here, because the charts show every phase on one
 * timeline -- there is nothing to switch between. What this screen does is let
 * you name where you are, change the goal you are working to, and draw a line
 * when a block ends.
 */
export function Phases() {
  const { phases, activePhase, entries, savePhase, startPhase, deletePhase } = useData();
  const [starting, setStarting] = useState(false);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState<Goal>("cut");
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>("moderate");
  const [error, setError] = useState<string | null>(null);

  const ordered = sortPhases(phases);

  async function onStart(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (name.trim() === "") {
      setError("Give the phase a name so you can recognise it on the charts later.");
      return;
    }
    await startPhase({
      id: crypto.randomUUID(),
      name: name.trim(),
      goal,
      activityLevel,
      startedAt: todayIso(),
    });
    setName("");
    setStarting(false);
  }

  async function onDelete(id: string) {
    setError(null);
    try {
      await deletePhase(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="stack">
      <section className="card stack" style={{ gap: 14 }}>
        <div className="chart-head">
          <div>
            <h2 className="chart-title">Your phases</h2>
            <p className="chart-note">
              Each phase carries its own goal and activity level. Entries belong to whichever phase
              was running on the day you logged them, so moving a start date moves its entries with
              it.
            </p>
          </div>
          {!starting && (
            <button className="btn" type="button" onClick={() => setStarting(true)}>
              Start new phase
            </button>
          )}
        </div>

        <div className="phase-list">
          {ordered.map((phase) => {
            const count = entriesInPhase(phases, entries, phase.id).length;
            const isActive = activePhase?.id === phase.id;
            return (
              <div className="phase-row" key={phase.id} data-active={isActive}>
                <div>
                  <div className="phase-name">
                    {phase.name} {isActive && <span className="pill">Current</span>}
                  </div>
                  <div className="phase-dates">
                    {formatDate(phase.startedAt)} →{" "}
                    {phase.endedAt === undefined ? "now" : formatDate(phase.endedAt)} · {count}{" "}
                    {count === 1 ? "entry" : "entries"}
                  </div>
                </div>

                <div className="row" style={{ gap: 8 }}>
                  <select
                    aria-label={`Goal for ${phase.name}`}
                    value={phase.goal}
                    onChange={(e) => void savePhase({ ...phase, goal: e.target.value as Goal })}
                    style={{ width: "auto" }}
                  >
                    {GOALS.map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={`Activity level for ${phase.name}`}
                    value={phase.activityLevel}
                    onChange={(e) =>
                      void savePhase({ ...phase, activityLevel: e.target.value as ActivityLevel })
                    }
                    style={{ width: "auto" }}
                  >
                    {ACTIVITY.map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>

                  {canDeletePhase(phases, entries, phase.id) && (
                    <button
                      className="btn"
                      data-variant="quiet"
                      type="button"
                      onClick={() => void onDelete(phase.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {error !== null && (
          <p className="notice" data-tone="error" role="alert">
            {error}
          </p>
        )}
      </section>

      {starting && (
        <form className="card stack" style={{ gap: 16 }} onSubmit={onStart}>
          <div>
            <p className="eyebrow">New phase</p>
            <p className="chart-note">
              Starts today and closes “{activePhase?.name ?? "your current phase"}”. Nothing already
              logged changes.
            </p>
          </div>

          <div className="field">
            <label htmlFor="phase-name">Name</label>
            <input
              id="phase-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Spring cut"
              autoFocus
            />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="phase-goal">Goal</label>
              <select
                id="phase-goal"
                value={goal}
                onChange={(e) => setGoal(e.target.value as Goal)}
              >
                {GOALS.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="phase-activity">Activity level</label>
              <select
                id="phase-activity"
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
          </div>

          <div className="row">
            <button className="btn" type="submit">
              Start phase
            </button>
            <button
              className="btn"
              data-variant="quiet"
              type="button"
              onClick={() => {
                setStarting(false);
                setError(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <p className="notice">
        A phase can only be deleted while it is empty. Removing one that owns entries would
        silently re-home them into a neighbouring phase and change what those readings mean.
      </p>
    </div>
  );
}
