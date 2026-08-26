import { type ReactNode, useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import type { Sex } from "@shapeshift/core";
import {
  ArmDiagram,
  CalfDiagram,
  ChestDiagram,
  HipDiagram,
  NeckDiagram,
  ShouldersDiagram,
  ThighDiagram,
  WaistNarrowestDiagram,
  WaistNavelDiagram,
} from "./measurementDiagrams.js";
import { usePopover } from "./usePopover.js";

export type MeasurementSite =
  | "weight"
  | "neck"
  | "waist"
  | "hip"
  | "chest"
  | "shoulders"
  | "arm"
  | "thigh"
  | "calf";

interface Hint {
  title: string;
  steps: string[];
  diagram?: ReactNode;
  legend?: string;
}

/**
 * How to measure each site.
 *
 * These follow the protocols the equations were validated against: the US Navy
 * circumference method for neck, waist and hip, and the standard ACSM
 * circumference sites for the rest. Measuring somewhere else does not just add
 * noise -- it produces a number the equation was never fitted for.
 *
 * @see https://www.omnicalculator.com/health/navy-body-fat
 * @see https://www.measurement-toolkit.org/anthropometry/objective-methods/simple-measures-circumference
 */
function hintFor(site: MeasurementSite, sex: Sex): Hint {
  switch (site) {
    case "weight":
      return {
        title: "Weighing yourself",
        steps: [
          "Same scale, same time of day — first thing in the morning is the most consistent.",
          "After the toilet, before eating or drinking.",
          "Day-to-day swings of a kilo or two are water, not fat. The trend is the signal.",
        ],
      };

    case "neck":
      return {
        title: "Neck",
        diagram: <NeckDiagram />,
        steps: [
          "Just below the larynx (Adam's apple).",
          "Let the tape slope slightly downward at the front — don't flare it out over your shoulders.",
          "Shoulders relaxed, don't tense your neck.",
        ],
      };

    case "waist":
      // The Navy protocol genuinely differs here, and the equation was fitted to
      // each site separately -- using the wrong one biases the result.
      return sex === "female"
        ? {
            title: "Waist",
            diagram: <WaistNarrowestDiagram />,
            steps: [
              "At the narrowest part of your abdomen — usually a little above the navel.",
              "Keep the tape horizontal all the way round.",
              "Breathe out normally and read it then. Don't suck in.",
            ],
          }
        : {
            title: "Waist",
            diagram: <WaistNavelDiagram />,
            steps: [
              "Horizontally at the level of your navel.",
              "Keep the tape level all the way round, parallel to the floor.",
              "Breathe out normally and read it then. Don't suck in.",
            ],
          };

    case "hip":
      return {
        title: "Hip",
        diagram: <HipDiagram />,
        steps: [
          "Around the widest part of your buttocks.",
          "Feet together, tape horizontal.",
        ],
      };

    case "chest":
      return {
        title: "Chest",
        diagram: <ChestDiagram />,
        steps: [
          "Around the fullest part of your chest, level with the nipples.",
          "Arms relaxed at your sides, tape horizontal.",
          "Read at the end of a normal breath out.",
        ],
      };

    case "shoulders":
      return {
        title: "Shoulders",
        diagram: <ShouldersDiagram />,
        steps: [
          "Around the widest point of your shoulders, over the deltoids.",
          "Stand upright with arms hanging relaxed.",
        ],
      };

    case "arm":
      return {
        title: "Arm",
        diagram: <ArmDiagram />,
        legend: "A — tip of the shoulder · B — point of the elbow",
        steps: [
          "Halfway between the tip of your shoulder and the point of your elbow.",
          "Arm hanging relaxed at your side, not flexed.",
          "Mark the midpoint once and use the same spot every time.",
        ],
      };

    case "thigh":
      return {
        title: "Thigh",
        diagram: <ThighDiagram />,
        legend: "A — crease of the hip · B — top of the kneecap",
        steps: [
          "Halfway between your hip crease and the top of your kneecap.",
          "Stand with weight evenly on both feet, muscles relaxed.",
          "Keep the tape at a right angle to the leg.",
        ],
      };

    case "calf":
      return {
        title: "Calf",
        diagram: <CalfDiagram />,
        steps: [
          "Around the widest part, between knee and ankle.",
          "Stand with weight evenly on both feet.",
        ],
      };
  }
}

/** Advice that applies to every circumference, said once rather than nine times. */
const UNIVERSAL = "Snug against the skin but not squeezing it. Measure twice and take the average.";

/**
 * An info button beside a field label that reveals how to measure that site.
 *
 * Opens on hover for mouse users and on click for touch and keyboard, which is
 * why it is a real button: hover alone would leave the hint unreachable for
 * anyone not using a mouse.
 */
export function MeasurementHint({ site, sex }: { site: MeasurementSite; sex: Sex }) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<"above" | "below">("above");
  const rootRef = useRef<HTMLSpanElement>(null);
  const popRef = useRef<HTMLSpanElement>(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  usePopover(rootRef, open, close);

  /*
   * Put the panel wherever it actually fits.
   *
   * A fixed side is wrong somewhere on every screen: above clips for fields near
   * the top of the viewport, below clips for the last row. Measuring the real
   * gap and the real panel height is the only version that holds for every field
   * at every scroll position and window size.
   */
  useLayoutEffect(() => {
    if (!open) return;
    const anchor = rootRef.current?.getBoundingClientRect();
    const height = popRef.current?.offsetHeight ?? 0;
    if (anchor === undefined) return;
    const fitsAbove = anchor.top >= height + 16;
    setPlacement(fitsAbove ? "above" : "below");
  }, [open]);

  const hint = hintFor(site, sex);

  return (
    <span
      className="hint-anchor"
      ref={rootRef}
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="hint-btn"
        aria-label={`How to measure: ${hint.title}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="6.4" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 7v4.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="8" cy="4.9" r="0.95" fill="currentColor" />
        </svg>
      </button>

      {open && (
        <span className="hint-pop" id={id} role="tooltip" ref={popRef} data-placement={placement}>
          <span className="hint-pop-title">{hint.title}</span>
          {hint.diagram !== undefined && <span className="hint-pop-figure">{hint.diagram}</span>}
          {hint.legend !== undefined && <span className="hint-pop-legend">{hint.legend}</span>}
          <ul className="hint-pop-steps">
            {hint.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
          {site !== "weight" && <span className="hint-pop-note">{UNIVERSAL}</span>}
        </span>
      )}
    </span>
  );
}
