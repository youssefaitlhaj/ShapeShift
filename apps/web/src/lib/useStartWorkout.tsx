import { type ReactNode, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import type { Workout } from "../storage/types.js";
import { useWorkoutDraft } from "./useWorkoutDraft.js";

/**
 * Starting a workout from anywhere: a plan, a past session, or nothing.
 *
 * There is only ever one session in progress. Starting another while one is
 * open asks first, because silently replacing it would throw away sets that
 * may not be written down anywhere else.
 */
export function useStartWorkout(): { start: (workout: Workout) => void; dialog: ReactNode } {
  const { draft, setDraft } = useWorkoutDraft();
  const navigate = useNavigate();
  const [pending, setPending] = useState<Workout | null>(null);

  function begin(workout: Workout) {
    setDraft({ workout, startedAt: new Date().toISOString() });
    navigate("/training/workout");
  }

  function start(workout: Workout) {
    if (draft !== null) setPending(workout);
    else begin(workout);
  }

  const dialog =
    pending === null || draft === null ? null : (
      <ConfirmDialog
        eyebrow="Workout in progress"
        title={`Discard “${draft.workout.name}” and start “${pending.name}”?`}
        confirmLabel="Discard and start"
        tone="danger"
        onConfirm={() => {
          const next = pending;
          setPending(null);
          begin(next);
        }}
        onCancel={() => setPending(null)}
      >
        The workout you have open hasn't been finished, so nothing in it is saved yet. Finish it
        first if you want to keep it.
      </ConfirmDialog>
    );

  return { start, dialog };
}
