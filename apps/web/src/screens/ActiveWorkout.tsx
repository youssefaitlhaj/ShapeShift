import { useState } from "react";
import { Link } from "react-router-dom";
import { RemovePlanDialog } from "../components/RemovePlanDialog.js";
import { NotesButton, planNoteItems } from "../components/NotesButton.js";
import { useData } from "../data.js";
import { todayIso } from "../lib/format.js";
import { workoutFromPlan } from "../lib/training.js";
import { useStartWorkout } from "../lib/useStartWorkout.js";
import { useWorkoutDraft } from "../lib/useWorkoutDraft.js";
import type { ReadyProfile, TrainingPlan } from "../storage/types.js";
import { GymMode } from "./GymMode.js";

/**
 * The workout screen. With nothing in progress it is where you pick what to
 * start; with a workout open it is gym mode, full screen.
 */
export function ActiveWorkout({ profile }: { profile: ReadyProfile }) {
  const { plans, workouts } = useData();
  const { draft } = useWorkoutDraft();
  const { start, dialog } = useStartWorkout();
  const [removing, setRemoving] = useState<TrainingPlan | null>(null);
  const units = profile.unitSystem;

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

  return <GymMode profile={profile} draft={draft} />;
}
