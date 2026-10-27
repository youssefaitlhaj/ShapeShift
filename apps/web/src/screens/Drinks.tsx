import type { Nutrients } from "@shapeshift/core";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BarcodeScanner } from "../components/BarcodeScanner.js";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { DateField } from "../components/DateField.js";
import { NutrientLine } from "../components/FoodPicker.js";
import { NumberField } from "../components/NumberField.js";
import { Spinner } from "../components/Spinner.js";
import { StatCard } from "../components/StatCard.js";
import { useData } from "../data.js";
import {
  breakdown,
  caffeineLimitMg,
  dayDrinkNutrients,
  dayDrinks,
  drinkDay,
  drinkDays,
  drinkFromProduct,
  drinkGoalMl,
  drinkWithCode,
  findDrinks,
  isPreset,
  logCaffeine,
  logFrom,
  logNutrients,
  shortlist,
  summarise,
  volume,
  waterReferenceMl,
} from "../lib/drinks.js";
import { type Food, lookupBarcode, searchProducts } from "../lib/foods.js";
import { formatDate, shortDate } from "../lib/format.js";
import { addDays, grams, kcal, localToday } from "../lib/nutrition.js";
import { useOnline } from "../lib/useOnline.js";
import type { Drink, DrinkLog, ReadyProfile } from "../storage/types.js";

const newId = () => crypto.randomUUID();

/** The server's cap on one drink; a value past it would stall sync. */
const MAX_ML = 5000;

/** A drink being written: from scratch, from a product's label, or one already saved. */
type Editing = { kind: "new" } | { kind: "found"; drink: Drink } | { kind: "edit"; drink: Drink };

const RANGES = [7, 30] as const;
type Range = (typeof RANGES)[number];

/**
 * What was drunk, day by day, against EFSA's water reference -- and the drinks
 * to log it from: presets for the everyday ones, and any you save yourself.
 *
 * Calories and protein from drinks count in the food log too, so a protein
 * shake logged here is in the day's protein there.
 */
export function Drinks({ profile }: { profile: ReadyProfile }) {
  const { drinks, drinkLogs, saveDrinkLog, deleteDrinkLog, saveDrink, deleteDrink } = useData();
  const [params, setParams] = useSearchParams();
  const today = localToday();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") ?? "") ? params.get("date")! : today;
  // In the URL, like the date: every write remounts the screen.
  const range: Range = params.get("range") === "30" ? 30 : 7;
  const [logging, setLogging] = useState<{ drink: Drink } | { log: DrinkLog } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [finding, setFinding] = useState(false);
  const [forget, setForget] = useState<Drink | null>(null);
  const [error, setError] = useState<string | null>(null);

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  }
  const setDate = (next: string) => setParam("date", next === today ? null : next);

  const goal = drinkGoalMl(profile);
  const caffeineLimit = caffeineLimitMg(profile);
  const day = drinkDay(drinkLogs, date);
  const todays = dayDrinks(drinkLogs, date);
  const dayNutrients = dayDrinkNutrients(drinkLogs, date);
  const offered = shortlist(drinks, drinkLogs, today);

  async function write(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That couldn't be saved.");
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

      <section className="card stack" style={{ gap: 14 }}>
        <div>
          <p className="eyebrow" style={{ margin: 0 }}>
            {date === today ? "Today" : formatDate(date)}
          </p>
          <h2 className="chart-title">
            {volume(day.ml)}
            <span className="chart-note" style={{ marginLeft: 8 }}>
              {day.ml < goal ? `${volume(goal - day.ml)} to go` : "goal reached"}
            </span>
          </h2>
        </div>
        <div className="meters">
          <Meter label="Drinks" value={volume(day.ml)} fill={day.ml / goal} note={`of ${volume(goal)}`} series="water" />
          <Meter
            label="Caffeine"
            value={`${Math.round(day.caffeineMg)}`}
            unit="mg"
            fill={day.caffeineMg / caffeineLimit}
            note={day.caffeineMg > caffeineLimit ? `of ${caffeineLimit} mg · over` : `of ${caffeineLimit} mg at most`}
            over={day.caffeineMg > caffeineLimit}
            series="caffeine"
          />
        </div>
        {dayNutrients.kcal > 0 && (
          <div className="stack" style={{ gap: 4 }}>
            <NutrientLine n={dayNutrients} />
            <p className="source" style={{ margin: 0 }}>
              Counted in the <Link to={`/nutrition/log${date === today ? "" : `?date=${date}`}`}>food log</Link> too.
            </p>
          </div>
        )}
        <p className="source" style={{ margin: 0 }}>
          EFSA's adequate intake of water is {volume(waterReferenceMl(profile))} a day from food and drinks together; with
          about a fifth coming from food, drinks cover {volume(goal)}. More in heat and on training days. Caffeine: EFSA's
          {caffeineLimit === 200 ? " 200 mg a day in pregnancy and while breastfeeding" : " 400 mg a day for healthy adults"}.
        </p>
      </section>

      <section className="card stack" style={{ gap: 12 }}>
        <div className="row spread">
          <h2 className="chart-title">Add a drink</h2>
          <div className="row" style={{ gap: 6 }}>
            <button className="btn" type="button" onClick={() => setFinding(true)}>
              Scan or search
            </button>
            <button className="btn" data-variant="quiet" type="button" onClick={() => setEditing({ kind: "new" })}>
              New drink
            </button>
          </div>
        </div>
        <div className="drink-grid">
          {offered.map((drink) => (
            <button key={drink.id} type="button" className="drink-tile" onClick={() => setLogging({ drink })}>
              <span className="drink-tile-name">{drink.name}</span>
              <span className="drink-tile-sub">
                {volume(drink.servingMl)}
                {!isPreset(drink) && " · mine"}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="card stack" style={{ gap: 10 }}>
        <h2 className="chart-title">
          {date === today ? "Drunk today" : "Drunk that day"}
          {todays.length > 0 && <span className="meal-kcal"> · {todays.length}</span>}
        </h2>
        {todays.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>
            Nothing yet. Tap a drink above to log a glass.
          </p>
        ) : (
          <ul className="meal-list">
            {[...todays].reverse().map((log) => {
              const n = logNutrients(log);
              const caffeine = logCaffeine(log);
              return (
                <li key={log.id} className="food-row-with-action">
                  <button type="button" className="food-row" onClick={() => setLogging({ log })}>
                    <span className="food-row-name">
                      {log.name}
                      <span className="food-row-sub">{volume(log.ml)}</span>
                    </span>
                    <span className="food-row-figures">
                      {kcal(n.kcal)} kcal
                      <span>
                        {n.proteinG >= 1 && `P ${grams(n.proteinG)} g`}
                        {n.proteinG >= 1 && caffeine > 0 && " · "}
                        {caffeine > 0 && `${Math.round(caffeine)} mg caffeine`}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${log.name}`}
                    onClick={() => void write(() => deleteDrinkLog(log.id))}
                  >
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <DrinkStats
        range={range}
        onRange={(r) => setParam("range", r === 7 ? null : String(r))}
        logs={drinkLogs}
        today={today}
        goal={goal}
      />

      <section className="card stack" style={{ gap: 10 }}>
        <div className="row spread">
          <h2 className="chart-title">My drinks</h2>
          <button className="btn" type="button" onClick={() => setEditing({ kind: "new" })}>
            New drink
          </button>
        </div>
        {drinks.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>
            Save the drinks you have often — your protein shake from its tub's label, an oat flat white, a homemade
            smoothie — and they sit with the others above, one tap away.
          </p>
        ) : (
          <ul className="meal-list">
            {drinks.map((drink) => (
              <li key={drink.id} className="food-row-with-action">
                <button type="button" className="food-row" onClick={() => setEditing({ kind: "edit", drink })}>
                  <span className="food-row-name">
                    {drink.name}
                    <span className="food-row-sub">
                      {drink.brand !== undefined && `${drink.brand} · `}
                      {volume(drink.servingMl)} serving
                    </span>
                  </span>
                  <span className="food-row-figures">
                    {kcal(drink.per100ml.kcal)} kcal
                    <span>per 100 ml</span>
                  </span>
                </button>
                <button type="button" className="icon-btn" aria-label={`Delete ${drink.name}`} onClick={() => setForget(drink)}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {logging !== null && (
        <AmountDialog
          {...("drink" in logging ? { drink: logging.drink } : { log: logging.log })}
          onClose={() => setLogging(null)}
          onSave={(ml) => {
            // Closed first: the write remounts this screen.
            setLogging(null);
            const log = "drink" in logging ? logFrom(logging.drink, ml, date, newId) : { ...logging.log, ml };
            void write(() => saveDrinkLog(log));
          }}
          onDelete={
            "log" in logging
              ? () => {
                  const id = logging.log.id;
                  setLogging(null);
                  void write(() => deleteDrinkLog(id));
                }
              : undefined
          }
        />
      )}

      {finding && (
        <DrinkFinder
          offered={offered}
          onPick={(drink) => {
            setFinding(false);
            setLogging({ drink });
          }}
          onFound={(food) => {
            setFinding(false);
            // Scanned before: it's already one of yours, so straight to how much.
            const saved = drinkWithCode(drinks, food.code);
            if (saved !== undefined) setLogging({ drink: saved });
            else setEditing({ kind: "found", drink: drinkFromProduct(food, newId) });
          }}
          onManual={() => {
            setFinding(false);
            setEditing({ kind: "new" });
          }}
          onClose={() => setFinding(false)}
        />
      )}

      {editing !== null && (
        <DrinkEditor
          drink={editing.kind === "new" ? undefined : editing.drink}
          fromLabel={editing.kind === "found"}
          isNew={editing.kind !== "edit"}
          onClose={() => setEditing(null)}
          onSave={(drink, alsoLog) => {
            setEditing(null);
            // Both writes start in the same tick: the first remounts this screen.
            void write(async () => {
              await Promise.all([
                saveDrink(drink),
                ...(alsoLog ? [saveDrinkLog(logFrom(drink, drink.servingMl, date, newId))] : []),
              ]);
            });
          }}
        />
      )}

      {forget !== null && (
        <ConfirmDialog
          eyebrow="My drinks"
          title={`Delete ${forget.name}?`}
          confirmLabel="Delete"
          tone="danger"
          onConfirm={() => {
            const id = forget.id;
            setForget(null);
            void write(() => deleteDrink(id));
          }}
          onCancel={() => setForget(null)}
        >
          It's removed from your drinks. Days you already logged it on keep it, and it still counts in your statistics.
        </ConfirmDialog>
      )}
    </div>
  );
}

function Meter({
  label,
  value,
  unit,
  fill,
  note,
  over = false,
  series,
}: {
  label: string;
  value: string;
  unit?: string;
  fill: number;
  note: string;
  over?: boolean;
  series: "water" | "caffeine";
}) {
  return (
    <div className="meter">
      <div className="meter-head">
        <span className="meter-label">{label}</span>
        <span className="meter-value">
          {value}
          {unit !== undefined && <span className="stat-unit">{unit}</span>}
        </span>
      </div>
      <div className="meter-track" aria-hidden="true">
        <span className="meter-fill" data-series={series} style={{ width: `${Math.min(1, Math.max(0, fill)) * 100}%` }} />
      </div>
      <span className="meter-note" data-over={over || undefined}>
        {note}
      </span>
    </div>
  );
}

function DrinkStats({
  range,
  onRange,
  logs,
  today,
  goal,
}: {
  range: Range;
  onRange: (range: Range) => void;
  logs: DrinkLog[];
  today: string;
  goal: number;
}) {
  const days = drinkDays(logs, today, range);
  const summary = summarise(days, goal);
  const shares = breakdown(logs, days[0]!.date, today);
  const peak = Math.max(goal * 1.15, ...days.map((d) => d.ml));
  const sharePeak = Math.max(1, ...shares.map((s) => s.ml));

  return (
    <section className="card stack" style={{ gap: 16 }}>
      <div className="row spread">
        <div>
          <h2 className="chart-title">Statistics</h2>
          <p className="chart-note" style={{ margin: 0 }}>
            The last {range} days. Averages count only days with something logged.
          </p>
        </div>
        <div className="toggle" role="group" aria-label="Range">
          {RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={range === r} onClick={() => onRange(r)}>
              {r} days
            </button>
          ))}
        </div>
      </div>

      {summary.loggedDays === 0 ? (
        <p className="hint" style={{ margin: 0 }}>
          Nothing logged in the last {range} days yet.
        </p>
      ) : (
        <>
          <div className="grid">
            <StatCard label="Average a day" value={volume(summary.avgMl)} source={`Over ${summary.loggedDays} logged ${summary.loggedDays === 1 ? "day" : "days"}.`} />
            <StatCard
              label="Days at goal"
              value={`${summary.daysAtGoal}`}
              unit={`of ${range}`}
              source={summary.streak > 1 ? `${summary.streak} days in a row.` : `Goal: ${volume(goal)} from drinks.`}
            />
            <StatCard label="Caffeine" value={`${Math.round(summary.avgCaffeineMg)}`} unit="mg / day" source="Average over logged days." />
            <StatCard label="From drinks" value={kcal(summary.avgKcal)} unit="kcal / day" source="Average over logged days." />
          </div>

          <div className="stack" style={{ gap: 8 }}>
            <p className="eyebrow" style={{ margin: 0 }}>
              Per day · dashed line at {volume(goal)}
            </p>
            <div className="bars drink-bars" role="img" aria-label={`Drinks per day over the last ${range} days`}>
              {days.map((d, i) => (
                <div className="bar-col" key={d.date} title={`${shortDate(d.date)}: ${volume(d.ml)}`}>
                  {/* Every row keeps its height, empty or not, so the bar slots -- and the goal line across them -- line up. */}
                  <span className="bar-value">{range === 7 && d.ml > 0 ? volume(d.ml).replace(" ", "") : "\u00a0"}</span>
                  <span className="bar-slot">
                    <span className="bar" data-series="water" style={{ height: `${(d.ml / peak) * 100}%` }} />
                    <span className="bar-goal" style={{ bottom: `${(goal / peak) * 100}%` }} />
                  </span>
                  <span className="bar-label">
                    {range === 7 || i % 7 === (range - 1) % 7 ? shortDate(d.date) : "\u00a0"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="stack" style={{ gap: 8 }}>
            <p className="eyebrow" style={{ margin: 0 }}>
              By drink
            </p>
            <div className="hbars drink-shares">
              {shares.map((s) => (
                <div className="hbar-row" key={s.key}>
                  <span className="hbar-label" title={s.name}>
                    {s.name}
                  </span>
                  <span className="hbar-track">
                    <span className="hbar" data-series="water" style={{ width: `${(s.ml / sharePeak) * 100}%` }} />
                  </span>
                  <span className="hbar-value">
                    {volume(s.ml)}
                    <span className="food-row-sub"> · {s.count}×</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

/** A modal in the app's own style, as `ConfirmDialog` and `FoodPicker` draw theirs. */
function Modal({ eyebrow, title, onClose, children }: { eyebrow: string; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el !== null && !el.open) el.showModal();
    // showModal() focuses the close button, which beats React's autoFocus.
    el?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    el.addEventListener("cancel", onCancel);
    return () => el.removeEventListener("cancel", onCancel);
  }, [onClose]);

  return (
    <dialog className="modal picker-modal" ref={ref} aria-labelledby="drink-modal-title">
      <div className="tape" />
      <div className="modal-body stack picker-body" style={{ gap: 14 }}>
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2 id="drink-modal-title" className="chart-title">
            {title}
          </h2>
        </div>
        <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
        {children}
      </div>
    </dialog>
  );
}

/** How much: for a new log of a drink, or a change to one already logged. */
function AmountDialog({
  drink,
  log,
  onSave,
  onDelete,
  onClose,
}: {
  drink?: Drink;
  log?: DrinkLog;
  onSave: (ml: number) => void;
  onDelete?: (() => void) | undefined;
  onClose: () => void;
}) {
  const source = (drink ?? log)!;
  const [ml, setMl] = useState<number | undefined>(log?.ml ?? drink?.servingMl ?? 250);
  const valid = ml !== undefined && ml > 0 && ml <= MAX_ML;
  const presets = [...new Set([drink?.servingMl, 150, 250, 330, 500, 750].filter((v): v is number => v !== undefined))];
  const caffeine = valid ? logCaffeine({ ml, ...(source.caffeineMgPer100ml === undefined ? {} : { caffeineMgPer100ml: source.caffeineMgPer100ml }) }) : 0;

  return (
    <Modal eyebrow="Drink" title={source.name} onClose={onClose}>
      <div className="field">
        <label htmlFor="drink-ml">Millilitres</label>
        <NumberField id="drink-ml" value={ml} onChange={setMl} max={MAX_ML} />
        <div className="chips">
          {presets.map((v) => (
            <button key={v} type="button" className="chip" aria-pressed={ml === v} onClick={() => setMl(v)}>
              {volume(v)}
            </button>
          ))}
        </div>
      </div>
      {valid && (
        <div className="stack" style={{ gap: 4 }}>
          <NutrientLine n={logNutrients({ ml, per100ml: source.per100ml })} />
          {caffeine > 0 && <p className="chart-note" style={{ margin: 0 }}>{Math.round(caffeine)} mg caffeine</p>}
        </div>
      )}
      <div className="row spread">
        <div className="row">
          <button className="btn" type="button" disabled={!valid} onClick={() => valid && onSave(ml)}>
            {log === undefined ? "Add" : "Save"}
          </button>
          <button className="btn" data-variant="quiet" type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
        {onDelete !== undefined && (
          <button className="btn" data-variant="quiet" data-tone="danger" type="button" onClick={onDelete}>
            Remove
          </button>
        )}
      </div>
    </Modal>
  );
}

type Basis = "100ml" | "serving";

const FIELDS = [
  ["kcal", "kcal", 1000],
  ["proteinG", "Protein g", 100],
  ["carbsG", "Carbs g", 100],
  ["fatG", "Fat g", 100],
  ["fiberG", "Fibre g", 100],
] as const;

/**
 * A drink of your own, typed from its label.
 *
 * Values can be entered per serving -- a protein tub states them per scoop --
 * and are stored per 100 ml, like every other drink.
 */
function DrinkEditor({
  drink,
  isNew,
  fromLabel,
  onSave,
  onClose,
}: {
  /** What to start from: a saved drink, or one read from a label. */
  drink?: Drink | undefined;
  isNew: boolean;
  fromLabel: boolean;
  onSave: (drink: Drink, alsoLog: boolean) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(drink?.name ?? "");
  const [servingMl, setServingMl] = useState<number | undefined>(drink?.servingMl ?? 250);
  const [basis, setBasis] = useState<Basis>("100ml");
  const [values, setValues] = useState<Partial<Record<keyof Nutrients | "caffeine", number>>>(() =>
    drink === undefined
      ? {}
      : {
          kcal: drink.per100ml.kcal,
          proteinG: drink.per100ml.proteinG,
          carbsG: drink.per100ml.carbsG,
          fatG: drink.per100ml.fatG,
          fiberG: drink.per100ml.fiberG,
          ...(drink.caffeineMgPer100ml === undefined ? {} : { caffeine: drink.caffeineMgPer100ml }),
        },
  );
  const set = (key: keyof typeof values) => (value: number | undefined) => setValues((v) => ({ ...v, [key]: value }));

  const servingOk = servingMl !== undefined && servingMl > 0 && servingMl <= MAX_ML;
  // Typed per serving, stored per 100 ml.
  const factor = basis === "100ml" ? 1 : servingOk ? 100 / servingMl : NaN;
  const per100 = (key: keyof typeof values) => Math.round((values[key] ?? 0) * factor * 100) / 100;
  const per100ml: Nutrients = {
    kcal: per100("kcal"),
    proteinG: per100("proteinG"),
    carbsG: per100("carbsG"),
    fatG: per100("fatG"),
    fiberG: per100("fiberG"),
  };
  const caffeine = values.caffeine === undefined ? undefined : per100("caffeine");
  const inRange =
    FIELDS.every(([key, , max]) => per100ml[key] <= max) && (caffeine === undefined || caffeine <= 500);
  const valid = name.trim() !== "" && servingOk && Number.isFinite(factor) && inRange;

  function build(serving: number): Drink {
    const out: Drink = { id: drink?.id ?? newId(), name: name.trim().slice(0, 80), servingMl: serving, per100ml };
    if (drink?.brand !== undefined) out.brand = drink.brand;
    if (drink?.code !== undefined) out.code = drink.code;
    if (caffeine !== undefined && caffeine > 0) out.caffeineMgPer100ml = caffeine;
    return out;
  }

  return (
    <Modal eyebrow="My drinks" title={isNew ? "New drink" : `Edit ${drink?.name ?? ""}`} onClose={onClose}>
      {fromLabel && (
        <p className="notice" style={{ margin: 0 }}>
          Filled in from {drink?.brand ?? "the product"}'s label on Open Food Facts, where anyone can add a product —
          check the numbers against the can or bottle.
          {drink?.caffeineMgPer100ml === undefined && " No caffeine is on record; add it if the label lists it."}
        </p>
      )}
      <div className="field-row">
        <div className="field">
          <label htmlFor="drink-name">Name</label>
          <input id="drink-name" value={name} maxLength={80} placeholder="Protein shake" onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="drink-serving">Serving ml</label>
          <NumberField id="drink-serving" value={servingMl} onChange={setServingMl} max={MAX_ML} />
        </div>
      </div>

      <div className="field">
        <span className="legend">Values are</span>
        <div className="toggle" role="group" aria-label="Values are">
          <button type="button" aria-pressed={basis === "100ml"} onClick={() => setBasis("100ml")}>
            Per 100 ml
          </button>
          <button type="button" aria-pressed={basis === "serving"} onClick={() => setBasis("serving")}>
            Per serving
          </button>
        </div>
      </div>

      <div className="field-row">
        {FIELDS.map(([key, label]) => (
          <div className="field" key={key}>
            <label htmlFor={`drink-${key}`}>{label}</label>
            <NumberField id={`drink-${key}`} value={values[key]} onChange={set(key)} max={basis === "100ml" ? 1000 : 20000} />
          </div>
        ))}
        <div className="field">
          <label htmlFor="drink-caffeine">Caffeine mg</label>
          <NumberField id="drink-caffeine" value={values.caffeine} onChange={set("caffeine")} max={basis === "100ml" ? 500 : 5000} />
        </div>
      </div>
      <p className="hint" style={{ margin: 0 }}>
        Anything you leave empty counts as zero; leave caffeine empty if it has none.
        {!inRange && " Those values are more than a drink can hold per 100 ml — check the serving size."}
      </p>

      {valid && servingOk && <NutrientLine n={logNutrients({ ml: servingMl, per100ml })} />}

      <div className="row">
        {isNew && (
          <button className="btn" type="button" disabled={!valid} onClick={() => valid && onSave(build(servingMl), true)}>
            Save and log {servingOk ? volume(servingMl) : ""}
          </button>
        )}
        <button
          className="btn"
          data-variant={isNew ? "quiet" : undefined}
          type="button"
          disabled={!valid}
          onClick={() => valid && onSave(build(servingMl), false)}
        >
          {isNew ? "Just save it" : "Save changes"}
        </button>
        <button className="btn" data-variant="quiet" type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}

type FindTab = "search" | "barcode";

/**
 * Finding a drink: among your own and the usual ones, in Open Food Facts by
 * name, or by the barcode on the can.
 *
 * Products found go to the editor to be checked and saved; scanning the same
 * can again later finds the saved drink instead.
 */
function DrinkFinder({
  offered,
  onPick,
  onFound,
  onManual,
  onClose,
}: {
  offered: Drink[];
  onPick: (drink: Drink) => void;
  onFound: (food: Food) => void;
  onManual: () => void;
  onClose: () => void;
}) {
  const online = useOnline();
  const [tab, setTab] = useState<FindTab>("search");
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<{ query: string; foods: Food[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const mine = findDrinks(offered, query);

  async function search() {
    setBusy(true);
    setError(null);
    try {
      setProducts({ query, foods: await searchProducts(query) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The product search failed.");
    } finally {
      setBusy(false);
    }
  }

  /*
   * The search index carries a trimmed record -- no caffeine, no serving -- so a
   * product picked from it is fetched whole by its barcode. If that fails, the
   * search's own figures still stand.
   */
  async function pickProduct(hit: Food) {
    setBusy(true);
    setError(null);
    let food = hit;
    try {
      food = (await lookupBarcode(hit.code)) ?? hit;
    } catch {
      // Offline or upstream trouble: go with what the search returned.
    }
    setBusy(false);
    onFound(food);
  }

  const onCode = useCallback(
    async (code: string) => {
      setBusy(true);
      setError(null);
      setMissing(null);
      try {
        const food = await lookupBarcode(code);
        if (food === null) setMissing(code);
        else onFound(food);
      } catch (e) {
        setError(e instanceof Error ? e.message : "That barcode couldn't be looked up.");
      } finally {
        setBusy(false);
      }
    },
    [onFound],
  );

  return (
    <Modal eyebrow="Drinks" title="Find a drink" onClose={onClose}>
      <div className="toggle" role="group" aria-label="How to find it">
        <button type="button" aria-pressed={tab === "search"} onClick={() => setTab("search")}>
          Search
        </button>
        <button type="button" aria-pressed={tab === "barcode"} onClick={() => setTab("barcode")}>
          Barcode
        </button>
      </div>

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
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
            data-autofocus
            placeholder="Coca-Cola Zero, Red Bull, Alpro…"
            aria-label="Search drinks"
            onChange={(e) => {
              setQuery(e.target.value);
              setProducts(null);
            }}
          />

          {mine.length > 0 && (
            <section className="stack" style={{ gap: 6 }}>
              <p className="eyebrow" style={{ margin: 0 }}>
                Yours and the usual
              </p>
              <ul className="food-list">
                {mine.map((d) => (
                  <li key={d.id}>
                    <button type="button" className="food-row" onClick={() => onPick(d)}>
                      <span className="food-row-name">
                        {d.name}
                        {d.brand !== undefined && <span className="food-row-sub">{d.brand}</span>}
                      </span>
                      <span className="food-row-figures">
                        {kcal(d.per100ml.kcal)} kcal
                        <span>per 100 ml</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {products?.query === query ? (
            <section className="stack" style={{ gap: 6 }}>
              <p className="eyebrow row" style={{ margin: 0 }}>
                Products · Open Food Facts
                {busy && <Spinner size={12} />}
              </p>
              {products.foods.length === 0 ? (
                <p className="hint">No products found. Try the brand name, or scan the barcode.</p>
              ) : (
                <ul className="food-list">
                  {products.foods.map((f) => (
                    <li key={f.code}>
                      <button type="button" className="food-row" disabled={busy} onClick={() => void pickProduct(f)}>
                        <span className="food-row-name">
                          {f.name}
                          {f.brand !== undefined && <span className="food-row-sub">{f.brand}</span>}
                        </span>
                        <span className="food-row-figures">
                          {kcal(f.per100g.kcal)} kcal
                          <span>per 100 ml</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <button className="btn" data-variant="quiet" type="submit" disabled={busy || !online || query.trim().length < 2}>
              {busy
                ? "Searching…"
                : !online
                  ? "Product search needs a connection"
                  : query.trim().length < 2
                    ? "Type a drink or brand to search products"
                    : `Search products for “${query.trim()}”`}
            </button>
          )}
        </form>
      )}

      {tab === "barcode" && (
        <div className="stack" style={{ gap: 12 }}>
          {missing !== null ? (
            <>
              <p className="notice">{missing} isn't in Open Food Facts yet. Type it in from the label — or scan another.</p>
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

      <p className="source" style={{ margin: 0 }}>
        Products: Open Food Facts, ODbL.
      </p>
    </Modal>
  );
}
