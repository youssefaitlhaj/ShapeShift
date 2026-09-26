import { useCallback, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { NumberField } from "../components/NumberField.js";
import { WorkoutEditor } from "../components/WorkoutEditor.js";
import { RestTimer } from "../components/RestTimer.js";
import { unlockAlarm } from "../lib/alarm.js";
import { RemovePlanDialog } from "../components/RemovePlanDialog.js";
import { NotesButton, planNoteItems } from "../components/NotesButton.js";
import { useData } from "../data.js";
import { fmtLoad, massLabel, todayIso } from "../lib/format.js";
import {
  finishWorkout,
  formatClock,
  workoutFromPlan,
  workoutSets,
  workoutVolume,
} from "../lib/training.js";
import { useStartWorkout } from "../lib/useStartWorkout.js";
import { useNow, useWorkoutDraft, writeDraft } from "../lib/useWorkoutDraft.js";
import type { ReadyProfile, TrainingPlan, WorkoutExercise } from "../storage/types.js";

/** Used when an exercise has no rest of its own. */
const DEFAULT_REST_SECONDS = 90;

/** The server caps a session at a day; a forgotten open workout mustn't exceed it. */
const MAX_DURATION_MIN = 24 * 60;

/**
 * The workout you are doing right now.
 *
 * Everything typed here is written to the device as it happens (see
 * useWorkoutDraft), and nothing becomes a Workout record until Finish. That
 * split is what lets a session survive a reload, a sync or a locked phone
 * without ever syncing half a workout to your other devices.
 */
export function ActiveWorkout({ profile }: { profile: ReadyProfile }) {
  const { plans, workouts, saveWorkout } = useData();
  const { draft, setDraft, userId } = useWorkoutDraft();
  const { start, dialog } = useStartWorkout();
  const navigate = useNavigate();
  const now = useNow();
  const [confirm, setConfirm] = useState<"finish" | "discard" | null>(null);
  const [duration, setDuration] = useState<number | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<TrainingPlan | null>(null);
  const units = profile.unitSystem;
  const mass = massLabel(units);

  const skipRest = useCallback(
    () =>
      setDraft((d) => {
        if (d === null) return d;
        const { restUntil: _u, restTotal: _t, ...rest } = d;
        return rest;
      }),
    [setDraft],
  );

  if (draft === null) {
    return (
      <div className="stack">
        <section className="card stack" style={{ gap: 14 }}>
          <div>
            <h2 className="chart-title">Start a workout</h2>
            <p className="chart-note">
              Pick a plan to have its exercises laid out with the weights from last time, or start
              empty and add exercises as you go.
            </p>
          </div>
          {plans.length > 0 && (
            <div className="phase-list">
              {plans.map((plan) => (
                <div className="phase-row" key={plan.id}>
                  <div>
                    <div className="phase-name">
                      {plan.name} <NotesButton title={plan.name} notes={plan.notes} items={planNoteItems(plan)} />
                    </div>
                    <div className="phase-dates">
                      {plan.exercises.length} {plan.exercises.length === 1 ? "exercise" : "exercises"}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <Link className="btn" data-variant="quiet" to={`/training/plans/${plan.id}`}>
                      Edit
                    </Link>
                    <button className="btn" data-variant="quiet" type="button" onClick={() => setRemoving(plan)}>
                      Remove
                    </button>
                    <button
                      className="btn"
                      type="button"
                      onClick={() =>
                        start(workoutFromPlan(plan, workouts, todayIso(), units, () => crypto.randomUUID()))
                      }
                    >
                      Start
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="row">
            <button
              className="btn"
              data-variant={plans.length > 0 ? "quiet" : undefined}
              type="button"
              onClick={() =>
                start({
                  id: crypto.randomUUID(),
                  name: "Workout",
                  performedAt: todayIso(),
                  exercises: [],
                })
              }
            >
              Empty workout
            </button>
            <Link className="btn" data-variant="quiet" to="/training/plans/new">
              New plan
            </Link>
            <Link className="btn" data-variant="quiet" to="/training/programs">
              Plans
            </Link>
          </div>
        </section>
        {dialog}
        {removing !== null && <RemovePlanDialog plan={removing} onClose={() => setRemoving(null)} />}
      </div>
    );
  }

  const { workout } = draft;
  // The plan this session came from, for its notes and cues. It may have been
  // deleted since; the workout carries on without them.
  const plan = workout.planId === undefined ? undefined : plans.find((p) => p.id === workout.planId);
  const elapsed = (now - Date.parse(draft.startedAt)) / 1000;
  const minutes = Math.min(MAX_DURATION_MIN, Math.max(1, Math.round(elapsed / 60)));
  const done = workoutSets(workout);
  const planned = workout.exercises.reduce((n, e) => n + e.sets.filter((s) => s.kind !== "warmup").length, 0);
  const volume = workoutVolume(workout);

  function onSetDone(exercise: WorkoutExercise) {
    const seconds = exercise.restSeconds ?? DEFAULT_REST_SECONDS;
    if (seconds <= 0) return;
    // Runs inside the tap that ticked the set: the one moment the browser
    // allows audio to be switched on for the alarm that comes later.
    unlockAlarm();
    setDraft((d) =>
      d === null
        ? d
        : { ...d, restUntil: new Date(Date.now() + seconds * 1000).toISOString(), restTotal: seconds },
    );
  }

  async function onFinish() {
    const finished = finishWorkout(workout, duration ?? minutes);
    if (finished.exercises.length === 0) {
      setConfirm(null);
      setError("Nothing is logged yet. Enter reps or tick a set before finishing.");
      return;
    }
    const named = { ...finished, name: finished.name.trim() === "" ? "Workout" : finished.name.trim() };
    try {
      /*
       * The write happens synchronously inside saveWorkout, and it remounts the
       * app. Navigating in the same tick means the remount lands on the summary
       * rather than back on this screen.
       */
      const saving = saveWorkout(named);
      navigate(`/training/workouts/${named.id}?saved=1`);
      await saving;
      // Only now is it safe to forget the draft: the workout exists.
      writeDraft(userId, null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The workout could not be saved.");
    }
  }

  return (
    <div className="stack" style={{ paddingBottom: draft.restUntil !== undefined ? 90 : 0 }}>
      <section className="card session-head">
        <div className="session-title">
          <label className="sr-only" htmlFor="workout-name">
            Workout name
          </label>
          <input
            id="workout-name"
            className="session-name"
            value={workout.name}
            maxLength={80}
            onChange={(e) => setDraft({ ...draft, workout: { ...workout, name: e.target.value } })}
          />
          <p className="eyebrow session-sub" style={{ margin: 0 }}>
            In progress
            {plan !== undefined && <NotesButton title={plan.name} notes={plan.notes} items={planNoteItems(plan)} />}
          </p>
        </div>
        <dl className="entry-stats session-stats">
          <div>
            <dt>Time</dt>
            <dd>{formatClock(elapsed)}</dd>
          </div>
          <div>
            <dt>Sets</dt>
            <dd>
              {done}
              <span className="stat-unit">/ {planned}</span>
            </dd>
          </div>
          <div>
            <dt>Volume</dt>
            <dd>
              {fmtLoad(volume, units)}
              <span className="stat-unit">{mass}</span>
            </dd>
          </div>
        </dl>
        <div className="row" style={{ gap: 8 }}>
          <button
            className="btn"
            type="button"
            onClick={() => {
              setError(null);
              setDuration(undefined);
              setConfirm("finish");
            }}
          >
            Finish
          </button>
          <button className="btn" data-variant="quiet" type="button" onClick={() => setConfirm("discard")}>
            Discard
          </button>
        </div>
      </section>

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      <WorkoutEditor
        workout={workout}
        onChange={(next) => setDraft((d) => (d === null ? d : { ...d, workout: next }))}
        history={workouts}
        units={units}
        onSetDone={onSetDone}
        plan={plan}
      />

      <div className="field">
        <label htmlFor="workout-notes">Workout notes</label>
        <textarea
          id="workout-notes"
          placeholder="How it went, what to change next time…"
          value={workout.notes ?? ""}
          maxLength={2000}
          onChange={(e) =>
            setDraft((d) => {
              if (d === null) return d;
              const { notes: _n, ...rest } = d.workout;
              return { ...d, workout: e.target.value === "" ? rest : { ...rest, notes: e.target.value } };
            })
          }
        />
      </div>

      {draft.restUntil !== undefined && (
        <RestTimer
          until={draft.restUntil}
          total={draft.restTotal ?? DEFAULT_REST_SECONDS}
          now={now}
          onSkip={skipRest}
          onAdjust={(by) =>
            setDraft((d) => {
              if (d?.restUntil === undefined) return d;
              const until = Math.max(Date.now(), Date.parse(d.restUntil) + by * 1000);
              return {
                ...d,
                restUntil: new Date(until).toISOString(),
                restTotal: Math.max(1, (d.restTotal ?? DEFAULT_REST_SECONDS) + by),
              };
            })
          }
        />
      )}

      {confirm === "finish" && (
        <ConfirmDialog
          eyebrow="Finish workout"
          title={`Finish “${workout.name.trim() === "" ? "Workout" : workout.name.trim()}”?`}
          confirmLabel="Save workout"
          onConfirm={() => void onFinish()}
          onCancel={() => setConfirm(null)}
        >
          <div className="stack" style={{ gap: 12 }}>
            <p style={{ margin: 0 }}>
              {done} {done === 1 ? "set" : "sets"} done
              {planned > done ? ` of ${planned} planned` : ""}. Sets with reps entered are kept;
              empty rows are left out.
            </p>
            <div className="field" style={{ maxWidth: 200 }}>
              <label htmlFor="finish-duration">Duration (minutes)</label>
              <NumberField
                id="finish-duration"
                integer
                min={1}
                max={MAX_DURATION_MIN}
                value={duration ?? minutes}
                onChange={setDuration}
              />
            </div>
          </div>
        </ConfirmDialog>
      )}

      {confirm === "discard" && (
        <ConfirmDialog
          eyebrow="Discard workout"
          title="Discard this workout?"
          confirmLabel="Yes, discard it"
          tone="danger"
          onConfirm={() => {
            setConfirm(null);
            setDraft(null);
          }}
          onCancel={() => setConfirm(null)}
        >
          Nothing from it has been saved, so every set you entered goes with it.
        </ConfirmDialog>
      )}
    </div>
  );
}
