import { useState } from "react";
import {
  CartesianGrid,
  Label,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { shortDate } from "../lib/format.js";

export interface Series {
  key: string;
  name: string;
  color: string;
}

/** A phase drawn as a labelled band behind the data. */
export interface Band {
  id: string;
  name: string;
  from: string;
  to: string;
}

export interface TrendPoint {
  date: string;
  [key: string]: string | number | undefined;
}

interface TrendChartProps {
  title: string;
  note?: string | undefined;
  series: Series[];
  data: TrendPoint[];
  unit: string;
  /** Decimal places for values in the tooltip and table. */
  places?: number | undefined;
  /**
   * Render one small panel per series instead of overlaying them.
   *
   * Use this when the series share a unit but not a magnitude. Body weight
   * (~80 kg), lean mass (~67 kg) and fat mass (~12 kg) on one fitted axis leaves
   * every line looking flat, which hides the exact change the chart exists to
   * show. Faceting gives each series its own y-range, so a 5 kg move reads as a
   * 5 kg move. The shared date axis keeps them comparable.
   */
  facet?: boolean | undefined;
  /**
   * Phases to shade behind the plot.
   *
   * Bands are drawn in a neutral tint, alternating so neighbours stay apart --
   * never in a categorical hue. Those colours mean series identity, and
   * spending one on chrome would break the rule that a coloured pixel always
   * means data.
   */
  bands?: Band[] | undefined;
}

/** Alternating neutral fills. Low enough not to compete with the marks. */
const BAND_FILL = ["var(--band-a)", "var(--band-b)"];

/**
 * Phase bands, as an array of elements rather than a component.
 *
 * Recharts finds its children by inspecting element *types* before rendering, so
 * a custom wrapper component is invisible to it -- the ReferenceAreas inside one
 * silently never render. They have to be direct children of the chart, which is
 * why this is a plain function returning an array.
 */
function renderBands(bands: Band[], labelled: boolean) {
  return bands.map((band, i) => (
    <ReferenceArea
      key={band.id}
      x1={band.from}
      x2={band.to}
      fill={BAND_FILL[i % BAND_FILL.length]}
      fillOpacity={1}
      stroke="var(--rule-strong)"
      strokeOpacity={0.5}
      strokeDasharray="3 3"
    >
      {labelled && (
        <Label
          value={band.name}
          position="insideTopLeft"
          style={{
            fill: "var(--ink-3)",
            fontSize: 10,
            fontFamily: "var(--mono)",
            letterSpacing: "0.06em",
          }}
        />
      )}
    </ReferenceArea>
  ));
}

/**
 * Fit the axis to the data with a little headroom.
 *
 * Recharts' "auto" domain anchors at zero for positive series, which squashes
 * body measurements into the top few percent of the plot. Nothing here is a
 * part-to-whole comparison, so a zero baseline buys nothing and costs all the
 * resolution.
 */
const fittedDomain: [(dataMin: number) => number, (dataMax: number) => number] = [
  (dataMin) => {
    const pad = Math.max(Math.abs(dataMin) * 0.02, 0.4);
    return Math.floor((dataMin - pad) * 10) / 10;
  },
  (dataMax) => {
    const pad = Math.max(Math.abs(dataMax) * 0.02, 0.4);
    return Math.ceil((dataMax + pad) * 10) / 10;
  },
];

interface TooltipPayloadItem {
  dataKey?: string | number | undefined;
  value?: number | string | undefined;
  color?: string | undefined;
  name?: string | undefined;
}

function ChartTooltip({
  active,
  payload,
  labelDate,
  unit,
  places,
}: {
  active?: boolean | undefined;
  payload?: TooltipPayloadItem[] | undefined;
  labelDate?: string | undefined;
  unit: string;
  places: number;
}) {
  if (active !== true || payload === undefined || payload.length === 0) return null;
  return (
    <div className="tooltip">
      <div className="tooltip-date">{labelDate}</div>
      {payload.map((item) => (
        <div className="tooltip-row" key={String(item.dataKey)}>
          <span>
            <i className="swatch" style={{ background: item.color }} />
            {item.name}
          </span>
          <strong>
            {typeof item.value === "number" ? item.value.toFixed(places) : "—"} {unit}
          </strong>
        </div>
      ))}
    </div>
  );
}

/**
 * A time series with a crosshair tooltip and a table view.
 *
 * The table is not a nicety: two of the series colours sit below 3:1 contrast on
 * the light surface, and the accessible-alternative view is what discharges that.
 * It is also simply the better way to read exact numbers.
 *
 * Every series here shares one unit, always. Two units on one plot would mean a
 * second y-axis, which makes the crossing point of two lines look meaningful when
 * it is an artefact of the scales.
 */
export function TrendChart({
  title,
  note,
  series,
  data,
  unit,
  places = 1,
  facet = false,
  bands,
}: TrendChartProps) {
  const [view, setView] = useState<"chart" | "table">("chart");

  if (data.length === 0) {
    return (
      <section className="card">
        <h2 className="chart-title">{title}</h2>
        <p className="chart-note">Not enough entries yet.</p>
      </section>
    );
  }

  return (
    <section className="card stack" style={{ gap: 12 }}>
      <div className="chart-head">
        <div>
          <h2 className="chart-title">{title}</h2>
          {note !== undefined && <p className="chart-note">{note}</p>}
        </div>
        <div className="toggle">
          <button type="button" aria-pressed={view === "chart"} onClick={() => setView("chart")}>
            Chart
          </button>
          <button type="button" aria-pressed={view === "table"} onClick={() => setView("table")}>
            Table
          </button>
        </div>
      </div>

      {/* A legend is present whenever more than one series shares the plot, so
          identity is never carried by colour alone. */}
      {series.length > 1 && !facet && (
        <div className="legend">
          {series.map((s) => (
            <span key={s.key}>
              <i className="swatch" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}

      {view === "chart" && facet ? (
        <div className="facets">
          {series.map((s, i) => (
            <div className="facet" key={s.key}>
              <div className="facet-label">
                <i className="swatch" style={{ background: s.color }} />
                {s.name}
              </div>
              <div style={{ width: "100%", height: 108 }}>
                <ResponsiveContainer>
                  <LineChart data={data} margin={{ top: 6, right: 14, bottom: 0, left: 0 }}>
                    {bands !== undefined && renderBands(bands, i === 0)}
                    <CartesianGrid stroke="var(--rule)" strokeDasharray="2 4" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={shortDate}
                      tick={
                        // Only the last panel carries date labels; the panels are
                        // stacked on a shared scale, so repeating them is noise.
                        i === series.length - 1
                          ? { fontSize: 11, fill: "var(--ink-3)", fontFamily: "var(--mono)" }
                          : false
                      }
                      tickLine={false}
                      axisLine={{ stroke: "var(--rule)" }}
                      minTickGap={24}
                      height={i === series.length - 1 ? 22 : 4}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "var(--ink-3)", fontFamily: "var(--mono)" }}
                      tickLine={false}
                      axisLine={false}
                      width={64}
                      domain={fittedDomain}
                      tickCount={3}
                      unit={` ${unit}`}
                    />
                    <Tooltip
                      cursor={{ stroke: "var(--rule-strong)", strokeWidth: 1 }}
                      content={({ active, payload, label }) => (
                        <ChartTooltip
                          active={active}
                          payload={payload as TooltipPayloadItem[] | undefined}
                          labelDate={typeof label === "string" ? shortDate(label) : undefined}
                          unit={unit}
                          places={places}
                        />
                      )}
                    />
                    <Line
                      type="monotone"
                      dataKey={s.key}
                      name={s.name}
                      stroke={s.color}
                      strokeWidth={2}
                      dot={{ r: 2.5, fill: s.color, strokeWidth: 0 }}
                      activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)" }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
        </div>
      ) : view === "chart" ? (
        <div style={{ width: "100%", height: 264 }}>
          <ResponsiveContainer>
            <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
              {bands !== undefined && renderBands(bands, true)}
              <CartesianGrid stroke="var(--rule)" strokeDasharray="2 4" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={shortDate}
                tick={{ fontSize: 11, fill: "var(--ink-3)", fontFamily: "var(--mono)" }}
                tickLine={false}
                axisLine={{ stroke: "var(--rule)" }}
                minTickGap={24}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "var(--ink-3)", fontFamily: "var(--mono)" }}
                tickLine={false}
                axisLine={false}
                width={64}
                domain={fittedDomain}
                unit={` ${unit}`}
              />
              <Tooltip
                cursor={{ stroke: "var(--rule-strong)", strokeWidth: 1 }}
                content={({ active, payload, label }) => (
                  <ChartTooltip
                    active={active}
                    payload={payload as TooltipPayloadItem[] | undefined}
                    labelDate={typeof label === "string" ? shortDate(label) : undefined}
                    unit={unit}
                    places={places}
                  />
                )}
              />
              {series.map((s) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.name}
                  stroke={s.color}
                  strokeWidth={2}
                  dot={{ r: 3, fill: s.color, strokeWidth: 0 }}
                  activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)" }}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="scroll-x">
          <table>
            <thead>
              <tr>
                <th scope="col">Date</th>
                {series.map((s) => (
                  <th scope="col" key={s.key}>
                    {s.name} ({unit})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((point) => (
                <tr key={point.date}>
                  <td>{shortDate(point.date)}</td>
                  {series.map((s) => {
                    const value = point[s.key];
                    return (
                      <td key={s.key}>{typeof value === "number" ? value.toFixed(places) : "—"}</td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
