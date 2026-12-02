import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { DEMO_THEME_KEY, isDemo } from "./demo/mode.js";

/**
 * The six themes. Four dark, two light; each is a ground and one accent.
 *
 * `ground` is the page colour, used for the browser's own chrome (the status
 * bar on a phone) so it never shows a strip of the wrong colour.
 */
export const THEMES = [
  { id: "iron", name: "Iron", mode: "dark", ground: "#121314", accent: "#ff6a1a", desc: "Charcoal and safety orange" },
  { id: "volt", name: "Volt", mode: "dark", ground: "#0a0b0a", accent: "#c6ff2e", desc: "Black and electric lime" },
  { id: "bronze", name: "Bronze", mode: "dark", ground: "#17181b", accent: "#c9b489", desc: "Graphite and plate metal" },
  { id: "turf", name: "Turf", mode: "dark", ground: "#0e1913", accent: "#f4d03f", desc: "Field green and lane yellow" },
  { id: "chalk", name: "Chalk", mode: "light", ground: "#f3f1ec", accent: "#d62d20", desc: "Chalk white and plate red" },
  { id: "track", name: "Track", mode: "light", ground: "#f7f2ec", accent: "#b8441f", desc: "Warm paper and clay" },
] as const;

export type ThemeChoice = (typeof THEMES)[number]["id"];
type Resolved = "light" | "dark";

const DEFAULT_THEME: ThemeChoice = "iron";

/**
 * Series colours, mirrored from styles.css.
 *
 * Recharts writes stroke/fill as real values rather than through a stylesheet,
 * so the chart needs the resolved hex rather than a CSS custom property. These
 * are the first three slots of the validated categorical palette: all-pairs CVD
 * and normal-vision separation pass in both modes.
 */
const PALETTE = {
  light: {
    weight: "#2a78d6",
    lean: "#1baf7a",
    fat: "#eb6834",
    grid: "#d7dedb",
    axis: "#808c88",
    /*
     * The full eight-slot categorical order, for the per-body-part chart.
     * Line charts are judged on adjacent pairs, where all eight clear the CVD
     * and normal-vision floors. Assigned in this fixed order and never cycled,
     * so a body part keeps its colour as others are added or removed.
     */
    categorical: [
      "#2a78d6",
      "#eb6834",
      "#1baf7a",
      "#eda100",
      "#e87ba4",
      "#008300",
      "#4a3aa7",
      "#e34948",
    ],
  },
  dark: {
    weight: "#3987e5",
    lean: "#199e70",
    fat: "#d95926",
    grid: "#2b3331",
    axis: "#79847f",
    categorical: [
      "#3987e5",
      "#d95926",
      "#199e70",
      "#c98500",
      "#d55181",
      "#008300",
      "#9085e9",
      "#e66767",
    ],
  },
} as const;

export type Palette = (typeof PALETTE)[Resolved];

interface ThemeContextValue {
  choice: ThemeChoice;
  resolved: Resolved;
  palette: Palette;
  setChoice(choice: ThemeChoice): void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
/** The demo keeps its own, so a visitor's choice never reaches a real user. */
function storageKey(): string {
  return isDemo() ? DEMO_THEME_KEY : "shapeshift.theme.v1";
}

/** Reads the stored theme. The old light/dark choices map to their nearest theme. */
export function readChoice(): ThemeChoice {
  const stored = window.localStorage.getItem(storageKey());
  if (stored === "light") return "chalk";
  if (stored === "dark") return "bronze";
  return THEMES.find((t) => t.id === stored)?.id ?? DEFAULT_THEME;
}

function apply(choice: ThemeChoice): void {
  document.documentElement.setAttribute("data-theme", choice);
  const ground = THEMES.find((t) => t.id === choice)?.ground;
  if (ground !== undefined) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", ground);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Applied before the first render so the page never paints in the wrong theme.
  const [choice, setChoiceState] = useState<ThemeChoice>(() => {
    const initial = readChoice();
    apply(initial);
    return initial;
  });

  const resolved: Resolved = THEMES.find((t) => t.id === choice)?.mode ?? "dark";

  useEffect(() => apply(choice), [choice]);

  const setChoice = useCallback((next: ThemeChoice) => {
    setChoiceState(next);
    window.localStorage.setItem(storageKey(), next);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ choice, resolved, palette: PALETTE[resolved], setChoice }),
    [choice, resolved, setChoice],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (ctx === null) throw new Error("useTheme must be used inside a ThemeProvider");
  return ctx;
}
