import { Link, useSearchParams } from "react-router-dom";
import { StatCard } from "../components/StatCard.js";
import { Select } from "../components/Select.js";
import { TrendChart, type TrendPoint } from "../components/TrendChart.js";
import { useData } from "../data.js";
import { fmtLoad, formatDate, massLabel, massOut, round, shortDate } from "../lib/format.js";
import { exerciseHistory, exerciseRecords, loggedExerciseNames, sameExercise } from "../lib/training.js";
import type { ReadyProfile } from "../storage/types.js";
import { useTheme } from "../theme.js";

/**
 * One lift over time: its records and its trend.
 *
 * Lives in the lazily loaded chart chunk alongside Progress, for the same
 * reason -- the charting library is most of the bundle, and nobody should pay
 * for it to log a set.
 */
export function ExerciseProgress({ profile }: { profile: ReadyProfile }) {
  const { workouts } = useData();
  const { palette } = useTheme();
  const [params, setParams] = useSearchParams();
  const units = profile.unitSystem;
  const mass = massLabel(units);
  const names = loggedExerciseNames(workouts);

  if (names.length === 0) {
    return (
      <div className="card empty">
        <h2>No lifts to chart yet</h2>
        <p>Once you finish a workout, every exercise in it gets its own records and trend here.</p>
        <Link className="btn" to="/training/workout">
          Start a workout
        </Link>
      </div>
    );
  }

  const asked = params.get("name");
  const name = names.find((n) => asked !== null && sameExercise(n, asked)) ?? names[0]!;
  const sessions = exerciseHistory(workouts, name);
  const records = exerciseRecords(workouts, name);

  const trend: TrendPoint[] = sessions.map((s) => {
    const point: TrendPoint = { date: s.date };
    if (s.oneRepMax !== undefined) point["e1rm"] = round(massOut(s.oneRepMax, units));
    if (s.top?.weightKg !== undefined) point["top"] = round(massOut(s.top.weightKg, units));
    return point;
  });
  const volume: TrendPoint[] = sessions
    .filter((s) => s.volume > 0)
    .map((s) => ({ date: s.date, volume: Math.round(massOut(s.volume, units)) }));

  return (
    <div className="stack">
      <div className="field" style={{ maxWidth: 360 }}>
        <label htmlFor="exercise-pick">Exercise</label>
        <Select
          id="exercise-pick"
          value={name}
          options={[...names].sort((a, b) => a.localeCompare(b)).map((n) => ({ value: n, label: n }))}
          onChange={(value) => setParams({ name: value }, { replace: true })}
        />
      </div>

      <div className="grid training-stats">
        <StatCard
          label="Estimated 1RM"
          value={records.oneRepMax === undefined ? "—" : fmtLoad(records.oneRepMax.value, units)}
          unit={records.oneRepMax === undefined ? undefined : mass}
          source="Epley (1985): w · (1 + reps/30), from sets of 12 reps or fewer."
        >
          {records.oneRepMax !== undefined && (
            <p className="stat-foot">{formatDate(records.oneRepMax.date)}</p>
          )}
        </StatCard>
        <StatCard
          label="Heaviest"
          value={records.heaviest === undefined ? "—" : fmtLoad(records.heaviest.weightKg, units)}
          unit={records.heaviest === undefined ? undefined : mass}
        >
          {records.heaviest !== undefined && (
            <p className="stat-foot">
              × {records.heaviest.reps} · {formatDate(records.heaviest.date)}
            </p>
          )}
        </StatCard>
        <StatCard label="Most reps" value={records.mostReps === undefined ? "—" : String(records.mostReps.reps)}>
          {records.mostReps !== undefined && (
            <p className="stat-foot">
              {records.mostReps.weightKg === undefined || records.mostReps.weightKg === 0
                ? "Bodyweight"
                : `at ${fmtLoad(records.mostReps.weightKg, units)} ${mass}`}{" "}
              · {formatDate(records.mostReps.date)}
            </p>
          )}
        </StatCard>
        <StatCard
          label="Best session volume"
          value={records.volume === undefined ? "—" : fmtLoad(records.volume.value, units)}
          unit={records.volume === undefined ? undefined : mass}
        >
          <p className="stat-foot">
            {records.sessions} {records.sessions === 1 ? "session" : "sessions"} logged
          </p>
        </StatCard>
      </div>

      <TrendChart
        title="Strength"
        note="Estimated one-rep max against the heaviest set you actually lifted. The estimate moving while the top set holds means you are doing more reps at the same load."
        unit={mass}
        series={[
          { key: "e1rm", name: "Estimated 1RM", color: palette.weight },
          { key: "top", name: "Top set", color: palette.lean },
        ]}
        data={trend}
      />

      <TrendChart
        title="Volume per session"
        note="Load × reps across working sets."
        unit={mass}
        places={0}
        series={[{ key: "volume", name: "Volume", color: palette.fat }]}
        data={volume}
      />

      <section className="card stack" style={{ gap: 10 }}>
        <h2 className="chart-title">Sessions</h2>
        <div className="scroll-x">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Sets</th>
                <th>Top set</th>
                <th>e1RM</th>
                <th>Volume</th>
              </tr>
            </thead>
            <tbody>
              {[...sessions].reverse().map((s) => (
                <tr key={`${s.workoutId}-${s.exercise.id}`}>
                  <td>
                    <Link to={`/training/workouts/${s.workoutId}`}>{shortDate(s.date)}</Link>
                  </td>
                  <td>{s.exercise.sets.filter((x) => x.kind !== "warmup" && x.done).length}</td>
                  <td>
                    {s.top?.weightKg === undefined ? "—" : `${fmtLoad(s.top.weightKg, units)} × ${s.top.reps ?? "—"}`}
                  </td>
                  <td>{s.oneRepMax === undefined ? "—" : fmtLoad(s.oneRepMax, units)}</td>
                  <td>{fmtLoad(s.volume, units)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
