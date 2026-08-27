import { useCallback, useEffect, useRef, useState } from "react";
import { usePopover } from "./usePopover.js";

/**
 * A date field with a calendar we control.
 *
 * Like <select>, the picker on <input type="date"> is drawn by the browser and
 * cannot be styled. It also renders in the OS locale, so the same field showed
 * "dd.mm.yyyy" here and "mm/dd/yyyy" elsewhere.
 *
 * Values are ISO "YYYY-MM-DD" throughout, matching how dates are stored. All
 * arithmetic is done on the calendar fields directly rather than through a
 * Date's local timezone, so a date can never shift a day when the browser sits
 * near midnight in another zone.
 */

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function iso(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parse(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) return null;
  return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** Monday-first index of the 1st of the month. */
function leadingBlanks(year: number, month: number): number {
  return (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
}

function todayIso(): string {
  const now = new Date();
  return iso(now.getFullYear(), now.getMonth(), now.getDate());
}

type View = "day" | "month" | "year";

/** Years are paged a dozen at a time, matching the month grid's shape. */
const YEAR_PAGE = 12;

export function DateField({
  id,
  value,
  onChange,
  max,
  min,
  ariaLabel,
}: {
  id?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  max?: string | undefined;
  min?: string | undefined;
  ariaLabel?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<View>("day");
  const rootRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  usePopover(rootRef, open, close);

  const selected = parse(value);
  const today = parse(todayIso())!;
  const [view, setView] = useState(() => ({
    year: (selected ?? today).year,
    month: (selected ?? today).month,
  }));

  // Jump the calendar to the selected date whenever it is opened.
  useEffect(() => {
    if (!open) return;
    setMode("day");
    const base = parse(value) ?? today;
    setView({ year: base.year, month: base.month });
    // `today` is derived per render; only the open/value transition matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value]);

  function disabled(day: string): boolean {
    // String comparison is exact for ISO dates and needs no Date objects.
    if (max !== undefined && day > max) return true;
    if (min !== undefined && day < min) return true;
    return false;
  }

  function step(delta: number) {
    if (mode === "day") {
      setView(({ year, month }) => {
        const next = month + delta;
        if (next < 0) return { year: year - 1, month: 11 };
        if (next > 11) return { year: year + 1, month: 0 };
        return { year, month: next };
      });
    } else if (mode === "month") {
      setView((v) => ({ ...v, year: v.year + delta }));
    } else {
      setView((v) => ({ ...v, year: v.year + delta * YEAR_PAGE }));
    }
  }

  /*
   * Year range comes from min/max when given, so a birth-date field offers a
   * lifetime and an entry-date field offers the years it could plausibly be --
   * rather than one arbitrary window for both. Newest first: the year you want
   * is far more often recent.
   */
  const maxYear = max === undefined ? today.year : parse(max)!.year;
  const minYear = min === undefined ? maxYear - 120 : parse(min)!.year;
  
  // The visible dozen, aligned so the year in view always appears on its page.
  const yearPageStart = view.year - ((view.year - minYear) % YEAR_PAGE);

  const total = daysInMonth(view.year, view.month);
  const blanks = leadingBlanks(view.year, view.month);

  return (
    <div className="datefield" ref={rootRef}>
      <button
        type="button"
        id={id}
        className="select-button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <span className="select-value">
          {selected === null ? (
            <span className="datefield-empty">Pick a date</span>
          ) : (
            `${String(selected.day).padStart(2, "0")} ${MONTHS[selected.month]?.slice(0, 3)} ${selected.year}`
          )}
        </span>
        <CalendarIcon />
      </button>

      {open && (
        <div className="calendar" role="dialog" aria-label={ariaLabel ?? "Choose a date"}>
          <div className="calendar-head">
            <button
              type="button"
              className="calendar-nav"
              onClick={() => step(-1)}
              aria-label={mode === "day" ? "Previous month" : mode === "month" ? "Previous year" : "Earlier years"}
            >
              <Arrow dir="left" />
            </button>

            {/*
             * The title is the control. Tapping it zooms out -- days to months,
             * months to years -- which is how you reach 1994 in three taps
             * instead of scrolling a list of a hundred and twenty options.
             */}
            <button
              type="button"
              className="calendar-title"
              onClick={() => setMode(mode === "day" ? "month" : mode === "month" ? "year" : "day")}
              aria-label={mode === "day" ? "Choose a month" : mode === "month" ? "Choose a year" : "Back to days"}
            >
              {mode === "day" && `${MONTHS[view.month]} ${view.year}`}
              {mode === "month" && view.year}
              {mode === "year" && `${yearPageStart} – ${yearPageStart + YEAR_PAGE - 1}`}
            </button>

            <button
              type="button"
              className="calendar-nav"
              onClick={() => step(1)}
              aria-label={mode === "day" ? "Next month" : mode === "month" ? "Next year" : "Later years"}
            >
              <Arrow dir="right" />
            </button>
          </div>

          {mode === "day" && (
          <div className="calendar-grid" role="grid">
            {WEEKDAYS.map((day) => (
              <span key={day} className="calendar-weekday" role="columnheader" aria-hidden="true">
                {day}
              </span>
            ))}
            {Array.from({ length: blanks }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {Array.from({ length: total }, (_, i) => {
              const day = i + 1;
              const dayIso = iso(view.year, view.month, day);
              const isOff = disabled(dayIso);
              return (
                <button
                  key={day}
                  type="button"
                  className="calendar-day"
                  disabled={isOff}
                  data-selected={dayIso === value}
                  data-today={dayIso === todayIso()}
                  aria-current={dayIso === todayIso() ? "date" : undefined}
                  onClick={() => {
                    onChange(dayIso);
                    setOpen(false);
                  }}
                >
                  {day}
                </button>
              );
            })}
          </div>
          )}

          {mode === "month" && (
            <div className="calendar-cells">
              {MONTHS.map((name, index) => (
                <button
                  key={name}
                  type="button"
                  className="calendar-cell"
                  data-selected={selected?.year === view.year && selected.month === index}
                  onClick={() => {
                    setView((v) => ({ ...v, month: index }));
                    setMode("day");
                  }}
                >
                  {name.slice(0, 3)}
                </button>
              ))}
            </div>
          )}

          {mode === "year" && (
            <div className="calendar-cells">
              {Array.from({ length: YEAR_PAGE }, (_, i) => yearPageStart + i).map((year) => (
                <button
                  key={year}
                  type="button"
                  className="calendar-cell"
                  disabled={year > maxYear || year < minYear}
                  data-selected={selected?.year === year}
                  onClick={() => {
                    setView((v) => ({ ...v, year }));
                    setMode("month");
                  }}
                >
                  {year}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true" style={{ flex: "none" }}>
      <rect x="2" y="3.2" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.4" />
      <path d="M2 6.6h12M5.4 1.8v2.6M10.6 1.8v2.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function Arrow({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <path
        d={dir === "left" ? "m10 3.5-4 4.5 4 4.5" : "m6 3.5 4 4.5-4 4.5"}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
