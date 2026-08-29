import { type FormEvent, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { DateField } from "../components/DateField.js";
import {
  MeasurementHint,
  type MeasurementSite,
} from "../components/MeasurementHint.js";
import { useData } from "../data.js";
import { derive } from "../lib/derive.js";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { ActionMessage, useAction } from "../lib/useAction.js";
import {
  fmt,
  formatDate,
  label,
  lengthIn,
  lengthLabel,
  lengthOut,
  massIn,
  massLabel,
  massOut,
  round,
  todayIso,
} from "../lib/format.js";
import type { Entry, Phase, ReadyProfile } from "../storage/types.js";

type Draft = Record<string, string>;

const COMPOSITION: Array<[keyof Entry, string, MeasurementSite]> = [
  ["neckCm", "Neck", "neck"],
  ["waistCm", "Waist", "waist"],
  ["hipCm", "Hip", "hip"],
];

const SHAPE: Array<[keyof Entry, string, MeasurementSite]> = [
  ["chestCm", "Chest", "chest"],
  ["shouldersCm", "Shoulders", "shoulders"],
  ["leftArmCm", "Left arm", "arm"],
  ["rightArmCm", "Right arm", "arm"],
  ["leftThighCm", "Left thigh", "thigh"],
  ["rightThighCm", "Right thigh", "thigh"],
  ["leftCalfCm", "Left calf", "calf"],
  ["rightCalfCm", "Right calf", "calf"],
];

function num(draft: Draft, key: string): number | undefined {
  const raw = draft[key];
  if (raw === undefined || raw.trim() === "") return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function LogEntry({ profile }: { profile: ReadyProfile }) {
  const { saveEntry, latest, entries, phases, phaseOf } = useData();
  // Present when the route is /log/:id — the same form, editing instead of adding.
  const { id: editingId } = useParams();
  const editing = entries.find((e) => e.id === editingId) ?? null;
  const navigate = useNavigate();
  const units = profile.unitSystem;

  const [recordedAt, setRecordedAt] = useState(editing?.recordedAt ?? todayIso());
  // Existing values are converted to the display unit once, on mount, because
  // the form works in whatever units the profile is set to while storage is
  // always metric.
  const [draft, setDraft] = useState<Draft>(() => {
    if (editing === null) return {};
    const d: Draft = { weight: String(round(massOut(editing.weightKg, profile.unitSystem))) };
    for (const [key] of [...COMPOSITION, ...SHAPE]) {
      const raw = (editing as unknown as Record<string, unknown>)[key as string];
      if (typeof raw === "number") {
        d[key as string] = String(round(lengthOut(raw, profile.unitSystem)));
      }
    }
    return d;
  });
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const save = useAction();
  // Only set on the edit path. Adding an entry writes a new record and needs no
  // permission; editing overwrites a reading you already took, and the numbers
  // it fed -- trends, deltas, the charts -- all change with it.
  const [confirming, setConfirming] = useState(false);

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

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (candidate === null) {
      setError("Enter your weight — everything else is optional.");
      return;
    }
    // Validate before asking. A dialog that appears and then reveals a missing
    // weight underneath it has asked the wrong question.
    if (editing !== null) {
      setConfirming(true);
      return;
    }
    void commit();
  }

  async function commit() {
    if (candidate === null) return;
    setConfirming(false);

    const ok = await save.run(
      () =>
        saveEntry({
          ...candidate,
          // Keeping the id updates the existing row; a new one adds a record.
          id: editing?.id ?? crypto.randomUUID(),
          ...(notes.trim() !== "" ? { notes: notes.trim() } : {}),
        }),
      editing === null ? "Entry saved." : "Entry updated.",
    );

    // Confirm first, then leave. Navigating the instant the request resolves
    // would replace the form before the confirmation could be read, so the
    // save would feel like it might not have happened.
    if (ok) window.setTimeout(() => navigate(editing === null ? "/" : "/history"), 900);
  }

  const needsHip = profile.sex === "female";

  return (
    <form className="stack" onSubmit={onSubmit}>
      <div className="card stack" style={{ gap: 16 }}>
        <div className="field-grid">
          <div className="field">
            <label htmlFor="date">Date</label>
            <DateField
              id="date"
              value={recordedAt}
              onChange={setRecordedAt}
              max={todayIso()}
              ariaLabel="Date of this entry"
            />
            {phaseForEntry !== null && phases.length > 0 && (
              <span className="hint">Falls in “{phaseForEntry.name}”.</span>
            )}
          </div>
          <div className="field">
            <label htmlFor="weight">
              Weight ({massLabel(units)})
              <MeasurementHint site="weight" sex={profile.sex} />
            </label>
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
        <div className="field-grid">
          {COMPOSITION.filter(([key]) => key !== "hipCm" || needsHip).map(([key, name, site]) => (
            <div className="field" key={key as string}>
              <label htmlFor={key as string}>
                {name} ({lengthLabel(units)})
                <MeasurementHint site={site} sex={profile.sex} />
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

      <fieldset className="card stack" style={{ gap: 16 }}>
        <div>
          <p className="eyebrow">Shape</p>
          <p className="chart-note">
            Optional, and the most direct record of change per body part. Measure relaxed and at the
            same spot each time.
          </p>
        </div>
        <div className="field-grid">
          {SHAPE.map(([key, name, site]) => (
            <div className="field" key={key as string}>
              <label htmlFor={key as string}>
                {name} ({lengthLabel(units)})
                <MeasurementHint site={site} sex={profile.sex} />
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
      <ActionMessage action={save} />

      <div className="row spread">
        <button className="btn" type="submit" disabled={save.pending}>
          {save.pending
            ? editing === null
              ? "Saving entry…"
              : "Updating entry…"
            : editing === null
              ? "Save entry"
              : "Update entry"}
        </button>
        {(latest !== null || editing !== null) && (
          <Link className="btn" data-variant="quiet" to={editing === null ? "/" : "/history"}>
            Cancel
          </Link>
        )}
      </div>
      {confirming && editing !== null && (
        <ConfirmDialog
          eyebrow="Update entry"
          title={`Replace the entry from ${formatDate(editing.recordedAt)}?`}
          confirmLabel="Yes, update it"
          pendingLabel="Updating…"
          pending={save.pending}
          onConfirm={() => void commit()}
          onCancel={() => setConfirming(false)}
        >
          {`This overwrites what you recorded that day — ${fmt(
            massOut(editing.weightKg, units),
            1,
          )}${massLabel(units)} becomes ${fmt(massOut(candidate?.weightKg ?? editing.weightKg, units), 1)}${massLabel(
            units,
          )}. Every trend and delta that ran through this reading will be recalculated.`}
        </ConfirmDialog>
      )}
    </form>
  );
}
