import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { HowToButton } from "../components/HowToButton.js";
import { Modal } from "../components/Modal.js";
import { MusicBar } from "../components/MusicBar.js";
import { NotesButton, planNoteItems } from "../components/NotesButton.js";
import { NumberField } from "../components/NumberField.js";
import { WorkoutEditor } from "../components/WorkoutEditor.js";
import { useData } from "../data.js";
import { startAlarm, unlockAlarm } from "../lib/alarm.js";
import { fmtLoad, massIn, massLabel, massOut, round } from "../lib/format.js";
import {
  activeSeconds,
  addSet,
  extraSets,
  focusIndex,
  logSet,
  nextSetIndex,
  pauseDraft,
  resumeDraft,
  setDefaults,
} from "../lib/gym.js";
import {
  MAX_LOAD_KG,
  MAX_SETS,
  finishWorkout,
  formatClock,
  lastPerformance,
  loadIncrementKg,
  repTarget,
  sameExercise,
  workoutSets,
  workoutVolume,
} from "../lib/training.js";
import { type WorkoutDraft, useNow, useWorkoutDraft, writeDraft } from "../lib/useWorkoutDraft.js";
import type { ReadyProfile, WorkoutExercise } from "../storage/types.js";

/** Used when an exercise has no rest of its own. */
const DEFAULT_REST_SECONDS = 90;

/** The server caps a session at a day; a forgotten open workout mustn't exceed it. */
const MAX_DURATION_MIN = 24 * 60;

function Glyph({ d, size = 20 }: { d: string; size?: number }) {
  return (
    <svg className="gym-glyph" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const PAUSE = "M9 5v14M15 5v14";
const PLAY = "M7 4.5v15l12-7.5z";
const BACK = "M15 6l-6 6 6 6";
const CHECK = "M5 12.5l4.5 4.5L19 7.5";

/**
 * The workout you are doing, full screen: one exercise and one set at a time,
 * big numbers, and the rest timer taking over between sets.
 *
 * Everything is written to the device as it happens (see useWorkoutDraft) and
 * nothing becomes a Workout record until it is saved, so a reload, a sync or a
 * locked phone never costs a set. "Back to app" leaves the workout running;
 * Pause stops its clock and the rest timer until you resume.
 */
export function GymMode({ profile, draft }: { profile: ReadyProfile; draft: WorkoutDraft }) {
  const { plans, workouts, saveWorkout } = useData();
  const { setDraft, userId } = useWorkoutDraft();
  const navigate = useNavigate();
  const now = useNow();
  const units = profile.unitSystem;
  const mass = massLabel(units);

  const [view, setView] = useState<"focus" | "list">("focus");
  const [sheet, setSheet] = useState<"exercises" | "end" | "discard" | null>(null);
  const [pending, setPending] = useState<{ key: string; weightKg?: number | undefined; reps?: number | undefined } | null>(null);
  const [duration, setDuration] = useState<number | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  // The page behind stays put, and out of reach of Tab and screen readers, while gym mode covers it.
  useEffect(() => {
    const previous = document.body.style.overflow;
    const root = document.getElementById("root");
    document.body.style.overflow = "hidden";
    if (root !== null) root.inert = true;
    return () => {
      document.body.style.overflow = previous;
      if (root !== null) root.inert = false;
    };
  }, []);

  // The screen stays on between sets. The browser drops the lock whenever the page is hidden, so take it again on return.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const take = () => {
      if (document.visibilityState !== "visible" || navigator.wakeLock === undefined) return;
      navigator.wakeLock
        .request("screen")
        .then((sentinel) => {
          if (gone) void sentinel.release();
          else lock = sentinel;
        })
        .catch(() => undefined); // refused (battery saver, old browser): the screen just sleeps as before
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", take);
      void lock?.release();
    };
  }, []);

  const update = useCallback(
    (change: (d: WorkoutDraft) => WorkoutDraft) => setDraft((d) => (d === null ? d : change(d))),
    [setDraft],
  );

  const { workout } = draft;
  const paused = draft.pausedAt !== undefined;
  const plan = workout.planId === undefined ? undefined : plans.find((p) => p.id === workout.planId);
  const past = workouts.filter((w) => w.id !== workout.id);
  const elapsed = activeSeconds(draft, now);
  const minutes = Math.min(MAX_DURATION_MIN, Math.max(1, Math.round(elapsed / 60)));
  const setsDone = workoutSets(workout);
  const setsTotal = workout.exercises.reduce((n, e) => n + e.sets.filter((s) => s.kind !== "warmup").length, 0);
  const volume = workoutVolume(workout);

  const ei = focusIndex(workout, draft.focus);
  const exercise = workout.exercises[ei];
  const si = exercise === undefined ? -1 : nextSetIndex(exercise);
  const last = exercise === undefined ? undefined : lastPerformance(past, exercise.name);
  const key = exercise === undefined ? "" : `${exercise.id}:${si}`;
  const defaults = exercise === undefined || si === -1 ? {} : setDefaults(exercise, si, last);
  const values = pending?.key === key ? pending : { key, ...defaults };
  const isLast = ei === workout.exercises.length - 1;
  const nextExercise = workout.exercises[ei + 1];

  const resting = !paused && draft.restUntil !== undefined;
  const restLeft = draft.restUntil === undefined ? 0 : Math.ceil((Date.parse(draft.restUntil) - now) / 1000);
  const restOver = resting && restLeft <= 0;

  // Rings for as long as the rest is over and on screen. Skipping, starting the
  // next set, pausing or leaving all end it through cleanup.
  useEffect(() => {
    if (!restOver) return;
    return startAlarm();
  }, [restOver]);

  function focus(index: number) {
    setPending(null);
    update((d) => ({ ...d, focus: index }));
  }

  /** Starts the rest after a set, from either view. */
  function startRest(done: WorkoutExercise) {
    const seconds = done.restSeconds ?? DEFAULT_REST_SECONDS;
    if (seconds <= 0) return;
    // Runs inside the tap: the one moment the browser allows audio to be
    // switched on for the alarm that comes later.
    unlockAlarm();
    update((d) => ({ ...d, restUntil: new Date(Date.now() + seconds * 1000).toISOString(), restTotal: seconds }));
  }

  function setDone() {
    if (exercise === undefined || si === -1) return;
    setPending(null);
    update((d) => ({ ...d, workout: logSet(d.workout, ei, si, values), focus: ei }));
    startRest(exercise);
  }

  function oneMore() {
    update((d) => ({ ...d, workout: addSet(d.workout, ei, () => crypto.randomUUID()), focus: ei }));
  }

  function skipRest() {
    update((d) => {
      const { restUntil: _u, restTotal: _t, ...rest } = d;
      return rest;
    });
  }

  function adjustRest(by: number) {
    unlockAlarm();
    update((d) => {
      if (d.restUntil === undefined) return d;
      const until = Math.max(Date.now(), Date.parse(d.restUntil) + by * 1000);
      return {
        ...d,
        restUntil: new Date(until).toISOString(),
        restTotal: Math.max(1, (d.restTotal ?? DEFAULT_REST_SECONDS) + by),
      };
    });
  }

  const pause = () => update((d) => pauseDraft(d, Date.now()));
  const resume = () => {
    unlockAlarm();
    update((d) => resumeDraft(d, Date.now()));
  };
  const backToApp = () => navigate("/training");

  function askEnd() {
    setError(null);
    setDuration(undefined);
    setSheet("end");
  }

  async function save() {
    const finished = finishWorkout(workout, duration ?? minutes);
    if (finished.exercises.length === 0) {
      setError("Nothing is logged yet. Finish a set before saving, or discard the workout.");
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

  const step = round(massOut(loadIncrementKg(units), units), 2);
  const shownWeight = values.weightKg === undefined ? undefined : round(massOut(values.weightKg, units), 2);
  const setWeight = (shown: number | undefined) =>
    setPending({ ...values, key, weightKg: shown === undefined ? undefined : massIn(shown, units) });
  const setReps = (reps: number | undefined) => setPending({ ...values, key, reps });
  const nudgeWeight = (by: number) =>
    setWeight(Math.min(massOut(MAX_LOAD_KG, units), Math.max(0, round((shownWeight ?? 0) + by, 2))));
  const nudgeReps = (by: number) => setReps(Math.min(999, Math.max(0, (values.reps ?? 0) + by)));

  const planExercise = exercise === undefined ? undefined : plan?.exercises.find((e) => sameExercise(e.name, exercise.name));
  const extra = exercise === undefined ? [] : extraSets(exercise, planExercise?.sets);
  const target = exercise === undefined ? undefined : repTarget(exercise);
  const lastLine =
    last === undefined
      ? undefined
      : last.sets
          .filter((s) => s.done)
          .map((s) => (s.weightKg ? `${fmtLoad(s.weightKg, units)}×${s.reps ?? "—"}` : `${s.reps ?? "—"} reps`))
          .join(" · ");

  const nextLabel =
    exercise !== undefined && nextSetIndex(exercise) !== -1
      ? `${exercise.name} · set ${nextSetIndex(exercise) + 1}`
      : nextExercise !== undefined
        ? `${nextExercise.name}, or one more set`
        : "One more set, or finish";

  const restPanel = resting && (
    <section className="gym-rest" role="timer" aria-live={restOver ? "assertive" : "off"} data-over={restOver || undefined}>
      <p className="gym-eyebrow">{restOver ? "Rest over" : "Rest"}</p>
      <p className="gym-rest-clock">{restOver ? "Go" : formatClock(restLeft)}</p>
      <div className="gym-rest-bar">
        <span
          style={{
            transform: `scaleX(${Math.min(1, Math.max(0, 1 - restLeft / (draft.restTotal ?? DEFAULT_REST_SECONDS)))})`,
          }}
        />
      </div>
      <p className="gym-rest-next">Next: {nextLabel}</p>
      <div className="gym-rest-actions">
        {!restOver && (
          <>
            <button type="button" className="gym-btn" onClick={() => adjustRest(-15)}>
              −15 s
            </button>
            <button type="button" className="gym-btn" onClick={() => adjustRest(15)}>
              +15 s
            </button>
          </>
        )}
        <button type="button" className="gym-btn" data-primary onClick={skipRest}>
          {restOver ? "Let's go" : "Skip rest"}
        </button>
      </div>
    </section>
  );

  return createPortal(
    <div className="gym" role="region" aria-label={`Workout: ${workout.name}`}>
      <header className="gym-head">
        <button type="button" className="gym-icon-btn" onClick={backToApp} aria-label="Back to app — the workout keeps running">
          <Glyph d={BACK} />
        </button>
        <div className="gym-title">
          <span className="gym-eyebrow">{paused ? "Paused" : "Workout"}</span>
          <span className="gym-name">{workout.name.trim() === "" ? "Workout" : workout.name}</span>
        </div>
        <span className="gym-clock" aria-label={`Workout time ${formatClock(elapsed)}`}>
          {formatClock(elapsed)}
        </span>
        <button type="button" className="gym-icon-btn" onClick={pause} aria-label="Pause workout">
          <Glyph d={PAUSE} />
        </button>
        <button type="button" className="gym-text-btn" onClick={askEnd}>
          End
        </button>
      </header>

      <div className="gym-views" role="group" aria-label="View">
        <button type="button" aria-pressed={view === "focus"} onClick={() => setView("focus")}>
          One set at a time
        </button>
        <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
          All exercises
        </button>
      </div>

      {view === "list" ? (
        <div className="gym-scroll">
          {restPanel !== false && <div className="gym-rest-inline">{restPanel}</div>}
          <div className="field">
            <label htmlFor="workout-name">Workout name</label>
            <input
              id="workout-name"
              value={workout.name}
              maxLength={80}
              onChange={(e) => update((d) => ({ ...d, workout: { ...d.workout, name: e.target.value } }))}
            />
          </div>
          <WorkoutEditor
            workout={workout}
            onChange={(next) => update((d) => ({ ...d, workout: next }))}
            history={workouts}
            units={units}
            onSetDone={startRest}
            plan={plan}
          />
        </div>
      ) : resting ? (
        <div className="gym-main">{restPanel}</div>
      ) : exercise === undefined ? (
        <div className="gym-main gym-empty">
          <p className="gym-name-big">No exercises yet</p>
          <p className="gym-meta">Add the lifts you're doing, then come back to log them one set at a time.</p>
          <button type="button" className="gym-btn" data-primary onClick={() => setView("list")}>
            Add exercises
          </button>
        </div>
      ) : (
        <div className="gym-main">
          <div className="gym-ex-head">
            <p className="gym-eyebrow">
              {si === -1 ? `All ${exercise.sets.length} sets done` : `Set ${si + 1} of ${exercise.sets.length}`}
              {extra[si] === true ? " · extra" : ""}
            </p>
            <h2 className="gym-name-big">
              {exercise.name}{" "}
              <NotesButton
                title={exercise.name}
                notes={planExercise?.notes}
              />
            </h2>
            <p className="gym-meta">
              {target !== undefined && <span>Target {target} reps</span>}
              {lastLine !== undefined && <span>Last time {lastLine}</span>}
            </p>
            <HowToButton name={exercise.name} labeled />
          </div>

          <div className="gym-pips">
            <button type="button" className="gym-exnav" onClick={() => setSheet("exercises")}>
              {ei + 1}/{workout.exercises.length}
            </button>
            <div className="gym-pip-row" aria-label={`${exercise.sets.filter((s) => s.done).length} of ${exercise.sets.length} sets done`}>
              {exercise.sets.map((s, i) => (
                <span
                  key={s.id}
                  className="gym-pip"
                  data-done={s.done || undefined}
                  data-current={i === si || undefined}
                  data-extra={extra[i] || undefined}
                />
              ))}
            </div>
            <button
              type="button"
              className="gym-add"
              onClick={oneMore}
              disabled={exercise.sets.length >= MAX_SETS}
            >
              + Add set
            </button>
          </div>

          {si !== -1 && (
            <div className="gym-steppers">
              <div className="gym-stepper">
                <button type="button" aria-label={`Less weight, ${step} ${mass}`} onClick={() => nudgeWeight(-step)}>
                  −
                </button>
                <div>
                  <NumberField
                    className="gym-number"
                    ariaLabel={`Weight in ${mass}`}
                    value={shownWeight}
                    max={Math.floor(massOut(MAX_LOAD_KG, units))}
                    placeholder="0"
                    onChange={setWeight}
                  />
                  <span className="gym-unit">{mass}</span>
                </div>
                <button type="button" aria-label={`More weight, ${step} ${mass}`} onClick={() => nudgeWeight(step)}>
                  +
                </button>
              </div>
              <div className="gym-stepper">
                <button type="button" aria-label="One rep fewer" onClick={() => nudgeReps(-1)}>
                  −
                </button>
                <div>
                  <NumberField
                    className="gym-number"
                    integer
                    ariaLabel="Reps"
                    value={values.reps}
                    max={999}
                    placeholder="0"
                    onChange={setReps}
                  />
                  <span className="gym-unit">reps</span>
                </div>
                <button type="button" aria-label="One rep more" onClick={() => nudgeReps(1)}>
                  +
                </button>
              </div>
            </div>
          )}

          <div className="gym-actions">
            {si !== -1 ? (
              <button
                type="button"
                className="gym-btn gym-big"
                data-primary
                onClick={setDone}
                disabled={values.reps === undefined || values.reps <= 0}
              >
                <Glyph d={CHECK} size={28} />
                Set done
              </button>
            ) : (
              <div className="gym-split">
                <button type="button" className="gym-btn gym-big" onClick={oneMore} disabled={exercise.sets.length >= MAX_SETS}>
                  + One more set
                </button>
                <button
                  type="button"
                  className="gym-btn gym-big"
                  data-primary
                  onClick={() => (isLast ? askEnd() : focus(ei + 1))}
                >
                  {isLast ? "Finish workout" : "Next exercise"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <MusicBar returnTo="/training/workout" />

      {paused && (
        <div className="gym-paused" role="dialog" aria-label="Workout paused">
          <p className="gym-eyebrow">Paused</p>
          <p className="gym-paused-clock">{formatClock(elapsed)}</p>
          <p className="gym-meta">
            {setsDone} of {setsTotal} sets · {fmtLoad(volume, units)} {mass}
          </p>
          <p className="gym-meta">The workout clock and rest timer are stopped. Your sets are kept.</p>
          <div className="gym-paused-actions">
            <button type="button" className="gym-btn gym-big" data-primary onClick={resume}>
              <Glyph d={PLAY} size={26} />
              Resume
            </button>
            <div className="gym-split">
              <button type="button" className="gym-btn" onClick={backToApp}>
                Back to app
              </button>
              <button type="button" className="gym-btn" onClick={askEnd}>
                End workout
              </button>
            </div>
          </div>
        </div>
      )}

      {sheet === "exercises" && (
        <Modal eyebrow={workout.name} title="Exercises" onClose={() => setSheet(null)}>
          <div className="quick-grid">
            {workout.exercises.map((e, i) => (
              <button
                key={e.id}
                type="button"
                className="quick-item gym-ex-row"
                aria-current={i === ei ? "step" : undefined}
                onClick={() => {
                  focus(i);
                  setView("focus");
                  setSheet(null);
                }}
              >
                <span className="quick-icon">{i + 1}</span>
                <span style={{ flex: 1 }}>
                  <span className="quick-title">{e.name}</span>
                  <span className="quick-sub">
                    {e.sets.filter((s) => s.done).length} of {e.sets.length} sets done
                  </span>
                </span>
              </button>
            ))}
            <button
              type="button"
              className="btn"
              data-variant="quiet"
              onClick={() => {
                setView("list");
                setSheet(null);
              }}
            >
              Add or change exercises
            </button>
          </div>
        </Modal>
      )}

      {sheet === "end" && (
        <Modal eyebrow="End workout" title={workout.name.trim() === "" ? "Workout" : workout.name.trim()} onClose={() => setSheet(null)}>
          <div className="stack" style={{ gap: 14 }}>
            <dl className="entry-stats session-stats">
              <div>
                <dt>Time</dt>
                <dd>{formatClock(elapsed)}</dd>
              </div>
              <div>
                <dt>Sets</dt>
                <dd>
                  {setsDone}
                  <span className="stat-unit">/ {setsTotal}</span>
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
            {setsTotal > setsDone && (
              <p className="chart-note" style={{ margin: 0 }}>
                {setsTotal - setsDone} planned {setsTotal - setsDone === 1 ? "set wasn't" : "sets weren't"} done; they're
                left out of the log.
              </p>
            )}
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
            <div className="field">
              <label htmlFor="workout-notes">Notes</label>
              <textarea
                id="workout-notes"
                placeholder="How it went, what to change next time…"
                value={workout.notes ?? ""}
                maxLength={2000}
                onChange={(e) =>
                  update((d) => {
                    const { notes: _n, ...rest } = d.workout;
                    return { ...d, workout: e.target.value === "" ? rest : { ...rest, notes: e.target.value } };
                  })
                }
              />
            </div>
            {error !== null && (
              <p className="notice" data-tone="error" role="alert">
                {error}
              </p>
            )}
            <div className="row">
              <button type="button" className="btn" onClick={() => void save()}>
                Save workout
              </button>
              <button type="button" className="btn" data-variant="quiet" onClick={() => setSheet(null)}>
                Keep going
              </button>
              <button type="button" className="btn" data-variant="quiet" onClick={() => setSheet("discard")}>
                Discard
              </button>
            </div>
            {plan !== undefined && (
              <p className="chart-note" style={{ margin: 0 }}>
                From the plan “{plan.name}” <NotesButton title={plan.name} notes={plan.notes} items={planNoteItems(plan)} />
              </p>
            )}
          </div>
        </Modal>
      )}

      {sheet === "discard" && (
        <ConfirmDialog
          eyebrow="Discard workout"
          title="Discard this workout?"
          confirmLabel="Yes, discard it"
          tone="danger"
          onConfirm={() => {
            setSheet(null);
            setDraft(null);
          }}
          onCancel={() => setSheet("end")}
        >
          Nothing from it has been saved, so every set you entered goes with it.
        </ConfirmDialog>
      )}
    </div>,
    document.body,
  );
}
