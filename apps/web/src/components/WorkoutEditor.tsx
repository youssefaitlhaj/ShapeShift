import { useState } from "react";
import type { UnitSystem } from "@shapeshift/core";
import { muscleFor } from "../lib/exercises.js";
import { fmtLoad, massIn, massLabel, massOut, round } from "../lib/format.js";
import {
  exerciseForWorkout,
  formatClock,
  lastPerformance,
  loggedExerciseNames,
  nextSet,
  repTarget,
  suggestNext,
} from "../lib/training.js";
import type { SetKind, TrainingPlan, Workout, WorkoutExercise, WorkoutSet } from "../storage/types.js";
import { ConfirmDialog } from "./ConfirmDialog.js";
import { ExerciseNameField } from "./ExerciseNameField.js";
import { NumberField } from "./NumberField.js";
import { NotesButton } from "./NotesButton.js";

/** The server's bounds, mirrored so nothing typed here can fail a sync. */
export const MAX_EXERCISES = 40;
export const MAX_SETS = 50;
const MAX_LOAD_KG = 1000;

/** Tapping the set label cycles through the kinds, the way most loggers do it. */
const KIND_ORDER: SetKind[] = ["working", "warmup", "drop", "failure"];
const KIND_LABEL: Record<SetKind, string> = {
  working: "Working set",
  warmup: "Warm-up",
  drop: "Drop set",
  failure: "To failure",
};

function setBadge(set: WorkoutSet, sets: WorkoutSet[]): string {
  if (set.kind === "warmup") return "W";
  if (set.kind === "drop") return "D";
  if (set.kind === "failure") return "F";
  // Working sets are numbered among themselves; warm-ups don't take a number.
  return String(sets.filter((s) => s.kind !== "warmup").indexOf(set) + 1);
}

/** "60 × 8" in the user's units, or "8 reps" for bodyweight. */
export function describeSet(set: WorkoutSet, units: UnitSystem): string {
  const reps = set.reps === undefined ? "—" : String(set.reps);
  if (set.weightKg === undefined || set.weightKg === 0) return `${reps} reps`;
  return `${fmtLoad(set.weightKg, units)} × ${reps}`;
}

/**
 * The exercises and sets of one workout, editable.
 *
 * Controlled: it owns nothing but a pending removal, so the live logger can
 * persist every keystroke to the device and the edit screen can hold changes
 * until Save. The previous column and the placeholders both come from the last
 * time each lift was done -- the number you are trying to beat should be the
 * one already in front of you.
 */
export function WorkoutEditor({
  workout,
  onChange,
  history,
  units,
  onSetDone,
  plan,
}: {
  workout: Workout;
  onChange: (next: Workout) => void;
  /** Every logged workout. This one is excluded when looking back. */
  history: Workout[];
  units: UnitSystem;
  /** A set was just ticked. The live logger starts the rest timer from this. */
  onSetDone?: ((exercise: WorkoutExercise) => void) | undefined;
  /** The plan this workout came from, whose cues are one tap away per exercise. */
  plan?: TrainingPlan | undefined;
}) {
  const [newName, setNewName] = useState("");
  const [removing, setRemoving] = useState<WorkoutExercise | null>(null);
  const [noteOpen, setNoteOpen] = useState<ReadonlySet<string>>(new Set());
  const mass = massLabel(units);
  // "Last time" is relative to this workout's date: correcting a session from
  // three weeks ago compares it with the one before it, not with today's.
  const past = history.filter((w) => w.id !== workout.id && w.performedAt <= workout.performedAt);
  // Suggestions are advice for the next set you lift, so only a live session gets them.
  const live = onSetDone !== undefined;
  const known = loggedExerciseNames(past);

  function updateExercise(id: string, change: (e: WorkoutExercise) => WorkoutExercise) {
    onChange({
      ...workout,
      exercises: workout.exercises.map((e) => (e.id === id ? change(e) : e)),
    });
  }

  function updateSet(exerciseId: string, setId: string, change: (s: WorkoutSet) => WorkoutSet) {
    updateExercise(exerciseId, (e) => ({
      ...e,
      sets: e.sets.map((s) => (s.id === setId ? change(s) : s)),
    }));
  }

  function move(index: number, by: number) {
    const target = index + by;
    if (target < 0 || target >= workout.exercises.length) return;
    const exercises = [...workout.exercises];
    [exercises[index], exercises[target]] = [exercises[target]!, exercises[index]!];
    onChange({ ...workout, exercises });
  }

  function remove(id: string) {
    onChange({ ...workout, exercises: workout.exercises.filter((e) => e.id !== id) });
  }

  function addExercise() {
    const name = newName.trim();
    if (name === "") return;
    const muscle = muscleFor(name) ?? lastPerformance(past, name)?.muscle;
    const exercise = exerciseForWorkout(
      muscle === undefined ? { name } : { name, muscle },
      past,
      units,
      () => crypto.randomUUID(),
    );
    onChange({ ...workout, exercises: [...workout.exercises, exercise] });
    setNewName("");
  }

  return (
    <div className="stack" style={{ gap: 14 }}>
      {workout.exercises.length === 0 && (
        <p className="notice">No exercises yet. Add the first one below.</p>
      )}

      {workout.exercises.map((exercise, index) => {
        const last = lastPerformance(past, exercise.name);
        const suggestion = live ? suggestNext(last, exercise, units) : undefined;
        const target = repTarget(exercise);
        const working = exercise.sets.filter((s) => s.kind !== "warmup").length;
        const showNote = exercise.notes !== undefined || noteOpen.has(exercise.id);

        return (
          <section className="card lift" key={exercise.id} aria-label={exercise.name}>
            <header className="lift-head">
              <div style={{ minWidth: 0 }}>
                <h3 className="lift-name">
                  {exercise.name}{" "}
                  <NotesButton
                    title={exercise.name}
                    notes={plan?.exercises.find((e) => e.name.trim().toLowerCase() === exercise.name.trim().toLowerCase())?.notes}
                  />
                </h3>
                <p className="lift-meta">
                  {exercise.muscle !== undefined && <span className="pill">{exercise.muscle}</span>}
                  {target !== undefined && (
                    <span>
                      Target {working} × {target}
                    </span>
                  )}
                  {exercise.restSeconds !== undefined && (
                    <span>Rest {formatClock(exercise.restSeconds)}</span>
                  )}
                </p>
              </div>
              <div className="lift-tools">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${exercise.name} up`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${exercise.name} down`}
                  disabled={index === workout.exercises.length - 1}
                  onClick={() => move(index, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${exercise.name}`}
                  onClick={() =>
                    exercise.sets.some((s) => s.done || s.reps !== undefined)
                      ? setRemoving(exercise)
                      : remove(exercise.id)
                  }
                >
                  ×
                </button>
              </div>
            </header>

            {last !== undefined && (
              <p className="lift-last">
                Last time: {last.sets.filter((s) => s.done).map((s) => describeSet(s, units)).join(" · ")}
                {suggestion !== undefined && (
                  <>
                    {" "}
                    — <strong>try {fmtLoad(suggestion.weightKg, units)}&nbsp;{mass}</strong>.{" "}
                    {suggestion.reason}
                  </>
                )}
              </p>
            )}

            <div className="sets" role="table" aria-label={`${exercise.name} sets`}>
              <div className="set-row set-head" role="row">
                <span role="columnheader">Set</span>
                <span role="columnheader" className="set-prev">
                  Previous
                </span>
                <span role="columnheader">{mass}</span>
                <span role="columnheader">Reps</span>
                <span role="columnheader">RPE</span>
                <span role="columnheader" className="sr-only">
                  Done
                </span>
                <span role="columnheader" className="sr-only">
                  Remove
                </span>
              </div>

              {exercise.sets.map((set, i) => {
                const prev = last?.sets[i];
                const repsHint = prev?.reps ?? exercise.repsMin;
                const label = setBadge(set, exercise.sets);
                return (
                  <div className="set-row" role="row" key={set.id} data-done={set.done}>
                    <button
                      type="button"
                      className="set-kind"
                      data-kind={set.kind}
                      title={`${KIND_LABEL[set.kind]} — tap to change`}
                      aria-label={`Set ${i + 1}: ${KIND_LABEL[set.kind]}. Change type`}
                      onClick={() =>
                        updateSet(exercise.id, set.id, (s) => ({
                          ...s,
                          kind: KIND_ORDER[(KIND_ORDER.indexOf(s.kind) + 1) % KIND_ORDER.length]!,
                        }))
                      }
                    >
                      {label}
                    </button>
                    <span className="set-prev" role="cell">
                      {prev === undefined ? "—" : describeSet(prev, units)}
                    </span>
                    <NumberField
                      className="set-input"
                      ariaLabel={`Set ${i + 1} weight in ${mass}`}
                      value={set.weightKg === undefined ? undefined : round(massOut(set.weightKg, units), 2)}
                      max={Math.floor(massOut(MAX_LOAD_KG, units))}
                      placeholder={
                        prev?.weightKg === undefined ? "—" : fmtLoad(prev.weightKg, units)
                      }
                      onChange={(v) =>
                        updateSet(exercise.id, set.id, (s) => {
                          const { weightKg: _drop, ...rest } = s;
                          return v === undefined ? rest : { ...rest, weightKg: massIn(v, units) };
                        })
                      }
                    />
                    <NumberField
                      className="set-input"
                      integer
                      ariaLabel={`Set ${i + 1} reps`}
                      max={999}
                      value={set.reps}
                      placeholder={repsHint === undefined ? "—" : String(repsHint)}
                      onChange={(v) =>
                        updateSet(exercise.id, set.id, (s) => {
                          const { reps: _drop, ...rest } = s;
                          return v === undefined ? rest : { ...rest, reps: v };
                        })
                      }
                    />
                    <NumberField
                      className="set-input"
                      ariaLabel={`Set ${i + 1} RPE`}
                      max={10}
                      value={set.rpe}
                      placeholder="—"
                      onChange={(v) =>
                        updateSet(exercise.id, set.id, (s) => {
                          const { rpe: _drop, ...rest } = s;
                          return v === undefined || v < 1 || v > 10 ? rest : { ...rest, rpe: v };
                        })
                      }
                    />
                    <button
                      type="button"
                      className="set-done"
                      aria-pressed={set.done}
                      aria-label={set.done ? `Set ${i + 1} done. Undo` : `Mark set ${i + 1} done`}
                      onClick={() => {
                        const done = !set.done;
                        updateSet(exercise.id, set.id, (s) => {
                          const next: WorkoutSet = { ...s, done };
                          // Ticking an empty row means "did what it said":
                          // take the numbers it was showing as hints.
                          if (done && next.reps === undefined && repsHint !== undefined) next.reps = repsHint;
                          if (done && next.weightKg === undefined && prev?.weightKg !== undefined) {
                            next.weightKg = prev.weightKg;
                          }
                          return next;
                        });
                        if (done) onSetDone?.(exercise);
                      }}
                    >
                      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                        <path
                          d="M3 8.5l3.2 3L13 4.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="icon-btn set-remove"
                      aria-label={`Remove set ${i + 1}`}
                      onClick={() =>
                        updateExercise(exercise.id, (e) => ({
                          ...e,
                          sets: e.sets.filter((s) => s.id !== set.id),
                        }))
                      }
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="row" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn"
                data-variant="quiet"
                disabled={exercise.sets.length >= MAX_SETS}
                onClick={() =>
                  updateExercise(exercise.id, (e) => ({
                    ...e,
                    sets: [...e.sets, nextSet(e, () => crypto.randomUUID())],
                  }))
                }
              >
                + Add set
              </button>
              {!showNote && (
                <button
                  type="button"
                  className="btn"
                  data-variant="quiet"
                  onClick={() => setNoteOpen((prev) => new Set(prev).add(exercise.id))}
                >
                  Add note
                </button>
              )}
            </div>

            {showNote && (
              <textarea
                aria-label={`Notes for ${exercise.name}`}
                placeholder="Seat height 4, felt strong, left shoulder tight…"
                value={exercise.notes ?? ""}
                maxLength={1000}
                onChange={(e) =>
                  updateExercise(exercise.id, (ex) => {
                    const { notes: _drop, ...rest } = ex;
                    return e.target.value === "" ? rest : { ...rest, notes: e.target.value };
                  })
                }
              />
            )}
          </section>
        );
      })}

      <form
        className="card add-lift"
        onSubmit={(e) => {
          e.preventDefault();
          addExercise();
        }}
      >
        <div className="field" style={{ flex: 1 }}>
          <label htmlFor="add-exercise">Add exercise</label>
          <ExerciseNameField id="add-exercise" value={newName} onChange={setNewName} known={known} />
        </div>
        <button
          className="btn"
          type="submit"
          disabled={newName.trim() === "" || workout.exercises.length >= MAX_EXERCISES}
        >
          Add
        </button>
      </form>

      {removing !== null && (
        <ConfirmDialog
          eyebrow="Remove exercise"
          title={`Remove ${removing.name}?`}
          confirmLabel="Remove it"
          tone="danger"
          onConfirm={() => {
            remove(removing.id);
            setRemoving(null);
          }}
          onCancel={() => setRemoving(null)}
        >
          The sets you have entered for it in this workout go with it.
        </ConfirmDialog>
      )}
    </div>
  );
}
