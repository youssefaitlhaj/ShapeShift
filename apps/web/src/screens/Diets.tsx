import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { NutrientLine } from "../components/FoodPicker.js";
import { Spinner } from "../components/Spinner.js";
import { useData } from "../data.js";
import { nutritionTargets } from "../lib/targets.js";
import {
  DIET_DAYS,
  DIET_GOAL_LABEL,
  DIET_SOURCES,
  DIET_TAG_LABEL,
  DIET_TAG_RULE,
  type DietGoal,
  type DietLabel,
  type DietTag,
  type MacroStyle,
  type ScaledDay,
  dietGoalFor,
  filterDays,
  macroStyles,
  mealFromScaled,
  scaleDay,
} from "../lib/diets.js";
import { BLS_CITATION, BLS_URL, type Food, loadBls } from "../lib/foods.js";
import { SLOT_LABEL, grams, kcal, localToday } from "../lib/nutrition.js";
import type { Phase, ReadyProfile } from "../storage/types.js";

const newId = () => crypto.randomUUID();
/** Who can eat it. */
const DIETARY: DietTag[] = ["halal", "vegetarian", "vegan"];
/** How it eats: macro styles read off the numbers, and the two written-in patterns. */
const STYLES: DietLabel[] = ["high-protein", "low-carb", "keto", "low-fat", "mediterranean", "time-restricted"];
const MACRO: ReadonlySet<DietLabel> = new Set<MacroStyle>(["high-protein", "low-carb", "keto", "low-fat"]);

/**
 * Sample days of eating for each goal, sized to your own target.
 *
 * Opens on the goal of the phase you are in. Every day is halal; vegetarian and
 * vegan days are tagged and can be filtered. Copying a meal or a day puts
 * ordinary, editable meals in the log.
 */
export function Diets({ profile, phase }: { profile: ReadyProfile; phase: Phase }) {
  const { latest, saveMeals } = useData();
  const navigate = useNavigate();
  const [goal, setGoal] = useState<DietGoal | "">(dietGoalFor(phase.goal));
  const [tags, setTags] = useState<DietLabel[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [foods, setFoods] = useState<Map<string, Food> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = localToday();

  useEffect(() => {
    loadBls()
      .then((all) => setFoods(new Map(all.map((f) => [f.code, f]))))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "The food table couldn't be loaded."));
  }, []);

  const plan = useMemo(() => nutritionTargets(profile, phase, latest), [profile, phase, latest]);
  const targets = plan.derived;
  // Written-in tags filter before scaling; macro styles only after, since
  // whether a day is keto depends on the size it is shown at.
  const written = tags.filter((t): t is DietTag => !MACRO.has(t));
  const wanted = tags.filter((t): t is MacroStyle => MACRO.has(t));
  const candidates = useMemo(() => filterDays(DIET_DAYS, goal, written), [goal, written.join()]);

  const scaled = useMemo(() => {
    if (foods === null) return new Map<string, ScaledDay>();
    return new Map(
      candidates.map((d) => {
        // Scaled to your target when the goal matches your phase; a cut day
        // viewed during a bulk is shown at its own size, since your bulk
        // target isn't what that day was written for.
        const target = targets !== null && d.goal === dietGoalFor(phase.goal) ? targets.calorieTargetKcal : undefined;
        try {
          return [d.id, scaleDay(d, foods, target)];
        } catch {
          return [d.id, scaleDay(d, foods)];
        }
      }),
    );
  }, [candidates, foods, targets, phase.goal]);

  const styled = new Map([...scaled].map(([id, s]) => [id, macroStyles(s.nutrients)]));
  const days = candidates.filter((d) => {
    const own = styled.get(d.id);
    return own !== undefined && wanted.every((w) => own.includes(w));
  });

  function toggleTag(tag: DietLabel) {
    setTags((t) => (t.includes(tag) ? t.filter((x) => x !== tag) : [...t, tag]));
  }

  async function copy(day: ScaledDay, mealIndexes: number[]) {
    setError(null);
    const created = mealIndexes.map((i) => mealFromScaled(day.meals[i]!, today, newId));
    try {
      // Navigate in the same tick as the writes -- see ProgramLibrary.add.
      const saving = saveMeals(created);
      window.scrollTo(0, 0);
      navigate("/nutrition/log");
      await saving;
    } catch (e) {
      setError(e instanceof Error ? e.message : "The meals couldn't be added.");
    }
  }

  return (
    <div className="stack">
      <section className="card stack" style={{ gap: 14 }}>
        <div className="field">
          <span className="legend">Goal</span>
          <div className="toggle" role="group" aria-label="Goal">
            {(["cut", "maintain", "bulk"] as const).map((g) => (
              <button key={g} type="button" aria-pressed={goal === g} onClick={() => setGoal(goal === g ? "" : g)}>
                {DIET_GOAL_LABEL[g]}
              </button>
            ))}
          </div>
        </div>
        {(
          [
            ["Dietary", DIETARY],
            ["Style", STYLES],
          ] as const
        ).map(([caption, labels]) => (
          <div className="field" key={caption}>
            <span className="legend">{caption}</span>
            <div className="chips">
              {labels.map((t) => (
                <button
                  key={t}
                  type="button"
                  className="chip"
                  title={DIET_TAG_RULE[t]}
                  aria-pressed={tags.includes(t)}
                  onClick={() => toggleTag(t)}
                >
                  {DIET_TAG_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
        ))}
        {tags.length > 0 && (
          <ul className="rule-list">
            {tags.map((t) => (
              <li key={t}>
                <strong>{DIET_TAG_LABEL[t]}</strong> — {DIET_TAG_RULE[t]}
              </li>
            ))}
          </ul>
        )}
        <p className="source" style={{ margin: 0 }}>
          {plan.paused !== undefined ? (
            <>
              Shown at their own size: calorie targets are paused while you're {plan.paused}, so nothing is scaled to
              you. Treat these as ideas, not portions.
            </>
          ) : targets === null ? (
            <>
              Shown at their own size. <Link to="/log">Log your weight</Link> and days for your goal are scaled to your
              calorie target.
            </>
          ) : (
            <>
              {DIET_GOAL_LABEL[dietGoalFor(phase.goal)]} days are scaled to your {kcal(targets.calorieTargetKcal)} kcal
              target — every portion by the same factor, so each day keeps its balance. Others are shown as written.
            </>
          )}
        </p>
      </section>

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      {foods === null && error === null && (
        <p className="hint row">
          <Spinner size={16} /> Loading the food table…
        </p>
      )}

      {foods !== null && days.length === 0 && (
        <div className="card empty">
          <h2>Nothing matches</h2>
          <p>
            No day for this goal fits every filter you chose
            {wanted.includes("keto") ? " — keto days only count as keto while they stay under 50 g of carbohydrate at your size" : ""}.
            Remove a filter or try another goal.
          </p>
        </div>
      )}

      {days.map((day) => {
        const s = scaled.get(day.id);
        if (s === undefined) return null;
        const expanded = open === day.id;
        const protein = targets === null ? null : targets.protein;
        const scaledToYou = s.factor !== 1;
        return (
          <article className="card stack" key={day.id} style={{ gap: 12 }}>
            <div className="chart-head">
              <div style={{ minWidth: 0 }}>
                <p className="eyebrow" style={{ margin: 0 }}>
                  {DIET_GOAL_LABEL[day.goal]}
                  {scaledToYou && " · sized for you"}
                </p>
                <h2 className="chart-title">{day.name}</h2>
              </div>
            </div>
            <div className="program-tags">
              {[...day.tags, ...(styled.get(day.id) ?? [])].map((t) => (
                <span key={t} className="pill" data-tag={t} title={DIET_TAG_RULE[t]}>
                  {DIET_TAG_LABEL[t]}
                </span>
              ))}
              <span className="pill">{day.meals.length} meals</span>
              {day.window !== undefined && <span className="pill">Eat {day.window}</span>}
            </div>
            <p className="chart-note" style={{ margin: 0 }}>
              {day.summary}
            </p>
            <NutrientLine n={s.nutrients} />
            {protein !== null && day.goal === dietGoalFor(phase.goal) && (
              <p className="hint" style={{ margin: 0 }}>
                {s.nutrients.proteinG < protein.minGrams
                  ? `Protein ${Math.round(protein.minGrams - s.nutrients.proteinG)} g under your ${Math.round(protein.minGrams)} g floor — add a portion of skyr, tofu or lentils.`
                  : s.nutrients.proteinG > protein.maxGrams
                    ? `Protein ${Math.round(s.nutrients.proteinG - protein.maxGrams)} g above your ${Math.round(protein.minGrams)}–${Math.round(protein.maxGrams)} g range — the ISSN sees no harm in that, but a smaller protein portion frees calories for carbs.`
                    : `Protein inside your ${Math.round(protein.minGrams)}–${Math.round(protein.maxGrams)} g range.`}
              </p>
            )}

            <div className="row">
              <button
                className="btn"
                data-variant={expanded ? "quiet" : undefined}
                type="button"
                aria-expanded={expanded}
                aria-controls={`day-${day.id}`}
                onClick={() => setOpen(expanded ? null : day.id)}
              >
                {expanded ? "Hide meals" : "View meals"}
              </button>
              <button className="btn" data-variant="quiet" type="button" onClick={() => void copy(s, s.meals.map((_, i) => i))}>
                Add the whole day to today
              </button>
            </div>

            {expanded && (
              <div className="stack" id={`day-${day.id}`} style={{ gap: 10 }}>
                {s.meals.map((meal, i) => (
                  <div className="pick" data-on="true" key={`${meal.slot}-${i}`}>
                    <div className="pick-head" style={{ cursor: "default" }}>
                      <span className="pick-title">{meal.name}</span>
                      <span className="pick-days">
                        {SLOT_LABEL[meal.slot]} · {kcal(meal.nutrients.kcal)} kcal
                      </span>
                    </div>
                    <ol className="pick-lifts">
                      {meal.items.map((item) => (
                        <li key={item.food.code}>
                          <span>
                            {item.food.name}
                            {item.food.altName !== undefined && <span className="food-row-sub">{item.food.altName}</span>}
                          </span>
                          <span className="pick-dose">{item.count ?? `${item.grams} g`}</span>
                        </li>
                      ))}
                    </ol>
                    <div className="row spread pick-foot">
                      <span className="hint">
                        P {grams(meal.nutrients.proteinG)} g · C {grams(meal.nutrients.carbsG)} g · F {grams(meal.nutrients.fatG)} g
                      </span>
                      <button className="btn" data-variant="quiet" type="button" onClick={() => void copy(s, [i])}>
                        Add to today
                      </button>
                    </div>
                  </div>
                ))}
                <p className="hint" style={{ margin: 0 }}>
                  Weights are raw, as bought: dry rice and pasta, uncooked meat. Meat and poultry from a halal butcher.
                </p>
              </div>
            )}
          </article>
        );
      })}

      <p className="source">
        Foods and values: <a href={BLS_URL}>{BLS_CITATION}</a>. The days are composed for ShapeShift following{" "}
        {DIET_SOURCES.map((src, i) => (
          <span key={src.url}>
            {i > 0 && " and "}
            <a href={src.url} target="_blank" rel="noopener noreferrer">
              {src.label}
            </a>
          </span>
        ))}
        . A guide, not a prescription — talk to a doctor or dietitian about a medical diet.
      </p>
    </div>
  );
}
