import { Link } from "react-router-dom";
import { useData } from "../data.js";
import { grams, kcal, mealNutrients } from "../lib/nutrition.js";

/**
 * Meals kept to log again: built here from scratch, or kept from the log with
 * "Also keep it in my meals". Logging one is a tap under Add food.
 */
export function MyMeals() {
  const { savedMeals } = useData();

  return (
    <div className="stack">
      <div className="row spread">
        <p className="chart-note" style={{ margin: 0 }}>
          Pick any of these under <strong>Add food</strong> in the <Link to="/nutrition/log">food log</Link>, or add one
          to a plate you're putting together.
        </p>
        <Link className="btn" to="/nutrition/my-meals/new">
          New meal
        </Link>
      </div>

      {savedMeals.length === 0 ? (
        <div className="card empty">
          <h2>No meals kept yet</h2>
          <p>Your usual breakfast, a shake and banana, the lunch you take to work — put it together once, log it in a tap.</p>
          <Link className="btn" to="/nutrition/my-meals/new">
            Make your first
          </Link>
        </div>
      ) : (
        <section className="card stack" style={{ gap: 10 }}>
          <ul className="meal-list">
            {savedMeals.map((meal) => {
              const n = mealNutrients(meal);
              return (
                <li key={meal.id}>
                  <Link className="meal-row workout-link" to={`/nutrition/my-meals/${meal.id}`}>
                    <span className="meal-row-name">
                      {meal.name}
                      <span className="food-row-sub">
                        {meal.items.map((i) => i.name).join(", ")}
                      </span>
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
        </section>
      )}
    </div>
  );
}
