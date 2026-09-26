import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TrainingPlan, Workout } from "../storage/types.js";

export interface NoteItem {
  /** What the note belongs to: an exercise name. */
  label: string;
  note: string;
}

/**
 * A small note icon that opens the notes in a centred window.
 *
 * Notes were only readable in edit mode, which is exactly where nobody is
 * standing between sets. This puts them one tap away wherever the plan or
 * workout is listed, without spending a line of every row on them.
 *
 * Renders nothing when there is nothing to read, so the icon itself says
 * "there are notes here".
 */
export function NotesButton({
  title,
  notes,
  items = [],
}: {
  /** Heading of the window: the plan or workout name. */
  title: string;
  notes?: string | undefined;
  items?: NoteItem[] | undefined;
}) {
  const [open, setOpen] = useState(false);
  const general = notes?.trim() ?? "";
  const listed = items.filter((i) => i.note.trim() !== "");
  if (general === "" && listed.length === 0) return null;

  return (
    <>
      <button
        type="button"
        className="note-btn"
        aria-label={`Show notes for ${title}`}
        aria-haspopup="dialog"
        data-tip="Click to show the notes"
        onClick={(e) => {
          // Rows that hold this icon may be links or clickable themselves.
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
          <path
            d="M3.5 2.5h6l3 3v8h-9z M9.5 2.5v3h3 M5.5 8.5h5 M5.5 11h3.5"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {/*
       * Portalled to <body>: the icon sits inside headings and captions, and
       * the window would otherwise inherit their uppercase mono type -- and a
       * dialog inside a <p> isn't valid HTML.
       */}
      {open &&
        createPortal(
          <NotesDialog title={title} notes={general} items={listed} onClose={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}

function NotesDialog({
  title,
  notes,
  items,
  onClose,
}: {
  title: string;
  notes: string;
  items: NoteItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  // showModal() centres the window in the top layer, traps focus and makes the
  // page behind inert -- the same platform behaviour ConfirmDialog relies on.
  useEffect(() => {
    const el = ref.current;
    if (el !== null && !el.open) el.showModal();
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
    <dialog
      className="modal notes-modal"
      ref={ref}
      aria-labelledby={headingId}
      // A tap on the dimmed backdrop lands on the dialog element itself.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tape"></div>
      <button type="button" className="modal-close" aria-label="Close notes" onClick={onClose}>
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <div className="modal-body stack notes-body" style={{ gap: 14 }}>
        <div style={{ paddingRight: 36 }}>
          <p className="eyebrow">Notes</p>
          <h2 id={headingId} className="chart-title">
            {title}
          </h2>
        </div>
        {notes !== "" && <p className="notes-text">{notes}</p>}
        {items.length > 0 && (
          <dl className="notes-list">
            {items.map((item, i) => (
              <div key={i}>
                <dt>{item.label}</dt>
                <dd>{item.note}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </dialog>
  );
}

/** A plan's per-exercise cues, ready for NotesButton. */
export function planNoteItems(plan: TrainingPlan): NoteItem[] {
  return plan.exercises.flatMap((e) => (e.notes === undefined ? [] : [{ label: e.name, note: e.notes }]));
}

/** A logged workout's per-exercise notes. */
export function workoutNoteItems(workout: Workout): NoteItem[] {
  return workout.exercises.flatMap((e) => (e.notes === undefined ? [] : [{ label: e.name, note: e.notes }]));
}
