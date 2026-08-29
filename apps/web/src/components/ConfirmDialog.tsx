import { type ReactNode, useEffect, useRef } from "react";

/**
 * A modal that asks before doing something irreversible.
 *
 * Built on the native <dialog> element rather than a div: showModal() brings
 * focus trapping, inertness of the page behind it, and Escape handling from the
 * platform, all of which are easy to get subtly wrong by hand.
 *
 * The surface, rule and type are the app's own, and the tape rule runs across
 * the top -- a dialog here is a card that happens to sit above the page, not a
 * different visual language.
 */
export function ConfirmDialog({
  title,
  eyebrow,
  confirmLabel,
  pendingLabel,
  pending = false,
  tone = "default",
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  eyebrow: string;
  confirmLabel: string;
  pendingLabel?: string | undefined;
  pending?: boolean | undefined;
  /** "danger" marks the confirm button as destructive. */
  tone?: "default" | "danger" | undefined;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el !== null && !el.open) el.showModal();
  }, []);

  // Escape fires the dialog's own cancel event; route it through the same
  // handler as the Cancel button so there is one way to back out.
  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const onNativeCancel = (e: Event) => {
      e.preventDefault();
      if (!pending) onCancel();
    };
    el.addEventListener("cancel", onNativeCancel);
    return () => el.removeEventListener("cancel", onNativeCancel);
  }, [onCancel, pending]);

  return (
    <dialog className="modal" ref={ref} aria-labelledby="confirm-title">
      <div className="tape"></div>
      <div className="modal-body stack" style={{ gap: 14 }}>
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2 id="confirm-title" className="chart-title">
            {title}
          </h2>
        </div>

        <div className="chart-note">{children}</div>

        <div className="row spread">
          <button
            className="btn"
            type="button"
            data-tone={tone === "danger" ? "danger" : undefined}
            onClick={onConfirm}
            disabled={pending}
            autoFocus
          >
            {pending ? (pendingLabel ?? "Working…") : confirmLabel}
          </button>
          <button
            className="btn"
            data-variant="quiet"
            type="button"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </button>
        </div>
      </div>
    </dialog>
  );
}
