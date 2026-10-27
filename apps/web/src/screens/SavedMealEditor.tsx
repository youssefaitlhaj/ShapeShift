import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { FoodPicker } from "../components/FoodPicker.js";
import { IngredientList, withGrams } from "../components/IngredientList.js";
import { useAuth } from "../auth.js";
import { useData } from "../data.js";
import { copyItems } from "../lib/nutrition.js";
import { readMealDraft, writeMealDraft } from "../storage/mealDrafts.js";
import type { MealItem, SavedMeal } from "../storage/types.js";

const newId = () => crypto.randomUUID();

interface Draft {
  name: string;
  items: MealItem[];
}

const BLANK: Draft = { name: "", items: [] };

function fromSaved(meal: SavedMeal | undefined): Draft {
  return meal === undefined ? BLANK : { name: meal.name, items: meal.items };
}

/**
 * A saved meal: a name and its foods, nothing about when.
 *
 * Kept as a draft in the session like a meal being logged, since starring a
 * food in the picker remounts every screen -- see `mealDrafts.ts`.
 */
export function SavedMealEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { savedMeals, saveSavedMeal, deleteSavedMeal } = useData();
  const existing = id === undefined ? undefined : savedMeals.find((m) => m.id === id);
  const owner = user?.id ?? "signed-out";
  const key = `saved.${id ?? "new"}`;

  const [draft, setDraftState] = useState<Draft>(() => readMealDraft<Draft>(owner, key) ?? fromSaved(existing));
  const [picking, setPicking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setDraft(update: (d: Draft) => Draft) {
    setDraftState((d) => {
      const next = update(d);
      writeMealDraft(owner, key, next);
      return next;
    });
  }

  if (id !== undefined && existing === undefined) {
    return (
      <div className="card empty">
        <h2>That meal isn't here</h2>
        <p>It may have been deleted on another device.</p>
        <Link className="btn" to="/nutrition/my-meals">
          Back to my meals
        </Link>
      </div>
    );
  }

  const unsaved = JSON.stringify(draft) !== JSON.stringify(fromSaved(existing));
  const name = draft.name.trim();
  const valid = name !== "" && draft.items.length > 0;

  function leave() {
    writeMealDraft(owner, key, null);
    navigate("/nutrition/my-meals");
  }

  async function save() {
    if (!valid) return;
    setError(null);
    try {
      writeMealDraft(owner, key, null);
      // The write remounts this screen, so the navigation goes in the same tick.
      const write = saveSavedMeal({ id: existing?.id ?? newId(), name: name.slice(0, 80), items: draft.items.slice(0, 60) });
      navigate("/nutrition/my-meals");
      await write;
    } catch (e) {
      setError(e instanceof Error ? e.message : "The meal couldn't be saved.");
    }
  }

  function remove() {
    if (existing === undefined) return;
    writeMealDraft(owner, key, null);
    void deleteSavedMeal(existing.id);
    navigate("/nutrition/my-meals");
  }

  return (
    <div className="stack">
      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      {unsaved && existing !== undefined && (
        <div className="notice row spread" role="status">
          <span>You have changes to this meal that aren't saved yet.</span>
          <button
            className="btn"
            data-variant="quiet"
            type="button"
            onClick={() => {
              writeMealDraft(owner, key, null);
              setDraftState(fromSaved(existing));
            }}
          >
            Discard changes
          </button>
        </div>
      )}

      <section className="card stack" style={{ gap: 14 }}>
        <div className="field">
          <label htmlFor="saved-meal-name">Name</label>
          <input
            id="saved-meal-name"
            value={draft.name}
            maxLength={80}
            placeholder="My usual breakfast"
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          />
        </div>
      </section>

      <section className="card stack" style={{ gap: 12 }}>
        <div className="row spread">
          <h2 className="chart-title">What's in it</h2>
          <button className="btn" type="button" disabled={draft.items.length >= 60} onClick={() => setPicking(true)}>
            Add food
          </button>
        </div>
        {draft.items.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>
            Add each food with the portion you usually have. You can still change the portions each time you log it.
          </p>
        ) : (
          <IngredientList
            items={draft.items}
            onGrams={(itemId, g) => setDraft((d) => ({ ...d, items: withGrams(d.items, itemId, g) }))}
            onRemove={(itemId) => setDraft((d) => ({ ...d, items: d.items.filter((i) => i.id !== itemId) }))}
          />
        )}
      </section>

      <section className="card row spread">
        <div className="row">
          <button className="btn" type="button" disabled={!valid} onClick={() => void save()}>
            {existing === undefined ? "Save meal" : "Save changes"}
          </button>
          <button className="btn" data-variant="quiet" type="button" onClick={leave}>
            Cancel
          </button>
        </div>
        {existing !== undefined && (
          <button className="btn" data-variant="quiet" data-tone="danger" type="button" onClick={() => setConfirmDelete(true)}>
            Delete
          </button>
        )}
      </section>
      {!valid && (draft.items.length > 0 || name !== "") && (
        <p className="hint" style={{ margin: 0 }}>
          {name === "" ? "Give it a name to save it." : "Add at least one food to save it."}
        </p>
      )}

      {picking && (
        <FoodPicker
          title="Add a food"
          onPick={(item) => {
            setDraft((d) => ({ ...d, items: [...d.items, item] }));
            setPicking(false);
          }}
          onPickSaved={(saved) => {
            setDraft((d) => ({ ...d, items: [...d.items, ...copyItems(saved.items, newId)] }));
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}

      {confirmDelete && existing !== undefined && (
        <ConfirmDialog
          eyebrow="My meals"
          title={`Delete ${existing.name}?`}
          confirmLabel="Delete"
          tone="danger"
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        >
          It's removed from your meals. Days you already logged it on keep it.
        </ConfirmDialog>
      )}
    </div>
  );
}
