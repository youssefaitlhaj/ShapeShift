import { type FormEvent, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useData } from "../data.js";
import { derive } from "../lib/derive.js";
import {
  fmt,
  label,
  lengthIn,
  lengthLabel,
  massIn,
  massLabel,
  todayIso,
} from "../lib/format.js";
import type { Entry, Phase, Profile } from "../storage/types.js";

type Draft = Record<string, string>;

const COMPOSITION: Array<[keyof Entry, string, string]> = [
  ["neckCm", "Neck", "Just below the larynx, shoulders relaxed."],
  ["waistCm", "Waist", "At the navel, after a normal breath out."],
  ["hipCm", "Hip", "At the widest point."],
];

const SHAPE: Array<[keyof Entry, string]> = [
  ["chestCm", "Chest"],
  ["shouldersCm", "Shoulders"],
  ["leftArmCm", "Left arm"],
  ["rightArmCm", "Right arm"],
  ["leftThighCm", "Left thigh"],
  ["rightThighCm", "Right thigh"],
  ["leftCalfCm", "Left calf"],
  ["rightCalfCm", "Right calf"],
];

function num(draft: Draft, key: string): number | undefined {
  const raw = draft[key];
  if (raw === undefined || raw.trim() === "") return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function LogEntry({ profile }: { profile: Profile }) {
  const { saveEntry, latest, phases, phaseOf } = useData();
  const navigate = useNavigate();
  const units = profile.unitSystem;

  const [recordedAt, setRecordedAt] = useState(todayIso());
  const [draft, setDraft] = useState<Draft>({});
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function set(key: string, value: string) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  // Build the entry the form currently describes, so the preview below is the
  // real thing rather than a separate approximation of it.
  const candidate = useMemo<Entry | null>(() => {
    const weight = num(draft, "weight");
    if (weight === undefined || weight <= 0) return null;

    const entry: Entry = {
      id: "preview",
      recordedAt,
      weightKg: massIn(weight, units),
    };
    for (const [key] of [...COMPOSITION, ...SHAPE]) {
      const value = num(draft, key as string);
      if (value !== undefined && value > 0) {
        (entry as unknown as Record<string, unknown>)[key as string] = lengthIn(value, units);
      }
    }
    return entry;
  }, [draft, recordedAt, units]);

  // The phase follows the date you pick, so back-dating an entry into an older
  // block shows that block's targets rather than today's.
  const phaseForEntry: Phase | null = useMemo(
    () => phaseOf({ id: "preview", recordedAt, weightKg: 0 }),
    [phaseOf, recordedAt],
  );

  const preview = useMemo(() => {
    if (candidate === null || phaseForEntry === null) return null;
    try {
      return derive(profile, phaseForEntry, candidate);
    } catch {
      return null;
    }
  }, [candidate, profile, phaseForEntry]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (candidate === null) {
      setError("Enter your weight — everything else is optional.");
      return;
    }
    await saveEntry({
      ...candidate,
      id: crypto.randomUUID(),
      ...(notes.trim() !== "" ? { notes: notes.trim() } : {}),
    });
    navigate("/");
  }

  const needsHip = profile.sex === "female";

  return (
    <form className="stack" onSubmit={onSubmit}>
      <div className="card stack" style={{ gap: 16 }}>
        <div className="field-row">
          <div className="field">
            <label htmlFor="date">Date</label>
            <input
              id="date"
              type="date"
              value={recordedAt}
              max={todayIso()}
              onChange={(e) => setRecordedAt(e.target.value)}
            />
            {phaseForEntry !== null && phases.length > 0 && (
              <span className="hint">Falls in “{phaseForEntry.name}”.</span>
            )}
          </div>
          <div className="field">
            <label htmlFor="weight">Weight ({massLabel(units)})</label>
            <input
              id="weight"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              value={draft["weight"] ?? ""}
              onChange={(e) => set("weight", e.target.value)}
              required
              autoFocus
            />
          </div>
        </div>
      </div>

      <fieldset className="card stack" style={{ gap: 16 }}>
        <div>
          <p className="eyebrow">Body composition</p>
          <p className="chart-note">
            These three turn the scale number into muscle and fat. Without them the app can only
            show weight and BMI.
          </p>
        </div>
        <div className="field-row">
          {COMPOSITION.filter(([key]) => key !== "hipCm" || needsHip).map(([key, name, hint]) => (
            <div className="field" key={key as string}>
              <label htmlFor={key as string}>
                {name} ({lengthLabel(units)})
              </label>
              <input
                id={key as string}
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                value={draft[key as string] ?? ""}
                onChange={(e) => set(key as string, e.target.value)}
              />
              <span className="hint">{hint}</span>
            </div>
          ))}
        </div>
      </fieldset>

      <fieldset className="card stack" style={{ gap: 16 }}>
        <div>
          <p className="eyebrow">Shape</p>
          <p className="chart-note">
            Optional, and the most direct record of change per body part. Measure relaxed and at the
            same spot each time.
          </p>
        </div>
        <div className="field-row">
          {SHAPE.map(([key, name]) => (
            <div className="field" key={key as string}>
              <label htmlFor={key as string}>
                {name} ({lengthLabel(units)})
              </label>
              <input
                id={key as string}
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                value={draft[key as string] ?? ""}
                onChange={(e) => set(key as string, e.target.value)}
              />
            </div>
          ))}
        </div>
      </fieldset>

      <div className="card field">
        <label htmlFor="notes">Notes</label>
        <textarea
          id="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Training block, sleep, anything that explains the numbers later."
        />
      </div>

      {/* The preview is computed by the same engine that will store the entry,
          so what you see before saving is exactly what gets saved. */}
      {preview !== null && (
        <section className="card stack" style={{ gap: 10 }}>
          <p className="eyebrow">This entry works out as</p>
          <div className="row" style={{ gap: 22 }}>
            <span>
              <strong style={{ fontFamily: "var(--mono)" }}>{fmt(preview.bmi)}</strong> BMI ·{" "}
              {label(preview.bmiCategory)}
            </span>
            {preview.bodyFatPercent !== undefined && (
              <span>
                <strong style={{ fontFamily: "var(--mono)" }}>
                  {fmt(preview.bodyFatPercent)}%
                </strong>{" "}
                body fat
              </span>
            )}
            {preview.leanMassKg !== undefined && (
              <span>
                <strong style={{ fontFamily: "var(--mono)" }}>
                  {fmt(preview.leanMassKg)}
                </strong>{" "}
                kg lean
              </span>
            )}
          </div>
          {preview.bodyFatError !== undefined && (
            <p className="notice" data-tone="error">
              {preview.bodyFatError}
            </p>
          )}
          {preview.missing.length > 0 && (
            <p className="notice">
              Add {preview.missing.join(", ")} to get body fat, lean mass and FFMI.
            </p>
          )}
        </section>
      )}

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      <div className="row spread">
        <button className="btn" type="submit">
          Save entry
        </button>
        {latest !== null && (
          <Link className="btn" data-variant="quiet" to="/">
            Cancel
          </Link>
        )}
      </div>
    </form>
  );
}
