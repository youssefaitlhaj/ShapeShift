import { NavLink } from "react-router-dom";
import { useActiveTabInView } from "../lib/useActiveTabInView.js";

const LINKS: ReadonlyArray<{ to: string; label: string; end?: boolean }> = [
  { to: "/nutrition", label: "Targets", end: true },
  { to: "/nutrition/log", label: "Food log" },
  { to: "/nutrition/drinks", label: "Drinks" },
  { to: "/nutrition/supplements", label: "Supplements" },
  { to: "/nutrition/my-meals", label: "My meals" },
  { to: "/nutrition/diets", label: "Diets" },
];

/** The nutrition section's own tabs, drawn like the training section's. */
export function NutritionNav() {
  const ref = useActiveTabInView<HTMLElement>();
  return (
    <nav ref={ref} className="subnav" aria-label="Nutrition">
      {LINKS.map(({ to, label, end }) => (
        <NavLink key={to} to={to} end={end === true}>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
