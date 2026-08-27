import { useMemo } from "react";
import { Link } from "react-router-dom";
import { type Band, TrendChart, type TrendPoint } from "../components/TrendChart.js";
import { useData } from "../data.js";
import { derive } from "../lib/derive.js";
import { lengthLabel, lengthOut, massLabel, massOut, round } from "../lib/format.js";
import type { Phase, ReadyProfile } from "../storage/types.js";
import { useTheme } from "../theme.js";
import { phaseForEntry, phaseSpan, sortPhases } from "../lib/phases.js";

const PARTS: Array<[string, string]> = [
  ["chestCm", "Chest"],
  ["shouldersCm", "Shoulders"],
  ["leftArmCm", "Left arm"],
  ["rightArmCm", "Right arm"],
  ["leftThighCm", "Left thigh"],
  ["rightThighCm", "Right thigh"],
  ["leftCalfCm", "Left calf"],
  ["rightCalfCm", "Right calf"],
];

export function Progress({ profile, phase }: { profile: ReadyProfile; phase: Phase }) {
  const { entries, phases } = useData();
  const { palette } = useTheme();
  const units = profile.unitSystem;

  const rows = useMemo(
    () =>
      entries.map((entry) => ({
        entry,
        // Derive against the entry's own phase, so historical readings keep the
        // targets they were logged under.
        d: derive(profile, phaseForEntry(phases, entry) ?? phase, entry),
      })),
    [entries, profile, phases, phase],
  );

  /*
   * Phases as bands behind the data, rather than as separate charts.
   *
   * Keeping one continuous line means a bulk followed by a cut still reads as
   * one story and a drop across a boundary is still visibly a drop. The band
   * only says where you were, which is context, not a second dataset.
   */
  const bands = useMemo<Band[]>(
    () =>
      sortPhases(phases)
        .map((p) => {
          const span = phaseSpan(phases, entries, p);
          return { id: p.id, name: p.name, from: span.from, to: span.to };
        })
        // A phase with no entries, or only one, has no width to shade -- and a
        // label on a zero-width band just collides with the chart edge.
        .filter((band) => band.from !== band.to),
    [phases, entries],
  );

  if (entries.length < 2) {
    return (
      <div className="card empty">
        <h2>One entry so far</h2>
        <p>Charts need at least two measurements to draw a line. Log another when you next weigh in.</p>
        <Link className="btn" to="/log">
          Log entry
        </Link>
      </div>
    );
  }

  /*
   * Composition: weight, lean and fat all in the same unit on one axis.
   *
   * This is deliberately not "weight and body fat %" on shared axes -- that would
   * need a second y-scale, and where two such lines cross means nothing. Plotted
   * in mass, recomposition reads directly: total flat while lean rises and fat
   * falls is exactly the thing the scale alone cannot show you.
   */
  const composition: TrendPoint[] = rows.map(({ entry, d }) => ({
    date: entry.recordedAt,
    weight: round(massOut(entry.weightKg, units)),
    ...(d.leanMassKg !== undefined ? { lean: round(massOut(d.leanMassKg, units)) } : {}),
    ...(d.fatMassKg !== undefined ? { fat: round(massOut(d.fatMassKg, units)) } : {}),
  }));

  const hasComposition = rows.some(({ d }) => d.leanMassKg !== undefined);

  const bodyFat: TrendPoint[] = rows
    .filter(({ d }) => d.bodyFatPercent !== undefined)
    .map(({ entry, d }) => ({ date: entry.recordedAt, bodyFat: round(d.bodyFatPercent!) }));

  const ffmi: TrendPoint[] = rows
    .filter(({ d }) => d.normalizedFfmi !== undefined)
    .map(({ entry, d }) => ({ date: entry.recordedAt, ffmi: round(d.normalizedFfmi!, 2) }));

  const trackedParts = PARTS.filter(([key]) =>
    entries.some((e) => (e as unknown as Record<string, unknown>)[key] !== undefined),
  );

  const measurements: TrendPoint[] = entries.map((entry) => {
    const point: TrendPoint = { date: entry.recordedAt };
    for (const [key] of trackedParts) {
      const value = (entry as unknown as Record<string, unknown>)[key];
      if (typeof value === "number") point[key] = round(lengthOut(value, units));
    }
    return point;
  });

  /*
   * Body parts take the categorical hues in fixed order, capped at the eight the
   * palette validates. Colour follows the part, not its rank, so tracking a new
   * measurement never repaints the ones already on the chart.
   */
  const partSeries = trackedParts.slice(0, 8).map(([key, name], i) => ({
    key,
    name,
    color: palette.categorical[i]!,
  }));

  return (
    <div className="stack">
      <TrendChart
        title="Body composition"
        note={
          hasComposition
            ? "Weight against what it's made of, each on its own scale so small changes stay visible. Falling fat with steady lean is recomposition — the change a scale alone hides."
            : "Log neck and waist measurements to split weight into lean and fat mass."
        }
        unit={massLabel(units)}
        facet={hasComposition}
        bands={bands}
        data={composition}
        series={[
          { key: "weight", name: "Total weight", color: palette.weight },
          ...(hasComposition
            ? [
                { key: "lean", name: "Lean mass", color: palette.lean },
                { key: "fat", name: "Fat mass", color: palette.fat },
              ]
            : []),
        ]}
      />

      {bodyFat.length >= 2 && (
        <TrendChart
          title="Body fat"
          note="Its own chart because percent and mass are different scales. A single reading carries ±3–4% error, so read the slope, not the point."
          unit="%"
          bands={bands}
          data={bodyFat}
          series={[{ key: "bodyFat", name: "Body fat", color: palette.fat }]}
        />
      )}

      {ffmi.length >= 2 && (
        <TrendChart
          title="Fat-free mass index"
          note="Height-normalized lean mass. Rises only when you actually add lean tissue."
          unit=""
          places={2}
          bands={bands}
          data={ffmi}
          series={[{ key: "ffmi", name: "Normalized FFMI", color: palette.lean }]}
        />
      )}

      {partSeries.length > 0 && (
        <TrendChart
          title="Measurements"
          note="The most direct record of shape change, straight from the tape. Switch to the table for exact numbers."
          unit={lengthLabel(units)}
          bands={bands}
          data={measurements}
          series={partSeries}
        />
      )}
    </div>
  );
}
