import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { DEMO_THEME_KEY, isDemo } from "./demo/mode.js";

export type ThemeChoice = "system" | "light" | "dark";
type Resolved = "light" | "dark";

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

function readChoice(): ThemeChoice {
  const stored = window.localStorage.getItem(storageKey());
  return stored === "light" || stored === "dark" ? stored : "system";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>(readChoice);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const resolved: Resolved = choice === "system" ? (systemDark ? "dark" : "light") : choice;

  useEffect(() => {
    // "system" leaves the attribute off so the media query in CSS governs.
    if (choice === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", choice);
  }, [choice]);

  const setChoice = useCallback((next: ThemeChoice) => {
    setChoiceState(next);
    if (next === "system") window.localStorage.removeItem(storageKey());
    else window.localStorage.setItem(storageKey(), next);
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
