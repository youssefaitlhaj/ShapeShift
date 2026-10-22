import { type Nutrients, portionNutrients } from "@shapeshift/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BarcodeScanner } from "./BarcodeScanner.js";
import { NumberField } from "./NumberField.js";
import { Spinner } from "./Spinner.js";
import { useData } from "../data.js";
import { type Food, BLS_CITATION, loadBls, lookupBarcode, searchFoods, searchProducts } from "../lib/foods.js";
import {
  favoriteFor,
  favoriteFrom,
  grams as fmtGrams,
  itemFromFood,
  kcal as fmtKcal,
  lastPortion,
  mealNutrients,
  quickItem,
  recentFoods,
} from "../lib/nutrition.js";
import { useOnline } from "../lib/useOnline.js";
import type { FavoriteFood, MealItem, SavedMeal } from "../storage/types.js";

type Tab = "search" | "barcode" | "quick";

const newId = () => crypto.randomUUID();

/** The server's caps on a portion; a value past them would stall sync. */
const MAX_GRAMS = 5000;

function per100(food: Pick<Food, "per100g">): string {
  const n = food.per100g;
  return `${fmtKcal(n.kcal)} kcal · ${fmtGrams(n.proteinG)} g protein / 100 g`;
}

function FoodRow({ food, onPick }: { food: Food | FavoriteFood; onPick: () => void }) {
  const sub = "altName" in food && food.altName !== undefined ? food.altName : food.brand;
  return (
    <li>
      <button type="button" className="food-row" onClick={onPick}>
        <span className="food-row-name">
          {food.name}
          {sub !== undefined && <span className="food-row-sub">{sub}</span>}
        </span>
        <span className="food-row-figures">
          {fmtKcal(food.per100g.kcal)} kcal
          <span>
            P {fmtGrams(food.per100g.proteinG)} g · per 100 g
          </span>
        </span>
      </button>
    </li>
  );
}

/** Shows what a portion contains, as it is typed. */
export function NutrientLine({ n }: { n: Nutrients }) {
  return (
    <p className="nutrient-line">
      <strong>{fmtKcal(n.kcal)} kcal</strong>
      <span>P {fmtGrams(n.proteinG)} g</span>
      <span>C {fmtGrams(n.carbsG)} g</span>
      <span>F {fmtGrams(n.fatG)} g</span>
      <span>Fibre {fmtGrams(n.fiberG)} g</span>
      {n.ironMg !== undefined && <span>Iron {n.ironMg.toFixed(1)} mg</span>}
    </p>
  );
}

function Portion({
  food,
  initialGrams,
  confirmLabel,
  onBack,
  onConfirm,
}: {
  food: Food;
  initialGrams: number;
  confirmLabel: string;
  onBack: () => void;
  onConfirm: (grams: number, starred: boolean) => void;
}) {
  const { favoriteFoods } = useData();
  const [grams, setGrams] = useState<number | undefined>(initialGrams);
  /*
   * Applied when the food is added, not when the star is tapped. Any write
   * remounts the app (see SignedIn in main.tsx), and writing here would close
   * this dialog halfway through choosing a portion.
   */
  const [starred, setStarred] = useState(favoriteFor(favoriteFoods, food) !== undefined);
  const valid = grams !== undefined && grams > 0 && grams <= MAX_GRAMS;
  const servings: { label: string; grams: number }[] = [];
  if (food.servingGrams !== undefined) {
    servings.push({ label: food.servingLabel ?? `1 serving (${food.servingGrams} g)`, grams: food.servingGrams });
  }
  if (food.servingGrams !== 100) servings.push({ label: "100 g", grams: 100 });

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row spread" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
        <div style={{ minWidth: 0 }}>
          <h3 className="chart-title" style={{ overflowWrap: "anywhere" }}>
            {food.name}
          </h3>
          <p className="chart-note" style={{ margin: 0 }}>
            {food.altName ?? food.brand ?? (food.source === "off" ? "Open Food Facts" : "BLS 4.0")} · {per100(food)}
          </p>
        </div>
        <button
          type="button"
          className="icon-btn star-btn"
          aria-pressed={starred}
          aria-label={starred ? "Remove from favourites" : "Add to favourites"}
          onClick={() => setStarred((s) => !s)}
        >
          {starred ? "★" : "☆"}
        </button>
      </div>

      <div className="field">
        <label htmlFor="portion-grams">Grams</label>
        <NumberField id="portion-grams" value={grams} onChange={setGrams} max={MAX_GRAMS} />
        <div className="chips">
          {servings.map((s) => (
            <button key={s.label} type="button" className="chip" onClick={() => setGrams(s.grams)}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {valid && <NutrientLine n={portionNutrients(food.per100g, grams)} />}

      <div className="row spread">
        <button className="btn" type="button" disabled={!valid} onClick={() => valid && onConfirm(grams, starred)}>
          {confirmLabel}
        </button>
        <button className="btn" data-variant="quiet" type="button" onClick={onBack}>
          Back
        </button>
      </div>
    </div>
  );
}

function QuickAdd({ initialName, confirmLabel, onConfirm }: {
  initialName: string;
  confirmLabel: string;
  onConfirm: (item: MealItem) => void;
}) {
  const [name, setName] = useState(initialName);
  const [n, setN] = useState<Partial<Nutrients>>({});
  const set = (key: keyof Nutrients) => (value: number | undefined) => setN((prev) => ({ ...prev, [key]: value }));
  const valid = name.trim() !== "" && n.kcal !== undefined;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <p className="chart-note" style={{ margin: 0 }}>
        For something no database has — a restaurant dish, a market stall, a family recipe. Type what the menu or packet
        says; anything you don't know counts as zero.
      </p>
      <div className="field">
        <label htmlFor="quick-name">What was it</label>
        <input id="quick-name" value={name} maxLength={160} onChange={(e) => setName(e.target.value)} placeholder="Döner Kebab" />
      </div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="quick-kcal">kcal</label>
          <NumberField id="quick-kcal" value={n.kcal} onChange={set("kcal")} max={20000} />
        </div>
        <div className="field">
          <label htmlFor="quick-protein">Protein g</label>
          <NumberField id="quick-protein" value={n.proteinG} onChange={set("proteinG")} max={5000} />
        </div>
        <div className="field">
          <label htmlFor="quick-carbs">Carbs g</label>
          <NumberField id="quick-carbs" value={n.carbsG} onChange={set("carbsG")} max={5000} />
        </div>
        <div className="field">
          <label htmlFor="quick-fat">Fat g</label>
          <NumberField id="quick-fat" value={n.fatG} onChange={set("fatG")} max={5000} />
        </div>
        <div className="field">
          <label htmlFor="quick-fiber">Fibre g</label>
          <NumberField id="quick-fiber" value={n.fiberG} onChange={set("fiberG")} max={5000} />
        </div>
      </div>
      <div className="row">
        <button
          className="btn"
          type="button"
          disabled={!valid}
          onClick={() =>
            onConfirm(
              quickItem(
                name.trim(),
                { kcal: n.kcal ?? 0, proteinG: n.proteinG ?? 0, carbsG: n.carbsG ?? 0, fatG: n.fatG ?? 0, fiberG: n.fiberG ?? 0 },
                newId,
              ),
            )
          }
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}

/**
 * Finding a food and saying how much of it.
 *
 * One dialog for logging a food and for adding an ingredient to a plate, so the
 * two can never drift apart. Search covers the bundled BLS table (offline) and,
 * on request, products sold in German shops; the barcode tab reads a packet;
 * quick add takes totals typed from a menu.
 */
export function FoodPicker({
  title,
  initialQuery = "",
  confirmLabel = "Add",
  onPick,
  onPickSaved,
  onClose,
}: {
  title: string;
  initialQuery?: string | undefined;
  confirmLabel?: string | undefined;
  onPick: (item: MealItem) => void;
  /** Offered only when logging, not when building a plate. */
  onPickSaved?: ((meal: SavedMeal) => void) | undefined;
  onClose: () => void;
}) {
  const { meals, favoriteFoods, savedMeals, deleteSavedMeal, saveFavoriteFood, deleteFavoriteFood } = useData();
  const online = useOnline();
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<Tab>("search");
  const [query, setQuery] = useState(initialQuery);
  const [bls, setBls] = useState<Food[] | null>(null);
  const [blsError, setBlsError] = useState<string | null>(null);
  const [products, setProducts] = useState<{ query: string; foods: Food[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Food | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const [missing, setMissing] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el !== null && !el.open) el.showModal();
    // showModal() focuses the first control -- the close button -- which beats
    // React's autoFocus; typing should land in the search.
    searchRef.current?.focus();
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

  useEffect(() => {
    loadBls()
      .then(setBls)
      .catch((e: unknown) => setBlsError(e instanceof Error ? e.message : "The food table couldn't be loaded."));
  }, []);

  const results = useMemo(() => (bls === null ? [] : searchFoods(bls, query)), [bls, query]);
  const recent = useMemo(() => recentFoods(meals), [meals]);

  function choose(food: Food | FavoriteFood) {
    setError(null);
    setChosen({ ...food } as Food);
  }

  async function findProducts() {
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

  const onCode = useCallback(async (code: string) => {
    setBusy(true);
    setError(null);
    setMissing(null);
    try {
      const food = await lookupBarcode(code);
      if (food === null) setMissing(code);
      else setChosen(food);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That barcode couldn't be looked up.");
    } finally {
      setBusy(false);
    }
  }, []);

  const startGrams = (food: Food) => lastPortion(meals, food.source, food.code) ?? food.servingGrams ?? 100;

  return (
    <dialog className="modal picker-modal" ref={ref} aria-labelledby="picker-title">
      <div className="tape" />
      <div className="modal-body stack picker-body" style={{ gap: 14 }}>
        <div>
          <p className="eyebrow">Food</p>
          <h2 id="picker-title" className="chart-title">
            {title}
          </h2>
        </div>
        <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>
          ✕
        </button>

        {chosen !== null ? (
          <Portion
            key={`${chosen.source}:${chosen.code}`}
            food={chosen}
            initialGrams={startGrams(chosen)}
            confirmLabel={confirmLabel}
            onBack={() => {
              setChosen(null);
              setScanKey((k) => k + 1);
            }}
            onConfirm={(g, starred) => {
              // The pick first: callers keep it before anything can remount them.
              onPick(itemFromFood(chosen, g, newId));
              const fav = favoriteFor(favoriteFoods, chosen);
              if (starred && fav === undefined) void saveFavoriteFood(favoriteFrom(chosen, newId));
              if (!starred && fav !== undefined) void deleteFavoriteFood(fav.id);
            }}
          />
        ) : (
          <>
            <div className="toggle" role="group" aria-label="How to find it">
              {(
                [
                  ["search", "Search"],
                  ["barcode", "Barcode"],
                  ["quick", "Quick add"],
                ] as const
              ).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}>
                  {label}
                </button>
              ))}
            </div>

            {error !== null && (
              <p className="notice" data-tone="error" role="alert">
                {error}
              </p>
            )}

            {tab === "search" && (
              <div className="stack" style={{ gap: 12 }}>
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  placeholder="Haferflocken, chicken breast, Skyr…"
                  aria-label="Search foods"
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setProducts(null);
                  }}
                />

                {query.trim() === "" ? (
                  <>
                    {onPickSaved !== undefined && savedMeals.length > 0 && (
                      <section className="stack" style={{ gap: 6 }}>
                        <p className="eyebrow" style={{ margin: 0 }}>
                          My meals
                        </p>
                        <ul className="food-list">
                          {savedMeals.map((m) => (
                            <li key={m.id} className="food-row-with-action">
                              <button type="button" className="food-row" onClick={() => onPickSaved(m)}>
                                <span className="food-row-name">
                                  {m.name}
                                  <span className="food-row-sub">
                                    {m.items.length} {m.items.length === 1 ? "food" : "foods"}
                                  </span>
                                </span>
                                <span className="food-row-figures">{fmtKcal(mealNutrients(m).kcal)} kcal</span>
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label={`Forget ${m.name}`}
                                onClick={() => void deleteSavedMeal(m.id)}
                              >
                                ✕
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                    {favoriteFoods.length > 0 && (
                      <section className="stack" style={{ gap: 6 }}>
                        <p className="eyebrow" style={{ margin: 0 }}>
                          Favourites
                        </p>
                        <ul className="food-list">
                          {favoriteFoods.map((f) => (
                            <FoodRow key={f.id} food={f} onPick={() => choose(f)} />
                          ))}
                        </ul>
                      </section>
                    )}
                    {recent.length > 0 && (
                      <section className="stack" style={{ gap: 6 }}>
                        <p className="eyebrow" style={{ margin: 0 }}>
                          Recent
                        </p>
                        <ul className="food-list">
                          {recent.map((f) => (
                            <FoodRow key={`${f.source}:${f.code}`} food={f} onPick={() => choose(f)} />
                          ))}
                        </ul>
                      </section>
                    )}
                    {favoriteFoods.length === 0 && recent.length === 0 && (
                      <p className="hint">
                        Type a food in German or English. Generic foods come from the German national food table and
                        work offline; packaged products can be searched or scanned.
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    {blsError !== null && <p className="notice" data-tone="error">{blsError}</p>}
                    {bls === null && blsError === null && (
                      <p className="hint row">
                        <Spinner size={16} /> Loading the food table…
                      </p>
                    )}
                    {bls !== null && results.length === 0 && <p className="hint">Nothing in the food table matches.</p>}
                    {results.length > 0 && (
                      <section className="stack" style={{ gap: 6 }}>
                        <p className="eyebrow" style={{ margin: 0 }}>
                          Food table (BLS)
                        </p>
                        <ul className="food-list">
                          {results.map((f) => (
                            <FoodRow key={f.code} food={f} onPick={() => choose(f)} />
                          ))}
                        </ul>
                      </section>
                    )}

                    {products?.query === query ? (
                      <section className="stack" style={{ gap: 6 }}>
                        <p className="eyebrow" style={{ margin: 0 }}>
                          Products · Open Food Facts
                        </p>
                        {products.foods.length === 0 ? (
                          <p className="hint">No products found. Try the brand name, or scan the barcode.</p>
                        ) : (
                          <ul className="food-list">
                            {products.foods.map((f) => (
                              <FoodRow key={f.code} food={f} onPick={() => choose(f)} />
                            ))}
                          </ul>
                        )}
                      </section>
                    ) : (
                      <button
                        className="btn"
                        data-variant="quiet"
                        type="button"
                        disabled={busy || !online || query.trim().length < 2}
                        onClick={() => void findProducts()}
                      >
                        {busy ? "Searching…" : online ? `Search products for “${query.trim()}”` : "Product search needs a connection"}
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {tab === "barcode" && (
              <div className="stack" style={{ gap: 12 }}>
                {missing !== null ? (
                  <>
                    <p className="notice">
                      {missing} isn't in Open Food Facts yet. Add it by hand from the label — or scan another.
                    </p>
                    <div className="row">
                      <button className="btn" type="button" onClick={() => setTab("quick")}>
                        Add by hand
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

            {tab === "quick" && (
              <QuickAdd initialName={query.trim()} confirmLabel={confirmLabel} onConfirm={onPick} />
            )}
          </>
        )}

        <p className="source" style={{ margin: 0 }}>
          {BLS_CITATION}. Products: Open Food Facts, ODbL.
        </p>
      </div>
    </dialog>
  );
}
