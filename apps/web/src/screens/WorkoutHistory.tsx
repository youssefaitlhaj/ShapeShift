import { useState } from "react";
import { Link } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { NotesButton, workoutNoteItems } from "../components/NotesButton.js";
import { useData } from "../data.js";
import { fmtLoad, formatDate, massLabel } from "../lib/format.js";
import { ActionMessage, useAction } from "../lib/useAction.js";
import { formatDuration, personalRecords, workoutSets, workoutVolume } from "../lib/training.js";
import type { ReadyProfile, Workout } from "../storage/types.js";

function monthOf(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

/** Every workout, newest first, grouped by month. */
export function WorkoutHistory({ profile }: { profile: ReadyProfile }) {
  const { workouts, deleteWorkout } = useData();
  const [removing, setRemoving] = useState<Workout | null>(null);
  const remove = useAction();
  const units = profile.unitSystem;
  const mass = massLabel(units);
  const prs = personalRecords(workouts);

  if (workouts.length === 0) {
    return (
      <div className="card empty">
        <h2>No workouts yet</h2>
        <p>Finish a workout and it will be here, with every set you did.</p>
        <Link className="btn" to="/training/workout">
          Start a workout
        </Link>
      </div>
    );
  }

  const groups: Array<[string, Workout[]]> = [];
  for (const workout of [...workouts].reverse()) {
    const month = monthOf(workout.performedAt);
    const group = groups[groups.length - 1];
    if (group !== undefined && group[0] === month) group[1].push(workout);
    else groups.push([month, [workout]]);
  }

  return (
    <div className="stack">
      <p className="eyebrow" style={{ margin: 0 }}>
        {workouts.length} {workouts.length === 1 ? "workout" : "workouts"}
      </p>
      <ActionMessage action={remove} />
      {groups.map(([month, list]) => (
        <section className="stack" style={{ gap: 10 }} key={month}>
          <h2 className="month-head">{month}</h2>
          <div className="entry-list">
            {list.map((w) => {
              const records = prs.get(w.id) ?? [];
              return (
                <article className="entry-row" key={w.id}>
                  <div className="entry-when">
                    <Link className="entry-date workout-title" to={`/training/workouts/${w.id}`}>
                      {formatDate(w.performedAt)}
                    </Link>
                    <span className="entry-phase">{w.name}</span>
                    <NotesButton
                      title={`${w.name} · ${formatDate(w.performedAt)}`}
                      notes={w.notes}
                      items={workoutNoteItems(w)}
                    />
                    {records.length > 0 && (
                      <span className="pill pr">
                        {records.length} PR{records.length === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                  <dl className="entry-stats">
                    <div>
                      <dt>Duration</dt>
                      <dd>{formatDuration(w.durationMin)}</dd>
                    </div>
                    <div>
                      <dt>Sets</dt>
                      <dd>{workoutSets(w)}</dd>
                    </div>
                    <div>
                      <dt>Volume</dt>
                      <dd>
                        {fmtLoad(workoutVolume(w), units)} {mass}
                      </dd>
                    </div>
                  </dl>
                  <p className="workout-lifts">{w.exercises.map((e) => e.name).join(" · ")}</p>
                  <div className="entry-actions">
                    <Link className="btn" data-variant="quiet" to={`/training/workouts/${w.id}`}>
                      View
                    </Link>
                    <Link className="btn" data-variant="quiet" to={`/training/workouts/${w.id}/edit`}>
                      Edit
                    </Link>
                    <button className="btn" data-variant="quiet" type="button" onClick={() => setRemoving(w)}>
                      Delete
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
      {removing !== null && (
        <ConfirmDialog
          eyebrow="Delete workout"
          title={`Delete ${removing.name} from ${formatDate(removing.performedAt)}?`}
          confirmLabel="Yes, delete it"
          pendingLabel="Deleting…"
          pending={remove.pending}
          tone="danger"
          onConfirm={() =>
            void remove.run(() => deleteWorkout(removing.id)).then((ok) => ok && setRemoving(null))
          }
          onCancel={() => setRemoving(null)}
        >
          This cannot be undone. Records and progress charts will be worked out again without it.
        </ConfirmDialog>
      )}
    </div>
  );
}
