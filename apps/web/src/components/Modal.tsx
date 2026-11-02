import { type ReactNode, useEffect, useRef } from "react";

/** A modal in the app's own style, as `ConfirmDialog` and `FoodPicker` draw theirs. */
export function Modal({ eyebrow, title, onClose, children }: { eyebrow: string; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el !== null && !el.open) el.showModal();
    // showModal() focuses the close button, which beats React's autoFocus.
    el?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    el.addEventListener("cancel", onCancel);
    return () => el.removeEventListener("cancel", onCancel);
  }, [onClose]);

  return (
    <dialog className="modal picker-modal" ref={ref} aria-labelledby="modal-title">
      <div className="tape" />
      <div className="modal-body stack picker-body" style={{ gap: 14 }}>
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2 id="modal-title" className="chart-title">
            {title}
          </h2>
        </div>
        <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
        {children}
      </div>
    </dialog>
  );
}
