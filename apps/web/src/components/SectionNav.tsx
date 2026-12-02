import { NavLink } from "react-router-dom";
import { useActiveTabInView } from "../lib/useActiveTabInView.js";

type Links = ReadonlyArray<{ to: string; label: string; end?: boolean }>;

export const TRAINING_LINKS: Links = [
  { to: "/training", label: "Overview", end: true },
  { to: "/training/workout", label: "Workout" },
  { to: "/training/history", label: "History" },
  { to: "/training/exercises", label: "Exercises" },
];

export const NUTRITION_LINKS: Links = [
  { to: "/nutrition", label: "Targets", end: true },
  { to: "/nutrition/log", label: "Food log" },
  { to: "/nutrition/drinks", label: "Drinks" },
  { to: "/nutrition/supplements", label: "Supplements" },
  { to: "/nutrition/my-meals", label: "My meals" },
  { to: "/nutrition/diets", label: "Diets" },
];

export const BODY_LINKS: Links = [
  { to: "/progress", label: "Progress" },
  { to: "/history", label: "History" },
  { to: "/phases", label: "Phases" },
];

/**
 * A section's own tabs, under its heading: the views of one place, drawn as a
 * segmented control so they read as views rather than more places to go.
 * `live` marks the link to the workout in progress.
 */
export function SectionNav({ label, links, live }: { label: string; links: Links; live?: string | undefined }) {
  const ref = useActiveTabInView<HTMLElement>();
  return (
    <nav ref={ref} className="subnav" aria-label={label}>
      {links.map(({ to, label: text, end }) => (
        <NavLink key={to} to={to} end={end === true}>
          {text}
          {to === live && <span className="live-dot" aria-label="in progress" />}
        </NavLink>
      ))}
    </nav>
  );
}
