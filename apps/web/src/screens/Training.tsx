import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PlateCalculator } from "../components/PlateCalculator.js";
import { NotesButton, planNoteItems } from "../components/NotesButton.js";
import { RemovePlanDialog } from "../components/RemovePlanDialog.js";
import { StatCard } from "../components/StatCard.js";
import { useData } from "../data.js";
import { fmtLoad, formatDate, massLabel, massOut, shortDate, todayIso } from "../lib/format.js";
import {
  WEEKDAYS,
  WEEK_ORDER,
  formatClock,
  formatDuration,
  personalRecords,
  setsByMuscle,
  weekStart,
  weekStreak,
  weekday,
  weeklySummary,
  workoutFromPlan,
  workoutSets,
  workoutVolume,
} from "../lib/training.js";
import { activeSeconds } from "../lib/gym.js";
import { useStartWorkout } from "../lib/useStartWorkout.js";
import { useNow, useWorkoutDraft } from "../lib/useWorkoutDraft.js";
import type { ReadyProfile, TrainingPlan, Workout } from "../storage/types.js";

/** How many weeks the volume bars look back. */
const WEEKS = 8;

function scheduleLabel(plan: TrainingPlan): string {
  if (plan.days.length === 0) return "Unscheduled";
  if (plan.days.length === 7) return "Every day";
  return WEEK_ORDER.filter((d) => plan.days.includes(d))
    .map((d) => WEEKDAYS[d])
    .join(" · ");
}

function lastDone(workouts: Workout[], plan: TrainingPlan): string | undefined {
  for (let i = workouts.length - 1; i >= 0; i--) {
    if (workouts[i]!.planId === plan.id) return workouts[i]!.performedAt;
  }
  return undefined;
}

/**
 * The training section's home: what's in progress, what's on today, your plans,
 * and how the last couple of months have gone.
 */
export function Training({ profile }: { profile: ReadyProfile }) {
  const { plans, workouts } = useData();
  const { draft } = useWorkoutDraft();
  const { start, dialog } = useStartWorkout();
  const [params] = useSearchParams();
  const [removing, setRemoving] = useState<TrainingPlan | null>(null);
  const added = Number(params.get("added") ?? 0);
  const now = useNow();
  const units = profile.unitSystem;
  const mass = massLabel(units);
  const today = todayIso();

  const weeks = weeklySummary(workouts, today, WEEKS);
  const thisWeek = weeks[weeks.length - 1]!;
  const lastWeek = weeks[weeks.length - 2]!;
  const peak = Math.max(...weeks.map((w) => w.volume), 1);
  const muscles = setsByMuscle(workouts, weekStart(today));
  const musclePeak = Math.max(...muscles.map(([, n]) => n), 1);
  const streak = weekStreak(workouts, today);
  const prs = personalRecords(workouts);
  const recent = [...workouts].reverse().slice(0, 4);
  const scheduledToday = plans.filter((p) => p.days.includes(weekday(today)));
  const newId = () => crypto.randomUUID();

  const startPlan = (plan: TrainingPlan) => start(workoutFromPlan(plan, workouts, today, units, newId));

  return (
    <div className="stack">
      {added > 0 && (
        <p className="notice" data-tone="success" role="status">
          Added {added} plans from {params.get("from") ?? "the library"}. They're yours now — open any of
          them to change exercises, sets or days.
        </p>
      )}

      {draft !== null && (
        <section className="card live-banner">
          <div>
            <p className="eyebrow" style={{ margin: 0 }}>
              {draft.pausedAt !== undefined ? "Workout paused" : "Workout in progress"}
            </p>
            <p className="phase-name" style={{ margin: 0 }}>
              {draft.workout.name} · {formatClock(activeSeconds(draft, now))}
            </p>
          </div>
          <Link className="btn" to="/training/workout">
            Resume workout
          </Link>
        </section>
      )}

      <div className="grid training-stats">
        <StatCard
          label="This week"
          value={String(thisWeek.workouts)}
          unit={thisWeek.workouts === 1 ? "workout" : "workouts"}
        >
          <p className="stat-foot">
            {thisWeek.sets} working sets · last week {lastWeek.workouts}
          </p>
        </StatCard>
        <StatCard label="Volume this week" value={fmtLoad(thisWeek.volume, units)} unit={mass}>
          <p className="stat-foot">
            Last week {fmtLoad(lastWeek.volume, units)} {mass}
          </p>
        </StatCard>
        <StatCard label="Streak" value={String(streak)} unit={streak === 1 ? "week" : "weeks"}>
          <p className="stat-foot">Weeks in a row with at least one workout.</p>
        </StatCard>
        <StatCard label="Workouts logged" value={String(workouts.length)}>
          <p className="stat-foot">
            {workouts.length > 0 ? `Last on ${formatDate(workouts[workouts.length - 1]!.performedAt)}` : "None yet"}
          </p>
        </StatCard>
      </div>

      <section className="card stack" style={{ gap: 14 }}>
        <div className="chart-head">
          <div>
            <h2 className="chart-title">Training plans</h2>
            <p className="chart-note">
              {scheduledToday.length > 0
                ? `On for today: ${scheduledToday.map((p) => p.name).join(", ")}.`
                : "Reusable workouts. Starting one lays out its exercises with the weights you used last time."}
            </p>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <Link className="btn" to="/training/plans/new">
              New plan
            </Link>
            <Link className="btn" data-variant="quiet" to="/training/programs">
              Plans
            </Link>
            <button
              className="btn"
              data-variant="quiet"
              type="button"
              onClick={() => start({ id: newId(), name: "Workout", performedAt: today, exercises: [] })}
            >
              Empty workout
            </button>
          </div>
        </div>

        {plans.length === 0 ? (
          <p className="notice">
            No plans yet. Build one yourself, or open <Link to="/training/programs">Plans</Link> to start
            from a proven program like StrongLifts 5×5, PHUL or a push/pull/legs split.
          </p>
        ) : (
          <div className="phase-list">
            {[...scheduledToday, ...plans.filter((p) => !scheduledToday.includes(p))].map((plan) => {
              const last = lastDone(workouts, plan);
              return (
                <div className="phase-row" key={plan.id} data-active={scheduledToday.includes(plan)}>
                  <div style={{ minWidth: 0 }}>
                    <div className="phase-name">
                      {plan.name} {scheduledToday.includes(plan) && <span className="pill">Today</span>}{" "}
                      <NotesButton title={plan.name} notes={plan.notes} items={planNoteItems(plan)} />
                    </div>
                    <div className="phase-dates">
                      {plan.exercises.length} {plan.exercises.length === 1 ? "exercise" : "exercises"} ·{" "}
                      {scheduleLabel(plan)}
                      {last !== undefined && ` · last ${shortDate(last)}`}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <Link className="btn" data-variant="quiet" to={`/training/plans/${plan.id}`}>
                      Edit
                    </Link>
                    <button className="btn" data-variant="quiet" type="button" onClick={() => setRemoving(plan)}>
                      Remove
                    </button>
                    <button className="btn" type="button" onClick={() => startPlan(plan)}>
                      Start
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="split">
        <section className="card stack" style={{ gap: 12 }}>
          <div>
            <h2 className="chart-title">Weekly volume</h2>
            <p className="chart-note">
              Load × reps over working sets, the last {WEEKS} weeks. Warm-ups don't count.
            </p>
          </div>
          <div className="bars" role="img" aria-label="Weekly training volume">
            {weeks.map((w) => (
              <div className="bar-col" key={w.week} title={`${fmtLoad(w.volume, units)} ${mass}`}>
                <span className="bar-value">
                  {w.volume > 0 ? Math.round(massOut(w.volume, units) / 100) / 10 + "k" : ""}
                </span>
                <span className="bar" style={{ height: `${(w.volume / peak) * 100}%` }} />
                <span className="bar-label">{shortDate(w.week)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card stack" style={{ gap: 12 }}>
          <div>
            <h2 className="chart-title">Sets per muscle</h2>
            <p className="chart-note">Working sets this week, by the muscle group each exercise is filed under.</p>
          </div>
          {muscles.length === 0 ? (
            <p className="hint">Nothing logged this week yet.</p>
          ) : (
            <div className="hbars">
              {muscles.map(([muscle, n]) => (
                <div className="hbar-row" key={muscle}>
                  <span className="hbar-label">{muscle}</span>
                  <span className="hbar-track">
                    <span className="hbar" style={{ width: `${(n / musclePeak) * 100}%` }} />
                  </span>
                  <span className="hbar-value">{n}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card stack" style={{ gap: 12 }}>
        <div className="chart-head">
          <h2 className="chart-title">Recent workouts</h2>
          {workouts.length > 0 && (
            <Link className="btn" data-variant="quiet" to="/training/history">
              All history
            </Link>
          )}
        </div>
        {recent.length === 0 ? (
          <p className="hint">Finished workouts will appear here.</p>
        ) : (
          <div className="phase-list">
            {recent.map((w) => {
              const count = prs.get(w.id)?.length ?? 0;
              return (
                <Link className="phase-row workout-link" key={w.id} to={`/training/workouts/${w.id}`}>
                  <div>
                    <div className="phase-name">
                      {w.name} {count > 0 && <span className="pill pr">{count} PR</span>}
                    </div>
                    <div className="phase-dates">
                      {formatDate(w.performedAt)} · {formatDuration(w.durationMin)} · {workoutSets(w)}{" "}
                      {workoutSets(w) === 1 ? "set" : "sets"} ·{" "}
                      {fmtLoad(workoutVolume(w), units)}&nbsp;{mass}
                    </div>
                  </div>
                  <span aria-hidden="true" className="chevron">
                    →
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <PlateCalculator units={units} />
      {dialog}
      {removing !== null && <RemovePlanDialog plan={removing} onClose={() => setRemoving(null)} />}
    </div>
  );
}
