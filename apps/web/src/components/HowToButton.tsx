import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { type ExerciseDemo, demoPhoto, useExerciseDemo } from "../lib/exerciseDemos.js";
import { Modal } from "./Modal.js";

/**
 * Opens how to do an exercise. Renders nothing for exercises without a demo,
 * like NotesButton without notes.
 *
 * `labeled` is the big "How to" pill for gym mode, where a 26px icon in a
 * heading is too easy to miss mid-set; elsewhere it is the small icon.
 */
export function HowToButton({ name, labeled = false }: { name: string; labeled?: boolean }) {
  const demo = useExerciseDemo(name);
  const [open, setOpen] = useState(false);
  if (demo === undefined) return null;

  return (
    <>
      <button
        type="button"
        className={labeled ? "howto-pill" : "note-btn"}
        aria-label={labeled ? undefined : `How to do ${name}`}
        aria-haspopup="dialog"
        data-tip={labeled ? undefined : "How to do it"}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <PlayIcon />
        {labeled && "How to"}
      </button>
      {open && <HowToDialog name={name} onClose={() => setOpen(false)} />}
    </>
  );
}

export function PlayIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3" />
      <path d="M6.8 5.6v4.8L10.4 8z" fill="currentColor" />
    </svg>
  );
}

/** The demo window. Portalled: callers sit inside uppercase headings and dropdowns. */
export function HowToDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const demo = useExerciseDemo(name);
  if (demo === undefined) return null;
  return createPortal(
    <Modal eyebrow="How to" title={name} onClose={onClose}>
      <Demo demo={demo} name={name} />
    </Modal>,
    document.body,
  );
}

function Demo({ demo, name }: { demo: ExerciseDemo; name: string }) {
  const [frame, setFrame] = useState<0 | 1>(0);
  // Swapping photos is motion: start paused for people who asked for less of it.
  const [playing, setPlaying] = useState(() => !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setFrame((f) => (f === 0 ? 1 : 0)), 900);
    return () => window.clearInterval(timer);
  }, [playing]);

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="howto-stage">
        <img src={demoPhoto(demo, 0)} alt={`${name}, start position`} data-shown={frame === 0 || undefined} />
        <img src={demoPhoto(demo, 1)} alt={`${name}, end position`} data-shown={frame === 1 || undefined} />
        <span className="howto-phase" aria-hidden="true">
          {frame === 0 ? "Start" : "End"}
        </span>
        <button
          type="button"
          className="howto-toggle"
          aria-label={playing ? "Pause the demo" : "Play the demo"}
          onClick={() => setPlaying((p) => !p)}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            {playing ? (
              <path d="M5.5 3.5v9M10.5 3.5v9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            ) : (
              <path d="M5 3v10l8-5z" fill="currentColor" />
            )}
          </svg>
        </button>
      </div>
      <ol className="howto-steps">
        {demo.steps.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
      <p className="howto-credit">Photos and steps: Free Exercise DB, public domain.</p>
    </div>
  );
}
