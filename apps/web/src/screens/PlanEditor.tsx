import { type FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { ExerciseNameField } from "../components/ExerciseNameField.js";
import { NumberField } from "../components/NumberField.js";
import { Select } from "../components/Select.js";
import { useData } from "../data.js";
import { MUSCLES, muscleFor } from "../lib/exercises.js";
import { massIn, massLabel, massOut, round, todayIso } from "../lib/format.js";
import { WEEKDAYS, WEEK_ORDER, formatClock, loggedExerciseNames, workoutFromPlan } from "../lib/training.js";
import { useWorkoutDraft } from "../lib/useWorkoutDraft.js";
import type { PlanExercise, ReadyProfile, TrainingPlan } from "../storage/types.js";

const REST_CHOICES = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];

const MAX_EXERCISES = 40;

function blankExercise(): PlanExercise {
  return { id: crypto.randomUUID(), name: "", sets: 3, repsMin: 8, repsMax: 12, restSeconds: 90 };
}

/** Everything wrong with a plan, as sentences, or an empty list. */
function problems(plan: TrainingPlan): string[] {
  const out: string[] = [];
  if (plan.name.trim() === "") out.push("Give the plan a name.");
  if (plan.exercises.length === 0) out.push("Add at least one exercise.");
  plan.exercises.forEach((e, i) => {
    const which = e.name.trim() === "" ? `Exercise ${i + 1}` : e.name.trim();
    if (e.name.trim() === "") out.push(`${which} needs a name.`);
    if (e.repsMax !== undefined && e.repsMax < e.repsMin) {
      out.push(`${which}: the top of the rep range is below the bottom.`);
    }
  });
  return out;
}

/** The plan as it will be stored: trimmed, with empty optionals removed. */
function clean(plan: TrainingPlan): TrainingPlan {
  const out: TrainingPlan = {
    id: plan.id,
    name: plan.name.trim(),
    days: [...plan.days].sort(),
    exercises: plan.exercises.map((e) => {
      const { notes, muscle, ...rest } = e;
      const next: PlanExercise = { ...rest, name: e.name.trim() };
      if (muscle !== undefined && muscle !== "") next.muscle = muscle;
      if (notes !== undefined && notes.trim() !== "") next.notes = notes.trim();
      if (next.repsMax === next.repsMin) delete next.repsMax;
      return next;
    }),
  };
  if (plan.notes !== undefined && plan.notes.trim() !== "") out.notes = plan.notes.trim();
  return out;
}

/**
 * Creating or editing a training plan.
 *
 * Held in local state until Save. A plan is a template, so there is no harm in
 * a half-built one existing only here -- unlike a workout in progress, nothing
 * about it happens in real time.
 */
export function PlanEditor({ profile }: { profile: ReadyProfile }) {
  const { id } = useParams();
  const { plans, workouts, savePlan, deletePlan } = useData();
  const navigate = useNavigate();
  const { draft, setDraft } = useWorkoutDraft();
  const existing = id === undefined ? undefined : plans.find((p) => p.id === id);

  const [plan, setPlan] = useState<TrainingPlan>(
    () => existing ?? { id: crypto.randomUUID(), name: "", days: [], exercises: [blankExercise()] },
  );
  const [issues, setIssues] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const units = profile.unitSystem;
  const mass = massLabel(units);
  const known = loggedExerciseNames(workouts);

  if (id !== undefined && existing === undefined) {
    return (
      <div className="card empty">
        <h2>That plan isn't here</h2>
        <p>It may have been deleted on another device.</p>
        <Link className="btn" to="/training">
          Back to training
        </Link>
      </div>
    );
  }

  /** A partial change where `undefined` means "remove this field". */
  type Change = { [K in keyof PlanExercise]?: PlanExercise[K] | undefined };

  function update(exerciseId: string, change: Change) {
    setPlan((p) => ({
      ...p,
      exercises: p.exercises.map((e) => {
        if (e.id !== exerciseId) return e;
        const next = { ...e, ...change } as PlanExercise;
        // Absent means absent, not "undefined": the stored shape has no holes.
        for (const key of Object.keys(change) as Array<keyof PlanExercise>) {
          if (change[key] === undefined) delete next[key];
        }
        return next;
      }),
    }));
  }

  function move(index: number, by: number) {
    setPlan((p) => {
      const target = index + by;
      if (target < 0 || target >= p.exercises.length) return p;
      const exercises = [...p.exercises];
      [exercises[index], exercises[target]] = [exercises[target]!, exercises[index]!];
      return { ...p, exercises };
    });
  }

  /**
   * Saving remounts the app (see DataProvider's key), so where to go next is
   * decided in the same tick as the write, and anything else that has to
   * happen -- opening the workout -- is written to the device before it.
   */
  async function save(andStart: boolean) {
    const found = problems(plan);
    setIssues(found);
    setError(null);
    if (found.length > 0) return;
    const cleaned = clean(plan);
    try {
      if (andStart) {
        setDraft({
          workout: workoutFromPlan(cleaned, workouts, todayIso(), units, () => crypto.randomUUID()),
          startedAt: new Date().toISOString(),
        });
      }
      const saving = savePlan(cleaned);
      navigate(andStart ? "/training/workout" : "/training");
      await saving;
    } catch (e) {
      setError(e instanceof Error ? e.message : "The plan could not be saved.");
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void save(false);
  }

  return (
    <form className="stack" onSubmit={onSubmit} noValidate>
      <section className="card stack" style={{ gap: 16 }}>
        <div className="field">
          <label htmlFor="plan-name">Plan name</label>
          <input
            id="plan-name"
            value={plan.name}
            maxLength={80}
            placeholder="Push A"
            autoFocus={existing === undefined}
            onChange={(e) => setPlan({ ...plan, name: e.target.value })}
          />
        </div>

        <div className="field">
          <span className="legend" id="plan-days">
            Scheduled on
          </span>
          <div className="toggle day-toggle" role="group" aria-labelledby="plan-days">
            {WEEK_ORDER.map((day) => (
              <button
                key={day}
                type="button"
                aria-pressed={plan.days.includes(day)}
                onClick={() =>
                  setPlan((p) => ({
                    ...p,
                    days: p.days.includes(day) ? p.days.filter((d) => d !== day) : [...p.days, day],
                  }))
                }
              >
                {WEEKDAYS[day]}
              </button>
            ))}
          </div>
          <span className="hint">Optional. Scheduled plans are offered first on their days.</span>
        </div>

        <div className="field">
          <label htmlFor="plan-notes">Notes</label>
          <textarea
            id="plan-notes"
            value={plan.notes ?? ""}
            maxLength={1000}
            placeholder="Focus, progression rules, equipment…"
            onChange={(e) => setPlan({ ...plan, notes: e.target.value })}
          />
        </div>
      </section>

      {plan.exercises.map((exercise, index) => (
        <section className="card stack plan-exercise" key={exercise.id} style={{ gap: 14 }}>
          <div className="lift-head">
            <p className="eyebrow" style={{ margin: 0 }}>
              Exercise {index + 1}
            </p>
            <div className="lift-tools">
              <button
                type="button"
                className="icon-btn"
                aria-label="Move up"
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Move down"
                disabled={index === plan.exercises.length - 1}
                onClick={() => move(index, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${exercise.name || `exercise ${index + 1}`}`}
                onClick={() =>
                  setPlan((p) => ({ ...p, exercises: p.exercises.filter((e) => e.id !== exercise.id) }))
                }
              >
                ×
              </button>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor={`name-${exercise.id}`}>Exercise</label>
              <ExerciseNameField
                id={`name-${exercise.id}`}
                value={exercise.name}
                known={known}
                onChange={(name) => {
                  // The library fills the muscle group and keeps it in step as
                  // the name changes -- unless it was picked by hand, which
                  // shows as a muscle the old name wouldn't have produced.
                  const auto = exercise.muscle === undefined || exercise.muscle === muscleFor(exercise.name);
                  update(exercise.id, auto ? { name, muscle: muscleFor(name) } : { name });
                }}
              />
            </div>
            <div className="field">
              <label htmlFor={`muscle-${exercise.id}`}>Muscle group</label>
              <Select
                id={`muscle-${exercise.id}`}
                value={exercise.muscle ?? ""}
                options={[{ value: "", label: "—" }, ...MUSCLES.map((m) => ({ value: m, label: m }))]}
                onChange={(muscle) => update(exercise.id, { muscle: muscle === "" ? undefined : muscle })}
              />
            </div>
          </div>

          <div className="field-grid plan-numbers">
            <div className="field">
              <label htmlFor={`sets-${exercise.id}`}>Sets</label>
              <NumberField
                id={`sets-${exercise.id}`}
                integer
                min={1}
                max={20}
                value={exercise.sets}
                onChange={(v) => update(exercise.id, { sets: v ?? 1 })}
              />
            </div>
            <div className="field">
              <label htmlFor={`reps-${exercise.id}`}>Reps</label>
              <div className="range">
                <NumberField
                  id={`reps-${exercise.id}`}
                  ariaLabel="Reps, low end"
                  integer
                  min={1}
                  max={100}
                  value={exercise.repsMin}
                  onChange={(v) => update(exercise.id, { repsMin: v ?? 1 })}
                />
                <span aria-hidden="true">–</span>
                <NumberField
                  ariaLabel="Reps, high end (optional)"
                  integer
                  min={1}
                  max={100}
                  value={exercise.repsMax}
                  placeholder="—"
                  onChange={(v) => update(exercise.id, { repsMax: v })}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor={`weight-${exercise.id}`}>Start weight ({mass})</label>
              <NumberField
                id={`weight-${exercise.id}`}
                value={exercise.weightKg === undefined ? undefined : round(massOut(exercise.weightKg, units), 2)}
                max={Math.floor(massOut(1000, units))}
                placeholder="Optional"
                onChange={(v) => update(exercise.id, { weightKg: v === undefined ? undefined : massIn(v, units) })}
              />
            </div>
            <div className="field">
              <label htmlFor={`rest-${exercise.id}`}>Rest</label>
              <Select
                id={`rest-${exercise.id}`}
                value={String(exercise.restSeconds ?? 90)}
                options={REST_CHOICES.map((s) => ({
                  value: String(s),
                  label: s === 0 ? "No timer" : formatClock(s),
                }))}
                onChange={(v) => update(exercise.id, { restSeconds: Number(v) })}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor={`notes-${exercise.id}`}>Cues</label>
            <input
              id={`notes-${exercise.id}`}
              value={exercise.notes ?? ""}
              maxLength={1000}
              placeholder="Pause at the bottom, 3 s eccentric…"
              onChange={(e) => update(exercise.id, { notes: e.target.value === "" ? undefined : e.target.value })}
            />
          </div>
        </section>
      ))}

      <div className="row">
        <button
          type="button"
          className="btn"
          data-variant="quiet"
          disabled={plan.exercises.length >= MAX_EXERCISES}
          onClick={() => setPlan((p) => ({ ...p, exercises: [...p.exercises, blankExercise()] }))}
        >
          + Add exercise
        </button>
      </div>

      {issues.length > 0 && (
        <div className="notice" data-tone="error" role="alert">
          {issues.map((issue) => (
            <div key={issue}>{issue}</div>
          ))}
        </div>
      )}
      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      <div className="row spread">
        <div className="row">
          <button className="btn" type="submit">
            Save plan
          </button>
          {/* Hidden mid-session: starting would have to replace the open workout. */}
          {draft === null && (
            <button className="btn" data-variant="quiet" type="button" onClick={() => void save(true)}>
              Save and start
            </button>
          )}
          <Link className="btn" data-variant="quiet" to="/training">
            Cancel
          </Link>
        </div>
        {existing !== undefined && (
          <button className="btn" data-variant="quiet" type="button" onClick={() => setConfirmDelete(true)}>
            Delete plan
          </button>
        )}
      </div>

      {confirmDelete && existing !== undefined && (
        <ConfirmDialog
          eyebrow="Delete plan"
          title={`Delete “${existing.name}”?`}
          confirmLabel="Yes, delete it"
          tone="danger"
          onConfirm={() => {
            const removing = deletePlan(existing.id);
            navigate("/training");
            void removing;
          }}
          onCancel={() => setConfirmDelete(false)}
        >
          Workouts you already logged from it are kept — each one carries its own copy of what you
          did.
        </ConfirmDialog>
      )}
    </form>
  );
}
