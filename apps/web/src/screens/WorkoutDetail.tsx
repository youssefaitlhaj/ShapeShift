import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { DateField } from "../components/DateField.js";
import { NumberField } from "../components/NumberField.js";
import { WorkoutEditor, describeSet } from "../components/WorkoutEditor.js";
import { useData } from "../data.js";
import { fmtLoad, formatDate, massLabel, todayIso } from "../lib/format.js";
import {
  exerciseForWorkout,
  exerciseOneRepMax,
  exerciseVolume,
  finishWorkout,
  formatDuration,
  personalRecords,
  workoutSets,
  workoutVolume,
} from "../lib/training.js";
import { useStartWorkout } from "../lib/useStartWorkout.js";
import type { PlanExercise, ReadyProfile, TrainingPlan, Workout } from "../storage/types.js";

function NotFound() {
  return (
    <div className="card empty">
      <h2>That workout isn't here</h2>
      <p>It may have been deleted, or it hasn't finished saving on this device.</p>
      <Link className="btn" to="/training/history">
        Workout history
      </Link>
    </div>
  );
}

const SET_KIND_NOTE = { warmup: "warm-up", drop: "drop set", failure: "to failure", working: "" } as const;

/** One finished workout: what was done, what was beaten, and what to do with it. */
export function WorkoutDetail({ profile }: { profile: ReadyProfile }) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { workouts, deleteWorkout, savePlan } = useData();
  const { start, dialog } = useStartWorkout();
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const units = profile.unitSystem;
  const mass = massLabel(units);

  const workout = workouts.find((w) => w.id === id);
  if (workout === undefined) return <NotFound />;

  const records = personalRecords(workouts).get(workout.id) ?? [];
  const justSaved = params.get("saved") === "1";
  const newId = () => crypto.randomUUID();

  function repeat(w: Workout) {
    start({
      id: newId(),
      name: w.name,
      ...(w.planId !== undefined ? { planId: w.planId } : {}),
      performedAt: todayIso(),
      exercises: w.exercises.map((e) => {
        const source: Partial<PlanExercise> & { name: string } = {
          name: e.name,
          sets: e.sets.filter((s) => s.kind !== "warmup").length || e.sets.length,
        };
        if (e.muscle !== undefined) source.muscle = e.muscle;
        if (e.repsMin !== undefined) source.repsMin = e.repsMin;
        if (e.repsMax !== undefined) source.repsMax = e.repsMax;
        if (e.restSeconds !== undefined) source.restSeconds = e.restSeconds;
        // Repeating means doing it again from here, so the loads come from
        // the latest session of each lift, this one included.
        return exerciseForWorkout(source, workouts, units, newId);
      }),
    });
  }

  function saveAsPlan(w: Workout) {
    const plan: TrainingPlan = {
      id: newId(),
      name: w.name,
      days: [],
      exercises: w.exercises.map((e) => {
        const working = e.sets.filter((s) => s.kind !== "warmup");
        const reps = working.map((s) => s.reps ?? 0).filter((r) => r > 0);
        const repsMin = e.repsMin ?? (reps.length > 0 ? Math.min(...reps) : 8);
        const repsMax = e.repsMax ?? (reps.length > 0 ? Math.max(...reps) : undefined);
        const out: PlanExercise = {
          id: newId(),
          name: e.name,
          sets: Math.min(20, Math.max(1, working.length)),
          repsMin: Math.min(100, Math.max(1, repsMin)),
        };
        if (repsMax !== undefined && repsMax > out.repsMin) out.repsMax = Math.min(100, repsMax);
        if (e.muscle !== undefined) out.muscle = e.muscle;
        if (e.restSeconds !== undefined) out.restSeconds = e.restSeconds;
        return out;
      }),
    };
    const saving = savePlan(plan);
    navigate(`/training/plans/${plan.id}`);
    void saving;
  }

  return (
    <div className="stack">
      {justSaved && (
        <p className="notice" data-tone="success" role="status">
          Workout saved.{" "}
          {records.length > 0
            ? `New personal record${records.length === 1 ? "" : "s"}: ${records.join(", ")}.`
            : "Nice work."}
        </p>
      )}

      <section className="card stack" style={{ gap: 14 }}>
        <div className="chart-head">
          <div>
            <p className="eyebrow" style={{ margin: 0 }}>
              {formatDate(workout.performedAt)}
            </p>
            <h2 className="chart-title" style={{ fontSize: 20 }}>
              {workout.name}
            </h2>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" type="button" onClick={() => repeat(workout)}>
              Do again
            </button>
            <Link className="btn" data-variant="quiet" to={`/training/workouts/${workout.id}/edit`}>
              Edit
            </Link>
          </div>
        </div>
        <dl className="entry-stats">
          <div>
            <dt>Duration</dt>
            <dd>{formatDuration(workout.durationMin)}</dd>
          </div>
          <div>
            <dt>Exercises</dt>
            <dd>{workout.exercises.length}</dd>
          </div>
          <div>
            <dt>Working sets</dt>
            <dd>{workoutSets(workout)}</dd>
          </div>
          <div>
            <dt>Volume</dt>
            <dd>
              {fmtLoad(workoutVolume(workout), units)} {mass}
            </dd>
          </div>
        </dl>
        {workout.notes !== undefined && <p className="entry-notes">{workout.notes}</p>}
      </section>

      {workout.exercises.map((exercise) => {
        const e1rm = exerciseOneRepMax(exercise);
        const isPr = records.includes(exercise.name);
        let working = 0;
        return (
          <section className="card stack" style={{ gap: 10 }} key={exercise.id}>
            <div className="chart-head">
              <div>
                <h3 className="lift-name">
                  <Link to={`/training/exercises?name=${encodeURIComponent(exercise.name)}`}>{exercise.name}</Link>{" "}
                  {isPr && <span className="pill pr">PR</span>}
                </h3>
                <p className="lift-meta">
                  {exercise.muscle !== undefined && <span className="pill">{exercise.muscle}</span>}
                  <span>
                    {fmtLoad(exerciseVolume(exercise), units)} {mass} volume
                  </span>
                  {e1rm !== undefined && (
                    <span title="Estimated one-rep max, Epley (1985)">
                      e1RM {fmtLoad(e1rm, units)} {mass}
                    </span>
                  )}
                </p>
              </div>
            </div>
            <ol className="set-list">
              {exercise.sets.map((set) => {
                const label = set.kind === "warmup" ? "W" : String(++working);
                const note = SET_KIND_NOTE[set.kind];
                return (
                  <li key={set.id}>
                    <span className="set-kind" data-kind={set.kind} aria-hidden="true">
                      {label}
                    </span>
                    <span className="set-figure">
                      {set.weightKg !== undefined && set.weightKg > 0 ? (
                        <>
                          {fmtLoad(set.weightKg, units)}
                          <span className="stat-unit">{mass}</span> × {set.reps ?? "—"}
                        </>
                      ) : (
                        describeSet(set, units)
                      )}
                    </span>
                    {set.rpe !== undefined && <span className="set-note">RPE {set.rpe}</span>}
                    {note !== "" && <span className="set-note">{note}</span>}
                  </li>
                );
              })}
            </ol>
            {exercise.notes !== undefined && <p className="entry-notes">{exercise.notes}</p>}
          </section>
        );
      })}

      <div className="row spread">
        <button className="btn" data-variant="quiet" type="button" onClick={() => saveAsPlan(workout)}>
          Save as plan
        </button>
        <button className="btn" data-variant="quiet" type="button" onClick={() => setConfirmDelete(true)}>
          Delete workout
        </button>
      </div>

      {confirmDelete && (
        <ConfirmDialog
          eyebrow="Delete workout"
          title={`Delete ${workout.name} from ${formatDate(workout.performedAt)}?`}
          confirmLabel="Yes, delete it"
          tone="danger"
          onConfirm={() => {
            const removing = deleteWorkout(workout.id);
            navigate("/training/history");
            void removing;
          }}
          onCancel={() => setConfirmDelete(false)}
        >
          This cannot be undone. Records and progress charts will be worked out again without it.
        </ConfirmDialog>
      )}
      {dialog}
    </div>
  );
}

/** Correcting a finished workout: the same editor, plus its date and duration. */
export function EditWorkout({ profile }: { profile: ReadyProfile }) {
  const { id } = useParams();
  const { workouts, saveWorkout } = useData();
  const navigate = useNavigate();
  const original = workouts.find((w) => w.id === id);
  const [workout, setWorkout] = useState<Workout | undefined>(original);
  const [error, setError] = useState<string | null>(null);

  if (original === undefined || workout === undefined) return <NotFound />;

  async function onSave() {
    if (workout === undefined) return;
    const finished = finishWorkout(workout);
    if (finished.exercises.length === 0) {
      setError("A workout needs at least one set with reps. Delete it instead if it didn't happen.");
      return;
    }
    const named = { ...finished, name: finished.name.trim() === "" ? "Workout" : finished.name.trim() };
    try {
      const saving = saveWorkout(named);
      navigate(`/training/workouts/${named.id}`);
      await saving;
    } catch (e) {
      setError(e instanceof Error ? e.message : "The workout could not be saved.");
    }
  }

  return (
    <div className="stack">
      <section className="card field-row">
        <div className="field">
          <label htmlFor="edit-name">Name</label>
          <input
            id="edit-name"
            value={workout.name}
            maxLength={80}
            onChange={(e) => setWorkout({ ...workout, name: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="edit-date">Date</label>
          <DateField
            id="edit-date"
            value={workout.performedAt}
            max={todayIso()}
            onChange={(performedAt) => setWorkout({ ...workout, performedAt })}
          />
        </div>
        <div className="field">
          <label htmlFor="edit-duration">Duration (minutes)</label>
          <NumberField
            id="edit-duration"
            integer
            max={24 * 60}
            value={workout.durationMin}
            placeholder="—"
            onChange={(v) => {
              const { durationMin: _d, ...rest } = workout;
              setWorkout(v === undefined ? rest : { ...rest, durationMin: v });
            }}
          />
        </div>
      </section>

      <WorkoutEditor workout={workout} onChange={setWorkout} history={workouts} units={profile.unitSystem} />

      <div className="field">
        <label htmlFor="edit-notes">Workout notes</label>
        <textarea
          id="edit-notes"
          value={workout.notes ?? ""}
          maxLength={2000}
          onChange={(e) => {
            const { notes: _n, ...rest } = workout;
            setWorkout(e.target.value === "" ? rest : { ...rest, notes: e.target.value });
          }}
        />
      </div>

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      <div className="row">
        <button className="btn" type="button" onClick={() => void onSave()}>
          Save changes
        </button>
        <Link className="btn" data-variant="quiet" to={`/training/workouts/${original.id}`}>
          Cancel
        </Link>
      </div>
    </div>
  );
}
