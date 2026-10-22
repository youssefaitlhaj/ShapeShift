import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { DateField } from "../components/DateField.js";
import { FoodPicker, NutrientLine } from "../components/FoodPicker.js";
import { MealPhoto } from "../components/MealPhoto.js";
import { NumberField } from "../components/NumberField.js";
import { Spinner } from "../components/Spinner.js";
import { useAuth } from "../auth.js";
import { useData } from "../data.js";
import { type DishGuess, MODEL_DOWNLOAD_MB, guessDish, modelIsDownloaded } from "../lib/dishRecognition.js";
import {
  SLOTS,
  SLOT_LABEL,
  copyItems,
  grams as fmtGrams,
  itemNutrients,
  kcal as fmtKcal,
  localToday,
  mealNutrients,
  mealTitle,
  slotForHour,
} from "../lib/nutrition.js";
import { compressPhoto, deletePhoto, savePhoto } from "../storage/photos.js";
import type { Meal, MealItem, MealSlot } from "../storage/types.js";

const newId = () => crypto.randomUUID();

interface Draft {
  name: string;
  eatenOn: string;
  slot: MealSlot;
  notes: string;
  items: MealItem[];
  /** The photo on screen. `data` is set only for one taken in this edit. */
  photo: { id: string; data?: string } | null;
  keep: boolean;
}

/*
 * The draft lives in sessionStorage, written as it changes. Any write anywhere
 * in the app -- starring a food in the picker, a sync arriving -- remounts every
 * screen (see SignedIn in main.tsx), and a plate of six weighed ingredients is
 * too much to lose to that. Session-scoped: it is a draft, not a record.
 */
const draftKey = (id: string) => `shapeshift.mealDraft.${id}`;

function readDraft(id: string): Draft | null {
  try {
    const raw = window.sessionStorage.getItem(draftKey(id));
    return raw === null ? null : (JSON.parse(raw) as Draft);
  } catch {
    return null;
  }
}

function writeDraft(id: string, draft: Draft | null): void {
  try {
    if (draft === null) window.sessionStorage.removeItem(draftKey(id));
    else window.sessionStorage.setItem(draftKey(id), JSON.stringify(draft));
  } catch {
    // A full session store costs the safety net, not the edit.
  }
}

/** When and which editor last unmounted -- a remount follows within moments. */
let lastUnmount: { key: string; at: number } | null = null;

function fromMeal(meal: Meal): Draft {
  return {
    name: meal.name ?? "",
    eatenOn: meal.eatenOn,
    slot: meal.slot,
    notes: meal.notes ?? "",
    items: meal.items,
    photo: meal.photoId === undefined ? null : { id: meal.photoId },
    keep: false,
  };
}

/**
 * A plate: a photo of it, and what is on it gram by gram.
 *
 * The photo is a record of the meal and, optionally, a hint: a model on this
 * device suggests what the dish might be, and the suggestion only ever starts a
 * search. The numbers always come from the ingredients -- each scanned, looked
 * up in the food table, or typed from a label.
 */
export function MealEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { meals, saveMeal, deleteMeal, saveSavedMeal } = useData();
  const existing = id === undefined ? undefined : meals.find((m) => m.id === id);
  const key = id ?? "new";

  const fresh = (): Draft => {
    if (existing !== undefined) return fromMeal(existing);
    const slot = params.get("slot");
    return {
      name: "",
      eatenOn: /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") ?? "") ? params.get("date")! : localToday(),
      slot: SLOTS.includes(slot as MealSlot) ? (slot as MealSlot) : slotForHour(new Date().getHours()),
      notes: "",
      items: [],
      photo: null,
      keep: false,
    };
  };
  const [draft, setDraftState] = useState<Draft>(() => readDraft(key) ?? fresh());
  // A draft left behind by walking away, as opposed to one this screen was
  // holding a moment ago when a write remounted it.
  const [restored, setRestored] = useState(() => {
    const saved = readDraft(key);
    const remounted = lastUnmount?.key === key && Date.now() - lastUnmount.at < 2000;
    return saved !== null && !remounted && (saved.items.length > 0 || saved.photo !== null);
  });
  useEffect(
    () => () => {
      lastUnmount = { key, at: Date.now() };
    },
    [key],
  );
  const [picking, setPicking] = useState<{ query: string } | null>(null);
  const [guesses, setGuesses] = useState<DishGuess[] | null>(null);
  const [guessing, setGuessing] = useState<number | "start" | null>(null);
  const [askDownload, setAskDownload] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  // Written synchronously, not in an effect: a remount can land before effects run.
  function setDraft(update: (d: Draft) => Draft) {
    setDraftState((d) => {
      const next = update(d);
      writeDraft(key, next);
      return next;
    });
  }

  if (id !== undefined && existing === undefined) {
    return (
      <div className="card empty">
        <h2>That meal isn't here</h2>
        <p>It may have been deleted on another device.</p>
        <Link className="btn" to="/nutrition/log">
          Back to the log
        </Link>
      </div>
    );
  }

  const back = `/nutrition/log${draft.eatenOn === localToday() ? "" : `?date=${draft.eatenOn}`}`;
  const total = mealNutrients(draft);

  async function onPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) return;
    setError(null);
    try {
      const data = await compressPhoto(file);
      setGuesses(null);
      setDraft((d) => ({ ...d, photo: { id: newId(), data } }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That photo couldn't be used.");
    }
  }

  async function identify(photo: string) {
    setAskDownload(false);
    setGuessing("start");
    setError(null);
    try {
      setGuesses(await guessDish(photo, (f) => setGuessing(f)));
    } catch {
      setError("The dish couldn't be identified on this device. Add the ingredients below instead.");
    } finally {
      setGuessing(null);
    }
  }

  function setGrams(itemId: string, grams: number | undefined) {
    setDraft((d) => ({
      ...d,
      items: d.items.map((i) => (i.id === itemId && grams !== undefined && grams > 0 ? { ...i, grams } : i)),
    }));
  }

  async function save() {
    if (user === null || draft.items.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const photo = draft.photo;
      // The photo goes into IndexedDB first; nothing there remounts the app.
      if (photo?.data !== undefined) await savePhoto(user.id, photo.id, photo.data);
      const meal: Meal = {
        id: existing?.id ?? newId(),
        eatenOn: draft.eatenOn,
        slot: draft.slot,
        items: draft.items,
        ...(draft.name.trim() === "" ? {} : { name: draft.name.trim().slice(0, 80) }),
        ...(draft.notes.trim() === "" ? {} : { notes: draft.notes.trim().slice(0, 1000) }),
        ...(photo === null ? {} : { photoId: photo.id }),
      };
      const replaced = existing?.photoId;
      if (replaced !== undefined && replaced !== photo?.id) void deletePhoto(user.id, replaced);
      writeDraft(key, null);
      // Every write and the navigation in one tick -- the first write remounts this screen.
      const writes = [saveMeal(meal)];
      if (draft.keep) {
        writes.push(saveSavedMeal({ id: newId(), name: mealTitle(meal).slice(0, 80), items: copyItems(meal.items, newId) }));
      }
      navigate(`/nutrition/log${meal.eatenOn === localToday() ? "" : `?date=${meal.eatenOn}`}`);
      await Promise.all(writes);
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : "The meal couldn't be saved.");
    }
  }

  function remove() {
    if (existing === undefined || user === null) return;
    writeDraft(key, null);
    if (existing.photoId !== undefined) void deletePhoto(user.id, existing.photoId);
    void deleteMeal(existing.id);
    navigate(back);
  }

  function cancel() {
    writeDraft(key, null);
    navigate(back);
  }

  const photoData = draft.photo?.data;

  return (
    <div className="stack">
      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      {restored && (
        <div className="notice row spread" role="status">
          <span>This is the meal you were putting together earlier — it hasn't been logged yet.</span>
          <button
            className="btn"
            data-variant="quiet"
            type="button"
            onClick={() => {
              const next = fresh();
              setDraftState(next);
              writeDraft(key, null);
              setGuesses(null);
              setRestored(false);
            }}
          >
            Start over
          </button>
        </div>
      )}

      <section className="card stack" style={{ gap: 14 }}>
        <div className="meal-photo">
          {draft.photo === null ? (
            <div className="meal-photo-empty">
              <p className="chart-note" style={{ margin: 0 }}>
                A photo of the plate, to remember it by — and, if you like, a guess at what it is.
              </p>
              <div className="row">
                <button className="btn" type="button" onClick={() => cameraRef.current?.click()}>
                  Take photo
                </button>
                <button className="btn" data-variant="quiet" type="button" onClick={() => fileRef.current?.click()}>
                  Choose photo
                </button>
              </div>
            </div>
          ) : photoData !== undefined ? (
            <img src={photoData} alt="The meal" />
          ) : (
            <MealPhoto id={draft.photo.id} alt="The meal" />
          )}
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void onPhoto(e)} />
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => void onPhoto(e)} />
        </div>

        {draft.photo !== null && (
          <div className="row">
            {photoData !== undefined && guesses === null && guessing === null && (
              <button
                className="btn"
                type="button"
                onClick={() => (modelIsDownloaded() ? void identify(photoData) : setAskDownload(true))}
              >
                What's on the plate?
              </button>
            )}
            <button className="btn" data-variant="quiet" type="button" onClick={() => cameraRef.current?.click()}>
              Retake
            </button>
            <button
              className="btn"
              data-variant="quiet"
              type="button"
              onClick={() => {
                setGuesses(null);
                setDraft((d) => ({ ...d, photo: null }));
              }}
            >
              Remove photo
            </button>
          </div>
        )}

        {guessing !== null && (
          <p className="hint row" role="status">
            <Spinner size={16} {...(typeof guessing === "number" ? { progress: guessing } : {})} />
            {typeof guessing === "number" && guessing < 1
              ? `Downloading the food model… ${Math.round(guessing * 100)}%`
              : "Looking at the photo…"}
          </p>
        )}

        {guesses !== null && (
          <div className="stack" style={{ gap: 8 }}>
            <p className="eyebrow" style={{ margin: 0 }}>
              It might be
            </p>
            <div className="chips">
              {guesses.map((g) => (
                <button
                  key={g.label}
                  type="button"
                  className="chip"
                  onClick={() => {
                    setDraft((d) => ({ ...d, name: d.name.trim() === "" ? g.label : d.name }));
                    setPicking({ query: g.query });
                  }}
                >
                  {g.label} <span className="chip-note">{Math.round(g.score * 100)}%</span>
                </button>
              ))}
            </div>
            <p className="hint" style={{ margin: 0 }}>
              A guess from the photo alone — it can't see portions. Tap one to search the food table for it, then
              weigh or estimate each part. If it's none of these, add the ingredients yourself.
            </p>
          </div>
        )}

        <div className="field-row">
          <div className="field">
            <label htmlFor="meal-name">Name</label>
            <input
              id="meal-name"
              value={draft.name}
              maxLength={80}
              placeholder="Chicken couscous"
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            />
          </div>
          <div className="field">
            <label htmlFor="meal-date">Day</label>
            <DateField id="meal-date" value={draft.eatenOn} max={localToday()} onChange={(v) => setDraft((d) => ({ ...d, eatenOn: v }))} />
          </div>
        </div>

        <div className="field">
          <span className="legend">Meal</span>
          <div className="toggle" role="group" aria-label="Meal">
            {SLOTS.map((s) => (
              <button key={s} type="button" aria-pressed={draft.slot === s} onClick={() => setDraft((d) => ({ ...d, slot: s }))}>
                {SLOT_LABEL[s]}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card stack" style={{ gap: 12 }}>
        <div className="row spread">
          <h2 className="chart-title">What's on it</h2>
          <button className="btn" type="button" onClick={() => setPicking({ query: "" })}>
            Add ingredient
          </button>
        </div>

        {draft.items.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>
            Add each part with its weight: scan the packet, search the food table, or type it from a label.
          </p>
        ) : (
          <ul className="ingredient-list">
            {draft.items.map((item) => {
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
                        onChange={(g) => setGrams(item.id, g)}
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
                    onClick={() => setDraft((d) => ({ ...d, items: d.items.filter((i) => i.id !== item.id) }))}
                  >
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {draft.items.length > 0 && (
          <div className="meal-total">
            <span className="eyebrow" style={{ margin: 0 }}>
              Total
            </span>
            <NutrientLine n={total} />
          </div>
        )}
      </section>

      <section className="card stack" style={{ gap: 12 }}>
        <div className="field">
          <label htmlFor="meal-notes">Notes</label>
          <textarea
            id="meal-notes"
            value={draft.notes}
            maxLength={1000}
            onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
          />
        </div>
        <label className="check-line">
          <input type="checkbox" checked={draft.keep} onChange={(e) => setDraft((d) => ({ ...d, keep: e.target.checked }))} />
          Also keep it in my meals, to log again in one tap
        </label>
        <div className="row spread">
          <div className="row">
            <button className="btn" type="button" disabled={busy || draft.items.length === 0} onClick={() => void save()}>
              {busy ? "Saving…" : existing === undefined ? "Log meal" : "Save changes"}
            </button>
            <button className="btn" data-variant="quiet" type="button" onClick={cancel}>
              Cancel
            </button>
          </div>
          {existing !== undefined && (
            <button className="btn" data-variant="quiet" data-tone="danger" type="button" onClick={() => setConfirmDelete(true)}>
              Delete
            </button>
          )}
        </div>
      </section>

      {picking !== null && (
        <FoodPicker
          title="Add an ingredient"
          initialQuery={picking.query}
          onPick={(item) => {
            setDraft((d) => ({ ...d, items: [...d.items, item] }));
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      )}

      {askDownload && photoData !== undefined && (
        <ConfirmDialog
          eyebrow="On this device"
          title="Download the food model?"
          confirmLabel={`Download ${MODEL_DOWNLOAD_MB} MB`}
          onConfirm={() => void identify(photoData)}
          onCancel={() => setAskDownload(false)}
        >
          <p style={{ marginTop: 0 }}>
            Recognising a dish runs entirely on your phone — the photo isn't uploaded anywhere for it. That needs a{" "}
            {MODEL_DOWNLOAD_MB} MB model, downloaded once and kept for next time. Wi-Fi is a good idea.
          </p>
          <p style={{ marginBottom: 0 }}>
            It knows 101 common dishes (Food-101) and guesses which one this is. It doesn't weigh anything: the
            numbers still come from the ingredients you add.
          </p>
        </ConfirmDialog>
      )}

      {confirmDelete && (
        <ConfirmDialog
          eyebrow="Meal"
          title="Delete this meal?"
          confirmLabel="Delete"
          tone="danger"
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        >
          {mealTitle(draft)} and its photo are removed from {draft.eatenOn === localToday() ? "today" : "that day"}.
        </ConfirmDialog>
      )}
    </div>
  );
}
