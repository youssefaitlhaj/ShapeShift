import { NavLink } from "react-router-dom";
import { useActiveTabInView } from "../lib/useActiveTabInView.js";

const LINKS: ReadonlyArray<{ to: string; label: string; end?: boolean }> = [
  { to: "/training", label: "Overview", end: true },
  { to: "/training/workout", label: "Workout" },
  { to: "/training/history", label: "History" },
  { to: "/training/exercises", label: "Exercises" },
];

/**
 * The training section's own tabs.
 *
 * One entry in the main bar keeps that bar one row on a laptop; the section's
 * four views live here instead, drawn like the segmented toggle so they read as
 * views of one thing rather than more places to go.
 */
export function TrainingNav({ live = false }: { live?: boolean }) {
  const ref = useActiveTabInView<HTMLElement>();
  return (
    <nav ref={ref} className="subnav" aria-label="Training">
      {LINKS.map(({ to, label, end }) => (
        <NavLink key={to} to={to} end={end === true}>
          {label}
          {to === "/training/workout" && live && <span className="live-dot" aria-label="in progress" />}
        </NavLink>
      ))}
    </nav>
  );
}
