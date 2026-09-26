import { useData } from "../data.js";
import { useAction } from "../lib/useAction.js";
import type { TrainingPlan } from "../storage/types.js";
import { ConfirmDialog } from "./ConfirmDialog.js";

/**
 * Asks before removing a plan, wherever the plan is listed.
 *
 * The reassurance in the body matters: people hesitate to delete a plan they
 * have trained from, and nothing they logged depends on it.
 */
export function RemovePlanDialog({ plan, onClose }: { plan: TrainingPlan; onClose: () => void }) {
  const { deletePlan } = useData();
  const remove = useAction();

  return (
    <ConfirmDialog
      eyebrow="Remove plan"
      title={`Remove “${plan.name}”?`}
      confirmLabel="Yes, remove it"
      pendingLabel="Removing…"
      pending={remove.pending}
      tone="danger"
      onConfirm={() => void remove.run(() => deletePlan(plan.id)).then((ok) => ok && onClose())}
      onCancel={onClose}
    >
      Workouts you already logged from it are kept — each one carries its own copy of what you did.
      {remove.error !== null && (
        <span className="notice" data-tone="error" role="alert" style={{ display: "block", marginTop: 10 }}>
          {remove.error}
        </span>
      )}
    </ConfirmDialog>
  );
}
