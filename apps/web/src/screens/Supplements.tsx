import { useCallback, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BarcodeScanner } from "../components/BarcodeScanner.js";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { DateField } from "../components/DateField.js";
import { Modal } from "../components/Modal.js";
import { NumberField } from "../components/NumberField.js";
import { Spinner } from "../components/Spinner.js";
import { TimeField } from "../components/TimeField.js";
import { useData } from "../data.js";
import { type SupplementProduct, lookupSupplement, searchSupplementProducts } from "../lib/foods.js";
import { formatDate, shortDate } from "../lib/format.js";
import { addDays } from "../lib/nutrition.js";
import {
  EVERY_DAY,
  type DayState,
  type Dose,
  MAX_EVERY_DAYS,
  MEAL_LABELS,
  WEEK,
  adherence,
  describeEntry,
  describeWhen,
  dosesFor,
  entryFrom,
  logDose,
  nextDates,
  suggestTiming,
  supplementDays,
  supplementFromProduct,
  supplementWithCode,
  withInterval,
} from "../lib/supplements.js";
import { useClock } from "../lib/useClock.js";
import { useOnline } from "../lib/useOnline.js";
import type { MealTiming, PlanEntry, Supplement, SupplementLog } from "../storage/types.js";

const newId = () => crypto.randomUUID();

/** The record shown: two weeks, as a row of squares per supplement. */
const HISTORY_DAYS = 14;

/** Where a new time starts when nothing is suggested. */
const NEW_ENTRY = { time: "09:00", meal: "any" } as const;

/** Where "every few days" starts when it's first chosen: every other day. */
const FIRST_INTERVAL = 2;

/** "today", "tomorrow" or "Sun 15 Nov", for when a dose is next. */
function dueLabel(date: string, today: string): string {
  if (date === today) return "today";
  if (date === addDays(today, 1)) return "tomorrow";
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

/** An entry as the list shows it, with the next date when it runs every few days. */
function entrySummary(entry: PlanEntry, today: string): string {
  const described = describeEntry(entry);
  if (entry.everyDays === undefined) return described;
  const [next] = nextDates(entry, today, 1);
  return next === undefined ? described : `${described}, next ${dueLabel(next, today)}`;
}

type Editing = { kind: "new" } | { kind: "found"; supplement: Supplement } | { kind: "edit"; supplement: Supplement };

const STATE_LABEL: Record<DayState, string> = {
  taken: "taken",
  partial: "partly taken",
  missed: "not taken",
  pending: "still open",
  off: "not planned",
};

/**
 * What you take and when, the record of which days you took it, and the place
 * to undo a mistaken tap or tick a day you forgot to log.
 *
 * The everyday tap happens on the Dashboard; this is everything behind it.
 */
export function Supplements() {
  const { supplements, supplementLogs, saveSupplement, deleteSupplement, saveSupplementLog, deleteSupplementLog } = useData();
  const [params, setParams] = useSearchParams();
  const now = useClock();
  const today = now.date;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") ?? "") && params.get("date")! <= today ? params.get("date")! : today;
  const [editing, setEditing] = useState<Editing | null>(null);
  const [finding, setFinding] = useState(false);
  const [forget, setForget] = useState<Supplement | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setDate = (next: string) => {
    const nextParams = new URLSearchParams(params);
    if (next === today) nextParams.delete("date");
    else nextParams.set("date", next);
    setParams(nextParams, { replace: true });
  };

  const doses = dosesFor(supplements, supplementLogs, date, now);
  const tracked = supplements.filter(
    (s) => s.plan.length > 0 || supplementLogs.some((l) => l.supplementId === s.id && l.takenOn >= addDays(today, 1 - HISTORY_DAYS)),
  );

  async function write(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That couldn't be saved.");
    }
  }

  function toggle(dose: Dose) {
    if (dose.log !== undefined) {
      const { id } = dose.log;
      void write(() => deleteSupplementLog(id));
    } else {
      void write(() => saveSupplementLog(logDose(dose, date, now, newId)));
    }
  }

  return (
    <div className="stack">
      <div className="day-switch">
        <button type="button" className="icon-btn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
          ‹
        </button>
        <div className="day-switch-date">
          <DateField value={date} onChange={setDate} max={today} ariaLabel="Day" />
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Next day"
          disabled={date >= today}
          onClick={() => setDate(addDays(date, 1))}
        >
          ›
        </button>
        {date !== today && (
          <button type="button" className="btn" data-variant="quiet" onClick={() => setDate(today)}>
            Today
          </button>
        )}
      </div>

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      <section className="card stack" style={{ gap: 10 }}>
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>
            {date === today ? "Today" : formatDate(date)}
          </p>
          <h2 className="chart-title">
            {doses.length === 0
              ? "Nothing planned"
              : `${doses.filter((d) => d.state === "taken").length} of ${doses.length} taken`}
          </h2>
        </div>
        {doses.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>
            {supplements.length === 0
              ? "Add what you take below, and give it a time. It then shows at the top of your Dashboard until you've taken it."
              : "Nothing in your plan falls on this day."}
          </p>
        ) : (
          <ul className="dose-list">
            {doses.map((dose) => (
              <li key={`${dose.supplement.id}:${dose.entry.id}`}>
                <button
                  type="button"
                  className="dose-row"
                  data-state={dose.state}
                  aria-pressed={dose.state === "taken"}
                  onClick={() => toggle(dose)}
                >
                  <span className="dose-tick" aria-hidden="true">
                    {dose.state === "taken" && "✓"}
                  </span>
                  <span className="food-row-name">
                    {dose.supplement.name}
                    <span className="food-row-sub">
                      {dose.supplement.dose !== undefined && `${dose.supplement.dose} · `}
                      {describeWhen(dose.entry)}
                    </span>
                  </span>
                  {dose.log?.takenAt !== undefined && <span className="dose-row-time">{dose.log.takenAt}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {tracked.length > 0 && (
        <section className="card stack" style={{ gap: 14 }}>
          <div>
            <h2 className="chart-title">Last 2 weeks</h2>
            <p className="chart-note" style={{ margin: 0 }}>
              Tap a day to tick what you forgot to log.
            </p>
          </div>
          {tracked.map((supplement) => (
            <History
              key={supplement.id}
              supplement={supplement}
              logs={supplementLogs}
              today={today}
              selected={date}
              onSelect={setDate}
            />
          ))}
          <ul className="day-legend" aria-label="What the colours mean">
            <li>
              <span className="day-cell" data-state="taken" aria-hidden="true" /> Taken
            </li>
            <li>
              <span className="day-cell" data-state="partial" aria-hidden="true" /> Part
            </li>
            <li>
              <span className="day-cell" data-state="missed" aria-hidden="true" /> Not taken
            </li>
            <li>
              <span className="day-cell" data-state="off" aria-hidden="true" /> Not planned
            </li>
          </ul>
        </section>
      )}

      <section className="card stack" style={{ gap: 10 }}>
        <div className="row spread">
          <h2 className="chart-title">My supplements</h2>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn" type="button" onClick={() => setFinding(true)}>
              Scan or search
            </button>
            <button className="btn" data-variant="quiet" type="button" onClick={() => setEditing({ kind: "new" })}>
              Add by hand
            </button>
          </div>
        </div>
        {supplements.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>
            Scan a tub or bottle, or type its name. The app suggests when to take the common ones, and you can change it.
          </p>
        ) : (
          <ul className="meal-list">
            {supplements.map((supplement) => (
              <li key={supplement.id} className="food-row-with-action">
                <button type="button" className="food-row" onClick={() => setEditing({ kind: "edit", supplement })}>
                  <span className="food-row-name">
                    {supplement.name}
                    <span className="food-row-sub">
                      {supplement.brand !== undefined && `${supplement.brand} · `}
                      {supplement.dose !== undefined && `${supplement.dose} · `}
                      {supplement.plan.length === 0 ? "Not in your plan yet" : supplement.plan.map((e) => entrySummary(e, today)).join("; ")}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Delete ${supplement.name}`}
                  onClick={() => setForget(supplement)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="source" style={{ margin: 0 }}>
          Suggested timing is general and comes from the sources page. It doesn't check against your medication: your
          label, doctor or pharmacist comes first.
        </p>
      </section>

      {finding && (
        <SupplementFinder
          onFound={(product) => {
            setFinding(false);
            // Scanned before: it's already one of yours, so straight to its plan.
            const saved = supplementWithCode(supplements, product.code);
            if (saved !== undefined) setEditing({ kind: "edit", supplement: saved });
            else setEditing({ kind: "found", supplement: supplementFromProduct(product, today, newId) });
          }}
          onManual={() => {
            setFinding(false);
            setEditing({ kind: "new" });
          }}
          onClose={() => setFinding(false)}
        />
      )}

      {editing !== null && (
        <SupplementEditor
          supplement={editing.kind === "new" ? undefined : editing.supplement}
          isNew={editing.kind !== "edit"}
          fromLabel={editing.kind === "found"}
          today={today}
          onClose={() => setEditing(null)}
          onSave={(supplement) => {
            setEditing(null);
            void write(() => saveSupplement(supplement));
          }}
        />
      )}

      {forget !== null && (
        <ConfirmDialog
          eyebrow="My supplements"
          title={`Delete ${forget.name}?`}
          confirmLabel="Delete"
          tone="danger"
          onConfirm={() => {
            const { id } = forget;
            setForget(null);
            void write(() => deleteSupplement(id));
          }}
          onCancel={() => setForget(null)}
        >
          It's removed from your list and your plan, and its record stops showing here.
        </ConfirmDialog>
      )}
    </div>
  );
}

function History({
  supplement,
  logs,
  today,
  selected,
  onSelect,
}: {
  supplement: Supplement;
  logs: SupplementLog[];
  today: string;
  selected: string;
  onSelect: (date: string) => void;
}) {
  const days = supplementDays(supplement, logs, today, HISTORY_DAYS);
  const { taken, of } = adherence(days);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row spread">
        <span className="day-grid-name">{supplement.name}</span>
        <span className="day-grid-count">{of === 0 ? "Just started" : `${taken} of ${of} days`}</span>
      </div>
      <div className="day-grid">
        {days.map((d) => (
          <button
            key={d.date}
            type="button"
            className="day-cell"
            data-state={d.state}
            aria-current={d.date === selected ? "date" : undefined}
            aria-label={`${supplement.name}, ${shortDate(d.date)}: ${STATE_LABEL[d.state]}`}
            title={`${shortDate(d.date)}: ${STATE_LABEL[d.state]}`}
            onClick={() => onSelect(d.date)}
          >
            {Number(d.date.slice(8))}
          </button>
        ))}
      </div>
    </div>
  );
}

const MEALS: readonly MealTiming[] = ["before", "with", "after", "any"];

/** A supplement's name and dose, and when to take it. */
function SupplementEditor({
  supplement,
  isNew,
  fromLabel,
  today,
  onSave,
  onClose,
}: {
  /** What to start from: a saved supplement, or one read from a label. */
  supplement?: Supplement | undefined;
  isNew: boolean;
  fromLabel: boolean;
  today: string;
  onSave: (supplement: Supplement) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(supplement?.name ?? "");
  const [dose, setDose] = useState(supplement?.dose ?? "");
  const [plan, setPlan] = useState<PlanEntry[]>(supplement?.plan ?? []);
  const suggestion = suggestTiming(name);

  const change = (id: string, part: Partial<PlanEntry>) => setPlan((p) => p.map((e) => (e.id === id ? { ...e, ...part } : e)));
  const replace = (next: PlanEntry) => setPlan((p) => p.map((e) => (e.id === next.id ? next : e)));
  /** Entries whose "every … days" is half typed, or empty: they can't be saved yet. */
  const [unsettled, setUnsettled] = useState<ReadonlySet<string>>(new Set());
  const settle = (id: string, ok: boolean) =>
    setUnsettled((u) => {
      const next = new Set(u);
      if (ok) next.delete(id);
      else next.add(id);
      return next;
    });

  function toggleDay(entry: PlanEntry, day: number) {
    const has = entry.days.includes(day);
    // A dose on no days isn't a dose: remove the time instead.
    if (has && entry.days.length === 1) return;
    change(entry.id, { days: has ? entry.days.filter((d) => d !== day) : [...entry.days, day].sort() });
  }

  const timesOk = plan.every((e) => /^([01]\d|2[0-3]):[0-5]\d$/.test(e.time));
  const intervalsOk = plan.every((e) => !unsettled.has(e.id) && (e.startsOn === undefined || /^\d{4}-\d{2}-\d{2}$/.test(e.startsOn)));
  const valid = name.trim() !== "" && timesOk && intervalsOk;

  function save() {
    const out: Supplement = {
      id: supplement?.id ?? newId(),
      name: name.trim().slice(0, 80),
      startedOn: supplement?.startedOn ?? today,
      plan,
    };
    if (supplement?.brand !== undefined) out.brand = supplement.brand;
    if (supplement?.code !== undefined) out.code = supplement.code;
    if (dose.trim() !== "") out.dose = dose.trim().slice(0, 40);
    onSave(out);
  }

  return (
    <Modal eyebrow="My supplements" title={isNew ? "Add a supplement" : `Edit ${supplement?.name ?? ""}`} onClose={onClose}>
      {fromLabel && (
        <p className="notice" style={{ margin: 0 }}>
          Filled in from {supplement?.brand ?? "the product"}'s label on Open Food Facts, where anyone can add a product —
          check it against the tub.
        </p>
      )}
      <div className="field-row">
        <div className="field">
          <label htmlFor="supplement-name">Name</label>
          <input
            id="supplement-name"
            value={name}
            maxLength={80}
            placeholder="Creatine"
            data-autofocus={isNew && !fromLabel ? true : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="supplement-dose">Dose (optional)</label>
          <input id="supplement-dose" value={dose} maxLength={40} placeholder="5 g" onChange={(e) => setDose(e.target.value)} />
        </div>
      </div>

      {name.trim() !== "" &&
        (suggestion === null ? (
          <p className="hint" style={{ margin: 0 }}>
            No suggestion for this one, so pick a time that suits you.
          </p>
        ) : (
          <div className="notice dose-suggestion">
            <span>
              <strong>Suggested: {describeWhen(suggestion)}.</strong> {suggestion.note}{" "}
              {suggestion.sourceUrl !== undefined && (
                <a href={suggestion.sourceUrl} target="_blank" rel="noreferrer">
                  Source
                </a>
              )}
            </span>
            {plan.length === 0 && (
              <button className="btn" type="button" onClick={() => setPlan([entryFrom(suggestion, newId)])}>
                Use this
              </button>
            )}
          </div>
        ))}

      <div className="stack" style={{ gap: 12 }}>
        <div className="row spread">
          <span className="legend">When you take it</span>
          <button
            className="btn"
            data-variant="quiet"
            type="button"
            onClick={() => setPlan((p) => [...p, { id: newId(), ...NEW_ENTRY, days: [...EVERY_DAY] }])}
          >
            Add a time
          </button>
        </div>
        {plan.length === 0 && (
          <p className="hint" style={{ margin: 0 }}>
            Not in your plan yet. You can save it now and add a time later.
          </p>
        )}
        {plan.map((entry) => (
          <fieldset key={entry.id} className="plan-entry">
            <div className="row spread">
              <div className="field" style={{ margin: 0 }}>
                <label htmlFor={`time-${entry.id}`}>Time</label>
                <TimeField
                  id={`time-${entry.id}`}
                  value={entry.time}
                  onChange={(time) => change(entry.id, { time })}
                />
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${entry.time}`}
                onClick={() => {
                  setPlan((p) => p.filter((e) => e.id !== entry.id));
                  settle(entry.id, true);
                }}
              >
                ✕
              </button>
            </div>
            <div className="chips" role="group" aria-label="With food">
              {MEALS.map((meal) => (
                <button
                  key={meal}
                  type="button"
                  className="chip"
                  aria-pressed={entry.meal === meal}
                  onClick={() => change(entry.id, { meal })}
                >
                  {MEAL_LABELS[meal]}
                </button>
              ))}
            </div>
            <div className="chips" role="group" aria-label="How often">
              <button
                type="button"
                className="chip"
                aria-pressed={entry.everyDays === undefined}
                onClick={() => {
                  replace(withInterval(entry, null));
                  settle(entry.id, true);
                }}
              >
                On weekdays
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={entry.everyDays !== undefined}
                onClick={() => entry.everyDays === undefined && replace(withInterval(entry, { everyDays: FIRST_INTERVAL, startsOn: today }))}
              >
                Every few days
              </button>
            </div>
            {entry.everyDays === undefined ? (
              <div className="chips" role="group" aria-label="Days">
                {WEEK.map(({ day, short, letter }) => (
                  <button
                    key={day}
                    type="button"
                    className="chip plan-day"
                    aria-label={short}
                    aria-pressed={entry.days.includes(day)}
                    onClick={() => toggleDay(entry, day)}
                  >
                    {letter}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <div className="field-row">
                  <div className="field" style={{ margin: 0 }}>
                    <label htmlFor={`every-${entry.id}`}>Every how many days</label>
                    <NumberField
                      id={`every-${entry.id}`}
                      integer
                      min={2}
                      max={MAX_EVERY_DAYS}
                      placeholder="5"
                      value={entry.everyDays}
                      onChange={(everyDays) => {
                        settle(entry.id, everyDays !== undefined);
                        if (everyDays !== undefined) change(entry.id, { everyDays });
                      }}
                    />
                  </div>
                  <div className="field" style={{ margin: 0 }}>
                    <label htmlFor={`starts-${entry.id}`}>First dose</label>
                    <DateField
                      id={`starts-${entry.id}`}
                      value={entry.startsOn ?? today}
                      onChange={(startsOn) => change(entry.id, { startsOn })}
                    />
                  </div>
                </div>
                {unsettled.has(entry.id) ? (
                  <p className="hint" style={{ margin: 0 }}>
                    Enter a number from 2 to {MAX_EVERY_DAYS}. For every day, choose On weekdays.
                  </p>
                ) : (
                  <p className="hint" style={{ margin: 0 }}>
                    Next: {nextDates(entry, today, 4).map((d) => dueLabel(d, today)).join(", ")}
                  </p>
                )}
              </>
            )}
          </fieldset>
        ))}
      </div>

      <div className="row">
        <button className="btn" type="button" disabled={!valid} onClick={() => valid && save()}>
          {isNew ? "Save" : "Save changes"}
        </button>
        <button className="btn" data-variant="quiet" type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}

type FindTab = "barcode" | "search";

/** Finding a product: by the barcode on the tub, or by name in Open Food Facts. */
function SupplementFinder({
  onFound,
  onManual,
  onClose,
}: {
  onFound: (product: SupplementProduct) => void;
  onManual: () => void;
  onClose: () => void;
}) {
  const online = useOnline();
  const [tab, setTab] = useState<FindTab>("barcode");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ query: string; products: SupplementProduct[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const found = useRef(onFound);
  found.current = onFound;

  async function search() {
    setBusy(true);
    setError(null);
    try {
      setResults({ query, products: await searchSupplementProducts(query) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The product search failed.");
    } finally {
      setBusy(false);
    }
  }

  const onCode = useCallback(async (code: string) => {
    setBusy(true);
    setError(null);
    setMissing(null);
    try {
      const product = await lookupSupplement(code);
      if (product === null) setMissing(code);
      else found.current(product);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That barcode couldn't be looked up.");
      setMissing(code);
    } finally {
      setBusy(false);
    }
  }, []);

  return (
    <Modal eyebrow="My supplements" title="Find a supplement" onClose={onClose}>
      <div className="toggle" role="group" aria-label="How to find it">
        <button type="button" aria-pressed={tab === "barcode"} onClick={() => setTab("barcode")}>
          Barcode
        </button>
        <button type="button" aria-pressed={tab === "search"} onClick={() => setTab("search")}>
          Search
        </button>
      </div>

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      {tab === "barcode" && (
        <div className="stack" style={{ gap: 12 }}>
          {missing !== null ? (
            <>
              {error === null && <p className="notice">{missing} isn't in Open Food Facts yet. Type it in from the label — or scan another.</p>}
              <div className="row">
                <button className="btn" type="button" onClick={onManual}>
                  Type it in
                </button>
                <button
                  className="btn"
                  data-variant="quiet"
                  type="button"
                  onClick={() => {
                    setMissing(null);
                    setError(null);
                    setScanKey((k) => k + 1);
                  }}
                >
                  Scan again
                </button>
              </div>
            </>
          ) : busy ? (
            <p className="hint row">
              <Spinner size={16} /> Looking it up…
            </p>
          ) : (
            <BarcodeScanner key={scanKey} onCode={(code) => void onCode(code)} />
          )}
        </div>
      )}

      {tab === "search" && (
        <form
          className="stack"
          style={{ gap: 12 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (online && query.trim().length >= 2) void search();
          }}
        >
          <input
            type="search"
            value={query}
            placeholder="Creatine, Vitamin D3, Omega-3…"
            aria-label="Search supplements"
            onChange={(e) => {
              setQuery(e.target.value);
              setResults(null);
            }}
          />
          {results?.query === query ? (
            results.products.length === 0 ? (
              <>
                <p className="hint" style={{ margin: 0 }}>
                  No products found. Try the brand name, or add it by hand.
                </p>
                <button className="btn" type="button" onClick={onManual}>
                  Add by hand
                </button>
              </>
            ) : (
              <ul className="food-list">
                {results.products.map((p) => (
                  <li key={p.code}>
                    <button type="button" className="food-row" onClick={() => onFound(p)}>
                      <span className="food-row-name">
                        {p.name}
                        {p.brand !== undefined && <span className="food-row-sub">{p.brand}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <button className="btn" data-variant="quiet" type="submit" disabled={busy || !online || query.trim().length < 2}>
              {busy
                ? "Searching…"
                : !online
                  ? "Product search needs a connection"
                  : query.trim().length < 2
                    ? "Type a supplement or brand to search"
                    : `Search products for “${query.trim()}”`}
            </button>
          )}
        </form>
      )}

      <p className="source" style={{ margin: 0 }}>
        Products: Open Food Facts, ODbL.
      </p>
    </Modal>
  );
}
