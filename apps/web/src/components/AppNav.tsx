import { type ReactNode, useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useWorkoutDraft } from "../lib/useWorkoutDraft.js";
import { Modal } from "./Modal.js";

function Icon({ d }: { d: string }) {
  return (
    <svg className="tab-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** The four places. Body also owns the log, history and phases screens. */
const TABS: ReadonlyArray<{ to: string; label: string; icon: string; owns: (path: string) => boolean }> = [
  {
    to: "/",
    label: "Today",
    icon: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
    owns: (p) => p === "/",
  },
  {
    to: "/training",
    label: "Train",
    icon: "M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12",
    owns: (p) => p.startsWith("/training"),
  },
  {
    to: "/nutrition",
    label: "Fuel",
    icon: "M7 3v8a2 2 0 0 0 2 2h0v8M11 3v8M9 3v8M16 21V3c2.5 1.5 3.5 4 3.5 8H16",
    owns: (p) => p.startsWith("/nutrition"),
  },
  {
    to: "/progress",
    label: "Body",
    icon: "M4 19l5-6 4 3 7-9M4 4v15h16",
    owns: (p) => ["/progress", "/history", "/log", "/phases"].some((s) => p === s || p.startsWith(`${s}/`)),
  },
];

const PLUS = "M12 5v14M5 12h14";

/**
 * The app's main navigation, rendered twice from this one list: as the
 * sidebar on a wide screen and as the bottom tab bar on a phone. CSS shows
 * exactly one of them.
 */
export function AppNav({ onLog, variant }: { onLog: () => void; variant: "side" | "bar" }) {
  const { pathname } = useLocation();
  const { draft } = useWorkoutDraft();
  const live = draft !== null;

  const tab = (t: (typeof TABS)[number]) => (
    <Link key={t.to} to={t.to} className="tab" aria-current={t.owns(pathname) ? "page" : undefined}>
      <Icon d={t.icon} />
      <span className="tab-label">{t.label}</span>
      {t.to === "/training" && live && <span className="live-dot" aria-label="workout in progress" />}
    </Link>
  );

  const log = (
    <button key="log" type="button" className="tab tab-log" onClick={onLog} aria-label="Quick log">
      <Icon d={PLUS} />
      <span className="tab-label">Log</span>
    </button>
  );

  return (
    <nav className={`app-nav app-nav-${variant}`} aria-label="Main">
      {variant === "bar" ? [tab(TABS[0]!), tab(TABS[1]!), log, tab(TABS[2]!), tab(TABS[3]!)] : [...TABS.map(tab), log]}
    </nav>
  );
}

/**
 * The bottom tab bar. Portalled to <body>: pull-to-sync wraps the page in a
 * translated layer, and a transform on an ancestor would turn position:fixed
 * into position:absolute -- the bar would scroll away with the page.
 */
export function TabBar({ onLog }: { onLog: () => void }) {
  return createPortal(<AppNav variant="bar" onLog={onLog} />, document.body);
}

/** Everything the + button can log, one tap from any screen. */
export function QuickLog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { draft } = useWorkoutDraft();
  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  const item = (to: string, title: string, sub: string, icon: string): ReactNode => (
    <button key={to} type="button" className="quick-item" onClick={() => go(to)}>
      <span className="quick-icon">
        <Icon d={icon} />
      </span>
      <span>
        <span className="quick-title">{title}</span>
        <span className="quick-sub">{sub}</span>
      </span>
    </button>
  );

  return (
    <Modal eyebrow="Quick log" title="What are you logging?" onClose={onClose}>
      <div className="quick-grid">
        {item(
          "/training/workout",
          draft === null ? "Start workout" : "Resume workout",
          draft === null ? "From a plan or empty" : "Pick up where you left off",
          "M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12",
        )}
        {item("/nutrition/meals/new", "Meal", "Photo and what's on the plate", "M4 12h16M6 12a6 6 0 0 0 12 0M12 4v3")}
        {item("/log", "Weigh-in", "Weight and measurements", "M5 20h14l-2-12H7zM9 8a3 3 0 0 1 6 0")}
        {item("/nutrition/drinks", "Drink", "Water, coffee, shakes", "M7 3h10l-1.5 17h-7zM7.5 8h9")}
        {item("/nutrition/supplements", "Supplements", "Tick what you took", "M8 4h8v16H8zM8 11h8")}
      </div>
    </Modal>
  );
}

/** The quick-log sheet's open state, shared by the sidebar and the bar. */
export function useQuickLog(): { open: boolean; show: () => void; hide: () => void } {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  return { open, show, hide };
}
