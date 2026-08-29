import { type FormEvent, useState } from "react";
import type { ActivityLevel, Goal } from "@shapeshift/core";
import { Select } from "../components/Select.js";
import { useData } from "../data.js";
import { ActionMessage, useAction } from "../lib/useAction.js";
import { canDeletePhase, entriesInPhase, sortPhases } from "../lib/phases.js";
import { formatDate, todayIso } from "../lib/format.js";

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
  const start = useAction();
  const remove = useAction();

  const ordered = sortPhases(phases);

  async function onStart(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (name.trim() === "") {
      setError("Give the phase a name so you can recognise it on the charts later.");
      return;
    }

    const ok = await start.run(
      () =>
        startPhase({
          id: crypto.randomUUID(),
          name: name.trim(),
          goal,
          activityLevel,
          startedAt: todayIso(),
        }),
      `Started “${name.trim()}”. Anything you log from today belongs to it.`,
    );
    if (ok) {
      setName("");
      setStarting(false);
    }
  }

  async function onDelete(id: string) {
    setError(null);
    const phase = phases.find((p) => p.id === id);
    await remove.run(
      () => deletePhase(id),
      `Deleted “${phase?.name ?? "phase"}”.`,
    );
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
                  <div style={{ minWidth: 160 }}>
                    <Select
                      ariaLabel={`Goal for ${phase.name}`}
                      value={phase.goal}
                      onChange={(goal) => void savePhase({ ...phase, goal })}
                      options={GOALS.map(([value, label]) => ({ value, label }))}
                    />
                  </div>

                  <div style={{ minWidth: 170 }}>
                    <Select
                      ariaLabel={`Activity level for ${phase.name}`}
                      value={phase.activityLevel}
                      onChange={(activityLevel) => void savePhase({ ...phase, activityLevel })}
                      options={ACTIVITY.map(([value, label]) => ({ value, label }))}
                    />
                  </div>

                  {canDeletePhase(phases, entries, phase.id) && (
                    <button
                      className="btn"
                      data-variant="quiet"
                      type="button"
                      onClick={() => void onDelete(phase.id)}
                      disabled={remove.pending}
                    >
                      {remove.pending ? "Deleting…" : "Delete"}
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
        <ActionMessage action={remove} />
        <ActionMessage action={start} />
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
              <Select
                id="phase-goal"
                value={goal}
                onChange={setGoal}
                options={GOALS.map(([value, label]) => ({ value, label }))}
              />
            </div>

            <div className="field">
              <label htmlFor="phase-activity">Activity level</label>
              <Select
                id="phase-activity"
                value={activityLevel}
                onChange={setActivityLevel}
                options={ACTIVITY.map(([value, label]) => ({ value, label }))}
              />
            </div>
          </div>

          <div className="row">
            <button className="btn" type="submit" disabled={start.pending}>
              {start.pending ? "Starting phase…" : "Start phase"}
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
