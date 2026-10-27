import { sumNutrients } from "@shapeshift/core";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { DateField } from "../components/DateField.js";
import { FoodPicker } from "../components/FoodPicker.js";
import { IntakeMeters } from "../components/IntakeMeters.js";
import { MealPhoto } from "../components/MealPhoto.js";
import { useData } from "../data.js";
import { EnergyAvailabilityNotice } from "../components/TargetNotices.js";
import { nutritionTargets } from "../lib/targets.js";
import { formatDate } from "../lib/format.js";
import { dayDrinkNutrients, drinkDay, drinkGoalMl, volume } from "../lib/drinks.js";
import {
  SLOTS,
  SLOT_LABEL,
  addDays,
  copyItems,
  dayMeals,
  dayNutrients,
  grams,
  kcal,
  localToday,
  mealNutrients,
  mealTitle,
} from "../lib/nutrition.js";
import type { MealItem, MealSlot, Phase, ReadyProfile, SavedMeal } from "../storage/types.js";

const newId = () => crypto.randomUUID();

/**
 * One day of eating, slot by slot, against the targets the Targets tab
 * calculates. Any day can be opened -- yesterday's forgotten dinner included.
 */
export function FoodLog({ profile, phase }: { profile: ReadyProfile; phase: Phase }) {
  const { meals, drinkLogs, latest, saveMeal } = useData();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const today = localToday();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") ?? "") ? params.get("date")! : today;
  const [adding, setAdding] = useState<MealSlot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setDate = (next: string) => setParams(next === today ? {} : { date: next }, { replace: true });
  // Targets describe what to eat now, so they come from the phase you are in.
  const plan = nutritionTargets(profile, phase, latest);
  const targets = plan.derived;
  const todays = dayMeals(meals, date);
  // Drinks count too: a protein shake's protein is the day's protein.
  const eaten = sumNutrients([dayNutrients(meals, date), dayDrinkNutrients(drinkLogs, date)]);
  const drunk = drinkDay(drinkLogs, date);
  const drinkGoal = drinkGoalMl(profile);

  async function log(slot: MealSlot, items: MealItem[], name?: string) {
    setError(null);
    try {
      await saveMeal({ id: newId(), eatenOn: date, slot, items, ...(name === undefined ? {} : { name }) });
      setAdding(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That couldn't be saved.");
    }
  }

  const query = `date=${date}`;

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
        <div className="chart-head">
          <div>
            <p className="eyebrow" style={{ margin: 0 }}>
              {date === today ? "Today" : formatDate(date)}
            </p>
            <h2 className="chart-title">
              {kcal(eaten.kcal)} kcal
              {targets !== null && (
                <span className="chart-note" style={{ marginLeft: 8 }}>
                  {eaten.kcal <= targets.calorieTargetKcal
                    ? `${kcal(targets.calorieTargetKcal - eaten.kcal)} left`
                    : `${kcal(eaten.kcal - targets.calorieTargetKcal)} over`}
                </span>
              )}
            </h2>
          </div>
        </div>
        <IntakeMeters eaten={eaten} targets={targets} ironMg={plan.ironMg} />
        {plan.paused !== undefined ? (
          <p className="source" style={{ margin: 0 }}>
            Calorie targets are paused while you're {plan.paused}. See <Link to="/nutrition">Targets</Link>.
          </p>
        ) : targets === null ? (
          <p className="source" style={{ margin: 0 }}>
            <Link to="/log">Log your weight</Link> and the day is measured against your own targets.
          </p>
        ) : (
          <p className="source" style={{ margin: 0 }}>
            Targets from the {phase.name} phase — see <Link to="/nutrition">Targets</Link> for the equations. Protein is the
            ISSN range; fibre the DGE's 30 g for adults.
          </p>
        )}
      </section>

      {date === today && <EnergyAvailabilityNotice targets={plan} profile={profile} compact />}

      {SLOTS.map((slot) => {
        const inSlot = todays.filter((m) => m.slot === slot);
        const slotKcal = inSlot.reduce((n, m) => n + mealNutrients(m).kcal, 0);
        return (
          <section className="card stack" key={slot} style={{ gap: 10 }}>
            <div className="row spread">
              <h2 className="chart-title">
                {SLOT_LABEL[slot]}
                {inSlot.length > 0 && <span className="meal-kcal"> · {kcal(slotKcal)} kcal</span>}
              </h2>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn" type="button" onClick={() => setAdding(slot)}>
                  Add food
                </button>
                <button
                  className="btn"
                  data-variant="quiet"
                  type="button"
                  onClick={() => navigate(`/nutrition/meals/new?${query}&slot=${slot}`)}
                >
                  Photo meal
                </button>
              </div>
            </div>

            {inSlot.length > 0 && (
              <ul className="meal-list">
                {inSlot.map((meal) => {
                  const n = mealNutrients(meal);
                  return (
                    <li key={meal.id}>
                      <Link className="meal-row workout-link" to={`/nutrition/meals/${meal.id}`}>
                        {meal.photoId !== undefined && <MealPhoto id={meal.photoId} className="meal-thumb" />}
                        <span className="meal-row-name">
                          {mealTitle(meal)}
                          {meal.name !== undefined && meal.items.length > 0 && (
                            <span className="food-row-sub">
                              {meal.items.length} {meal.items.length === 1 ? "food" : "foods"}
                            </span>
                          )}
                          {meal.name === undefined && meal.items.length === 1 && meal.items[0]!.grams !== undefined && (
                            <span className="food-row-sub">{meal.items[0]!.grams} g</span>
                          )}
                        </span>
                        <span className="meal-row-figures">
                          {kcal(n.kcal)} kcal
                          <span>P {grams(n.proteinG)} g</span>
                        </span>
                        <span className="chevron" aria-hidden="true">
                          ›
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}

      <section className="card stack" style={{ gap: 10 }}>
        <div className="row spread">
          <h2 className="chart-title">
            Drinks
            {drunk.count > 0 && (
              <span className="meal-kcal">
                {" "}
                · {volume(drunk.ml)} of {volume(drinkGoal)}
                {drunk.kcal >= 1 && ` · ${kcal(drunk.kcal)} kcal`}
              </span>
            )}
          </h2>
          <Link className="btn" to={`/nutrition/drinks${date === today ? "" : `?${query}`}`}>
            {drunk.count > 0 ? "Drinks" : "Add a drink"}
          </Link>
        </div>
      </section>

      {adding !== null && (
        <FoodPicker
          title={`Add to ${SLOT_LABEL[adding].toLowerCase()}`}
          onPick={(item) => void log(adding, [item])}
          onPickSaved={(saved: SavedMeal) => void log(adding, copyItems(saved.items, newId), saved.name)}
          onClose={() => setAdding(null)}
        />
      )}
    </div>
  );
}
