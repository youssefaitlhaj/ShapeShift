import { useEffect, useRef, useState } from "react";
import { formatDate } from "../lib/format.js";
import type { Resolution } from "../lib/merge.js";
import type { AnyConflict } from "../storage/syncEngine.js";

/**
 * Asks which version to keep when a record changed in two places.
 *
 * Only genuine clashes reach here -- a record changed on one side alone is
 * merged without asking. The dialog shows what actually differs rather than a
 * bare "there is a conflict", because the only way to answer the question is to
 * see the two measurements side by side.
 */

/** Fields worth showing in a comparison, in the order they are measured. */
const COMPARED = [
  ["recordedAt", "Date"],
  ["weightKg", "Weight"],
  ["neckCm", "Neck"],
  ["waistCm", "Waist"],
  ["hipCm", "Hip"],
  ["chestCm", "Chest"],
  ["shouldersCm", "Shoulders"],
  ["leftArmCm", "Left arm"],
  ["rightArmCm", "Right arm"],
  ["leftThighCm", "Left thigh"],
  ["rightThighCm", "Right thigh"],
  ["leftCalfCm", "Left calf"],
  ["rightCalfCm", "Right calf"],
  ["notes", "Notes"],
  ["name", "Name"],
  ["goal", "Goal"],
  ["activityLevel", "Activity"],
  ["startedAt", "Started"],
  ["endedAt", "Ended"],
] as const;

function show(value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  return String(value);
}

function differences(conflict: AnyConflict): { label: string; mine: string; theirs: string }[] {
  const local = conflict.local as unknown as Record<string, unknown>;
  const server = conflict.server as unknown as Record<string, unknown>;
  const rows: { label: string; mine: string; theirs: string }[] = [];

  for (const [key, label] of COMPARED) {
    const a = show(local[key]);
    const b = show(server[key]);
    if (a !== b) rows.push({ label, mine: a, theirs: b });
  }
  return rows;
}

function describe(conflict: AnyConflict): string {
  if (conflict.local.deleted === true) return "You deleted this here; it was changed elsewhere.";
  if (conflict.server.deleted === true) return "It was deleted elsewhere; you changed it here.";
  const record = conflict.local as unknown as Record<string, unknown>;
  const date = record["recordedAt"] ?? record["startedAt"];
  return typeof date === "string" ? formatDate(date) : "This record";
}

export function SyncConflictDialog({
  conflicts,
  profileConflict,
  pending,
  onResolve,
  onDismiss,
}: {
  conflicts: AnyConflict[];
  profileConflict: boolean;
  pending: boolean;
  onResolve(choices: Map<string, Resolution>, profileChoice?: Resolution): void;
  onDismiss(): void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [choices, setChoices] = useState<Map<string, Resolution>>(new Map());
  const [profileChoice, setProfileChoice] = useState<Resolution | undefined>(undefined);

  useEffect(() => {
    const el = ref.current;
    if (el !== null && !el.open) el.showModal();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const onNativeCancel = (e: Event) => {
      e.preventDefault();
      if (!pending) onDismiss();
    };
    el.addEventListener("cancel", onNativeCancel);
    return () => el.removeEventListener("cancel", onNativeCancel);
  }, [onDismiss, pending]);

  function pick(id: string, side: Resolution) {
    setChoices((prev) => new Map(prev).set(id, side));
  }

  function pickAll(side: Resolution) {
    setChoices(new Map(conflicts.map((c) => [c.id, side])));
    if (profileConflict) setProfileChoice(side);
  }

  const total = conflicts.length + (profileConflict ? 1 : 0);
  const decided = choices.size + (profileConflict && profileChoice !== undefined ? 1 : 0);
  const ready = decided === total;

  return (
    <dialog className="modal" ref={ref} aria-labelledby="sync-title">
      <div className="tape"></div>
      <div className="modal-body stack" style={{ gap: 14 }}>
        <div>
          <p className="eyebrow">Sync</p>
          <h2 id="sync-title" className="chart-title">
            {total === 1
              ? "One record changed in two places"
              : `${total} records changed in two places`}
          </h2>
        </div>

        <p className="chart-note">
          These were edited both on this device and somewhere else since the last sync. Everything
          else has already been merged — only these need you to choose.
        </p>

        <div className="row" style={{ gap: 8 }}>
          <button className="btn" data-variant="quiet" type="button" onClick={() => pickAll("local")}>
            Keep all mine
          </button>
          <button
            className="btn"
            data-variant="quiet"
            type="button"
            onClick={() => pickAll("server")}
          >
            Keep all from server
          </button>
        </div>

        <div className="stack" style={{ gap: 10, maxHeight: "50vh", overflowY: "auto" }}>
          {profileConflict && (
            <section className="entry-row">
              <div>
                <p className="eyebrow">Profile</p>
                <p className="chart-note">Your profile details changed in both places.</p>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button
                  className="btn"
                  data-variant={profileChoice === "local" ? undefined : "quiet"}
                  type="button"
                  onClick={() => setProfileChoice("local")}
                >
                  Keep mine
                </button>
                <button
                  className="btn"
                  data-variant={profileChoice === "server" ? undefined : "quiet"}
                  type="button"
                  onClick={() => setProfileChoice("server")}
                >
                  Keep server's
                </button>
              </div>
            </section>
          )}

          {conflicts.map((conflict) => {
            const rows = differences(conflict);
            const chosen = choices.get(conflict.id);
            return (
              <section className="entry-row" key={conflict.id}>
                <div>
                  <p className="eyebrow">{conflict.kind === "entry" ? "Entry" : "Phase"}</p>
                  <p className="chart-title" style={{ fontSize: "1rem" }}>
                    {describe(conflict)}
                  </p>
                  <ul className="entry-stats">
                    {rows.map((row) => (
                      <li key={row.label}>
                        <span>{row.label}</span> mine {row.mine} · server {row.theirs}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <button
                    className="btn"
                    data-variant={chosen === "local" ? undefined : "quiet"}
                    type="button"
                    onClick={() => pick(conflict.id, "local")}
                  >
                    Keep mine
                  </button>
                  <button
                    className="btn"
                    data-variant={chosen === "server" ? undefined : "quiet"}
                    type="button"
                    onClick={() => pick(conflict.id, "server")}
                  >
                    Keep server's
                  </button>
                </div>
              </section>
            );
          })}
        </div>

        <div className="row spread">
          <button
            className="btn"
            type="button"
            disabled={!ready || pending}
            onClick={() => onResolve(choices, profileChoice)}
          >
            {pending ? "Merging…" : ready ? "Apply choices" : `${decided} of ${total} chosen`}
          </button>
          <button
            className="btn"
            data-variant="quiet"
            type="button"
            onClick={onDismiss}
            disabled={pending}
          >
            Decide later
          </button>
        </div>
      </div>
    </dialog>
  );
}
