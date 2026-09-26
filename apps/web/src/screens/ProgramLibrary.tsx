import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Select } from "../components/Select.js";
import { useData } from "../data.js";
import {
  EQUIPMENT_LABEL,
  GOAL_LABEL,
  LEVEL_LABEL,
  NO_FILTER,
  PROGRAMS,
  type Program,
  type ProgramEquipment,
  type ProgramFilter,
  type ProgramGoal,
  type ProgramLevel,
  filterPrograms,
  planFromProgram,
  planName,
} from "../lib/programs.js";
import { WEEKDAYS, WEEK_ORDER, repTarget } from "../lib/training.js";
import type { TrainingPlan } from "../storage/types.js";

const DAY_CHOICES = [...new Set(PROGRAMS.map((p) => p.daysPerWeek))].sort((a, b) => a - b);
const TIME_CHOICES = [45, 60, 75];

function daysLabel(days: number[]): string {
  if (days.length === 0) return "Any day";
  return WEEK_ORDER.filter((d) => days.includes(d))
    .map((d) => WEEKDAYS[d])
    .join(" · ");
}

/** "Push A", or "Push A (2)" if that name is already one of yours. */
function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const candidate = `${name} (${n})`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * Published programs to start from.
 *
 * Adding a program copies its workouts into your plans. From then on they are
 * ordinary plans: edit, reschedule or delete them like any you built yourself.
 */
export function ProgramLibrary() {
  const { plans, savePlans } = useData();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<ProgramFilter>(NO_FILTER);
  const [open, setOpen] = useState<string | null>(null);
  // Per program, which workouts are ticked. Everything, until you untick some.
  const [picked, setPicked] = useState<Record<string, number[]>>({});
  const [schedule, setSchedule] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const results = filterPrograms(PROGRAMS, filter);
  const filtered = JSON.stringify(filter) !== JSON.stringify(NO_FILTER);
  const mine = new Set(plans.map((p) => p.name.toLowerCase()));

  function set<K extends keyof ProgramFilter>(key: K, value: ProgramFilter[K]) {
    setFilter((f) => ({ ...f, [key]: value }));
  }

  function chosen(program: Program): number[] {
    return picked[program.id] ?? program.workouts.map((_, i) => i);
  }

  function toggle(program: Program, index: number) {
    const current = chosen(program);
    setPicked({
      ...picked,
      [program.id]: current.includes(index) ? current.filter((i) => i !== index) : [...current, index].sort(),
    });
  }

  async function add(program: Program) {
    setError(null);
    const taken = new Set(mine);
    const newId = () => crypto.randomUUID();
    const created: TrainingPlan[] = chosen(program).map((i) => {
      const plan = planFromProgram(program, program.workouts[i]!, newId, { schedule });
      plan.name = uniqueName(plan.name, taken);
      taken.add(plan.name.toLowerCase());
      return plan;
    });
    if (created.length === 0) return;

    try {
      // Navigate in the same tick as the writes -- see ActiveWorkout.onFinish.
      const saving = savePlans(created);
      // The destination opens with a confirmation at the top; land there
      // rather than wherever this long list was scrolled to.
      window.scrollTo(0, 0);
      navigate(
        created.length === 1
          ? `/training/plans/${created[0]!.id}`
          : `/training?added=${created.length}&from=${encodeURIComponent(program.name)}`,
      );
      await saving;
    } catch (e) {
      setError(e instanceof Error ? e.message : "The plans could not be added.");
    }
  }

  return (
    <div className="stack">
      <section className="card stack" style={{ gap: 14 }}>
        <div className="field">
          <label htmlFor="program-search">Search</label>
          <input
            id="program-search"
            value={filter.query}
            placeholder="Program, author or exercise — “deadlift”, “Arnold”…"
            onChange={(e) => set("query", e.target.value)}
          />
        </div>
        <div className="field-row filter-row">
          <div className="field">
            <label htmlFor="filter-goal">Goal</label>
            <Select
              id="filter-goal"
              value={filter.goal}
              onChange={(v) => set("goal", v)}
              options={[
                { value: "", label: "Any goal" },
                ...(Object.keys(GOAL_LABEL) as ProgramGoal[]).map((g) => ({ value: g, label: GOAL_LABEL[g] })),
              ]}
            />
          </div>
          <div className="field">
            <label htmlFor="filter-days">Training days</label>
            <Select
              id="filter-days"
              value={filter.days === "" ? "" : String(filter.days)}
              onChange={(v) => set("days", v === "" ? "" : Number(v))}
              options={[
                { value: "", label: "Any" },
                ...DAY_CHOICES.map((d) => ({ value: String(d), label: `${d} days a week` })),
              ]}
            />
          </div>
          <div className="field">
            <label htmlFor="filter-level">Experience</label>
            <Select
              id="filter-level"
              value={filter.level}
              onChange={(v) => set("level", v)}
              options={[
                { value: "", label: "Any level" },
                ...(Object.keys(LEVEL_LABEL) as ProgramLevel[]).map((l) => ({ value: l, label: LEVEL_LABEL[l] })),
              ]}
            />
          </div>
          <div className="field">
            <label htmlFor="filter-equipment">Equipment</label>
            <Select
              id="filter-equipment"
              value={filter.equipment}
              onChange={(v) => set("equipment", v)}
              options={[
                { value: "", label: "Anything" },
                ...(Object.keys(EQUIPMENT_LABEL) as ProgramEquipment[]).map((e) => ({
                  value: e,
                  label: EQUIPMENT_LABEL[e],
                })),
              ]}
            />
          </div>
          <div className="field">
            <label htmlFor="filter-time">Session length</label>
            <Select
              id="filter-time"
              value={filter.maxMinutes === "" ? "" : String(filter.maxMinutes)}
              onChange={(v) => set("maxMinutes", v === "" ? "" : Number(v))}
              options={[
                { value: "", label: "Any length" },
                ...TIME_CHOICES.map((m) => ({ value: String(m), label: `Up to ${m} min` })),
              ]}
            />
          </div>
        </div>
        <div className="row spread">
          <p className="eyebrow" style={{ margin: 0 }} aria-live="polite">
            {results.length} of {PROGRAMS.length} programs
          </p>
          {filtered && (
            <button className="btn" data-variant="quiet" type="button" onClick={() => setFilter(NO_FILTER)}>
              Clear filters
            </button>
          )}
        </div>
      </section>

      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}

      {results.length === 0 && (
        <div className="card empty">
          <h2>Nothing matches</h2>
          <p>Loosen a filter or two — or build your own plan from scratch.</p>
          <Link className="btn" to="/training/plans/new">
            New plan
          </Link>
        </div>
      )}

      {results.map((program) => {
        const expanded = open === program.id;
        const selection = chosen(program);
        const added = program.workouts.filter((w) => mine.has(planName(program, w).toLowerCase())).length;
        return (
          <article className="card stack program" key={program.id} style={{ gap: 12 }}>
            <div className="chart-head">
              <div style={{ minWidth: 0 }}>
                <h2 className="chart-title">
                  {program.name} {added > 0 && <span className="pill pr">In your plans</span>}
                </h2>
                <p className="program-by">
                  {program.author} ·{" "}
                  <a href={program.source} target="_blank" rel="noopener noreferrer">
                    Source
                  </a>
                </p>
              </div>
            </div>

            <div className="program-tags">
              <span className="pill">{GOAL_LABEL[program.goal]}</span>
              <span className="pill">{LEVEL_LABEL[program.level]}</span>
              <span className="pill">{program.daysPerWeek} days / week</span>
              <span className="pill">{EQUIPMENT_LABEL[program.equipment]}</span>
              <span className="pill">~{program.minutes} min</span>
            </div>

            <p className="chart-note" style={{ margin: 0 }}>
              {program.summary}
            </p>

            <div className="row">
              <button
                className="btn"
                data-variant={expanded ? "quiet" : undefined}
                type="button"
                aria-expanded={expanded}
                aria-controls={`program-${program.id}`}
                onClick={() => setOpen(expanded ? null : program.id)}
              >
                {expanded
                  ? "Hide workouts"
                  : `View ${program.workouts.length} ${program.workouts.length === 1 ? "workout" : "workouts"}`}
              </button>
            </div>

            {expanded && (
              <div className="stack" id={`program-${program.id}`} style={{ gap: 12 }}>
                <p className="lift-last">{program.howTo}</p>

                <div className="stack" style={{ gap: 8 }}>
                  {program.workouts.map((workout, i) => {
                    const on = selection.includes(i);
                    return (
                      <div className="pick" key={workout.name} data-on={on}>
                        <button
                          type="button"
                          className="pick-head"
                          aria-pressed={on}
                          onClick={() => toggle(program, i)}
                        >
                          <span className="pick-box" aria-hidden="true">
                            {on && (
                              <svg viewBox="0 0 16 16" width="12" height="12">
                                <path
                                  d="M3 8.5l3.2 3L13 4.5"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            )}
                          </span>
                          <span className="pick-title">{planName(program, workout)}</span>
                          <span className="pick-days">{daysLabel(workout.days)}</span>
                        </button>
                        <ol className="pick-lifts">
                          {workout.exercises.map((e, j) => (
                            <li key={j}>
                              <span>{e.name}</span>
                              <span className="pick-dose">
                                {e.sets} × {repTarget(e)}
                              </span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    );
                  })}
                </div>

                <label className="check-line">
                  <input type="checkbox" checked={schedule} onChange={(e) => setSchedule(e.target.checked)} />
                  Schedule on the suggested days
                </label>

                <div className="row">
                  <button
                    className="btn"
                    type="button"
                    disabled={selection.length === 0}
                    onClick={() => void add(program)}
                  >
                    {selection.length === program.workouts.length && selection.length > 1
                      ? `Add all ${selection.length} to my plans`
                      : selection.length === 1
                        ? "Add to my plans"
                        : `Add ${selection.length} to my plans`}
                  </button>
                  <span className="hint">
                    {selection.length === 1 ? "Opens it so you can adjust it." : "You can edit each one afterwards."}
                  </span>
                </div>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
