import { NutrientLine } from "./FoodPicker.js";
import { NumberField } from "./NumberField.js";
import { grams as fmtGrams, itemNutrients, kcal as fmtKcal, mealNutrients } from "../lib/nutrition.js";
import type { MealItem } from "../storage/types.js";

/**
 * The foods on a plate, each with its portion, and their total.
 *
 * Shared by a logged meal and a saved one, so a plate reads and edits the same
 * way whichever it is.
 */
export function IngredientList({
  items,
  onGrams,
  onRemove,
}: {
  items: MealItem[];
  onGrams: (itemId: string, grams: number | undefined) => void;
  onRemove: (itemId: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <>
      <ul className="ingredient-list">
        {items.map((item) => {
          const n = itemNutrients(item);
          return (
            <li key={item.id} className="ingredient">
              <span className="ingredient-name">
                {item.name}
                {item.brand !== undefined && <span className="food-row-sub">{item.brand}</span>}
              </span>
              {item.grams !== undefined ? (
                <span className="ingredient-grams">
                  <NumberField
                    value={item.grams}
                    onChange={(g) => onGrams(item.id, g)}
                    max={5000}
                    ariaLabel={`Grams of ${item.name}`}
                    className="set-input"
                  />
                  <span className="hint">g</span>
                </span>
              ) : (
                <span className="hint">as typed</span>
              )}
              <span className="ingredient-figures">
                {fmtKcal(n.kcal)} kcal
                <span>P {fmtGrams(n.proteinG)} g</span>
              </span>
              <button
                type="button"
                className="icon-btn set-remove"
                aria-label={`Remove ${item.name}`}
                onClick={() => onRemove(item.id)}
              >
                ✕
              </button>
            </li>
          );
        })}
      </ul>
      <div className="meal-total">
        <span className="eyebrow" style={{ margin: 0 }}>
          Total
        </span>
        <NutrientLine n={mealNutrients({ items })} />
      </div>
    </>
  );
}

/** A portion change, applied only when it is a usable weight. */
export function withGrams(items: MealItem[], itemId: string, grams: number | undefined): MealItem[] {
  return items.map((i) => (i.id === itemId && grams !== undefined && grams > 0 ? { ...i, grams } : i));
}
