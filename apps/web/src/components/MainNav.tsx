import { useCallback, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import { usePopover } from "./usePopover.js";

/** One list, rendered two ways — the bar and the menu can never drift apart. */
export const NAV_LINKS: ReadonlyArray<{ to: string; label: string; end?: boolean }> = [
  { to: "/", label: "Dashboard", end: true },
  { to: "/progress", label: "Progress" },
  { to: "/nutrition", label: "Nutrition" },
  { to: "/phases", label: "Phases" },
  { to: "/training", label: "Training" },
  { to: "/log", label: "Log" },
  { to: "/history", label: "History" },
];

/** The inline bar. CSS hides it below the breakpoint. */
export function MainNav() {
  return (
    <nav className="nav">
      {NAV_LINKS.map(({ to, label, end }) => (
        <NavLink key={to} to={to} end={end === true}>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

/**
 * The same links behind a button, for narrow screens.
 *
 * Below the breakpoint the bar would either wrap onto a second row or scroll
 * sideways, and a horizontally scrolling nav hides destinations with nothing to
 * indicate they exist. A menu shows all five at once and keeps the bar one row.
 */
export function NavMenu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  usePopover(rootRef, open, close);

  return (
    <div className="nav-menu" ref={rootRef}>
      <button
        type="button"
        className="nav-toggle"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={open ? "Close menu" : "Open menu"}
      >
        {/* Three rules, drawn like the tape's gradations rather than plain bars. */}
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" aria-hidden="true">
          <path
            d="M3 6h14M3 10h14M3 14h14"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </button>

      {open && (
        <div className="nav-menu-panel" role="menu">
          {NAV_LINKS.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end === true}
              role="menuitem"
              className="nav-menu-item"
              onClick={close}
            >
              {label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}
