import { useState } from "react";
import { Link } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog.js";
import { useData } from "../data.js";
import { derive } from "../lib/derive.js";
import { formatDate, fmt, massLabel, massOut } from "../lib/format.js";
import { ActionMessage, useAction } from "../lib/useAction.js";
import type { Entry, Phase, ReadyProfile } from "../storage/types.js";

/**
 * Every entry you have logged, newest first, with a way to correct or remove one.
 *
 * Editing matters more than it sounds: a mistyped waist measurement does not
 * just sit there looking wrong, it moves body fat, lean mass and FFMI on every
 * chart. Being able to fix one reading is what keeps the trend trustworthy.
 */
export function History({ profile, phase }: { profile: ReadyProfile; phase: Phase }) {
  const { entries, phases, phaseOf, deleteEntry } = useData();
  const [pendingDelete, setPendingDelete] = useState<Entry | null>(null);
  const remove = useAction();

  const units = profile.unitSystem;
  const mass = massLabel(units);

  if (entries.length === 0) {
    return (
      <div className="card empty">
        <h2>Nothing logged yet</h2>
        <p>Once you record a measurement it will appear here, ready to edit or remove.</p>
        <Link className="btn" to="/log">
          Log first entry
        </Link>
      </div>
    );
  }

  // Newest first: the reading you are most likely to be correcting is the one
  // you just took.
  const rows = [...entries].reverse();

  async function confirmDelete() {
    const entry = pendingDelete;
    if (entry === null) return;
    const ok = await remove.run(
      () => deleteEntry(entry.id),
      `Deleted the entry from ${formatDate(entry.recordedAt)}.`,
    );
    if (ok) setPendingDelete(null);
  }

  return (
    <div className="stack">
      <div className="row spread">
        <p className="eyebrow" style={{ margin: 0 }}>
          {entries.length} {entries.length === 1 ? "entry" : "entries"}
        </p>
        <Link className="btn" to="/log">
          Log entry
        </Link>
      </div>

      <ActionMessage action={remove} />

      <div className="entry-list">
        {rows.map((entry) => {
          const d = derive(profile, phaseOf(entry) ?? phase, entry);
          const owning = phaseOf(entry);
          return (
            <article className="entry-row" key={entry.id}>
              <div className="entry-when">
                <span className="entry-date">{formatDate(entry.recordedAt)}</span>
                {owning !== null && <span className="entry-phase">{owning.name}</span>}
              </div>

              <dl className="entry-stats">
                <div>
                  <dt>Weight</dt>
                  <dd>
                    {fmt(massOut(entry.weightKg, units))} {mass}
                  </dd>
                </div>
                <div>
                  <dt>Body fat</dt>
                  <dd>{d.bodyFatPercent === undefined ? "—" : `${fmt(d.bodyFatPercent)}%`}</dd>
                </div>
                <div>
                  <dt>Lean</dt>
                  <dd>
                    {d.leanMassKg === undefined
                      ? "—"
                      : `${fmt(massOut(d.leanMassKg, units))} ${mass}`}
                  </dd>
                </div>
              </dl>

              {entry.notes !== undefined && <p className="entry-notes">{entry.notes}</p>}

              <div className="entry-actions">
                <Link className="btn" data-variant="quiet" to={`/log/${entry.id}`}>
                  Edit
                </Link>
                <button
                  className="btn"
                  data-variant="quiet"
                  type="button"
                  onClick={() => setPendingDelete(entry)}
                >
                  Delete
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {pendingDelete !== null && (
        <ConfirmDialog
          eyebrow="Delete entry"
          title={`Delete the entry from ${formatDate(pendingDelete.recordedAt)}?`}
          confirmLabel="Yes, delete it"
          pendingLabel="Deleting…"
          pending={remove.pending}
          tone="danger"
          onConfirm={() => void confirmDelete()}
          onCancel={() => setPendingDelete(null)}
        >
          This cannot be undone. Your charts will redraw without it, and any trend that ran through
          this reading will change.
        </ConfirmDialog>
      )}
    </div>
  );
}
