/**
 * The app's own loading mark.
 *
 * A tape measure drawn as an arc: the same bronze as the logo, the same
 * gradations as the rule under the masthead, turning. A default browser spinner
 * or a generic circle would be the one thing on screen belonging to no one.
 *
 * `progress` (0-1) draws it partially, for a gesture that has not finished yet.
 * Left undefined, the arc spins.
 */
export function Spinner({
  size = 22,
  progress,
  label,
}: {
  size?: number;
  /** 0-1 while a pull is in flight; omit to spin. */
  progress?: number | undefined;
  label?: string | undefined;
}) {
  const spinning = progress === undefined;
  const r = 9;
  const circumference = 2 * Math.PI * r;
  // A quarter arc when spinning reads as motion; a pull draws its real extent.
  const shown = spinning ? 0.25 : Math.max(0.04, Math.min(1, progress));

  return (
    <span
      className="spinner"
      data-spinning={spinning ? "" : undefined}
      style={{ width: size, height: size }}
      role={label === undefined ? undefined : "status"}
      aria-label={label}
    >
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
        {/* The unfilled track, as faint as the app's hairline rules. */}
        <circle className="spinner-track" cx="12" cy="12" r={r} fill="none" strokeWidth="2" />
        <circle
          className="spinner-arc"
          cx="12"
          cy="12"
          r={r}
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={`${circumference * shown} ${circumference}`}
          transform="rotate(-90 12 12)"
        />
        {/* Gradations, so it reads as the instrument the rest of the app uses. */}
        <g className="spinner-ticks">
          {[0, 90, 180, 270].map((deg) => (
            <line key={deg} x1="12" y1="1.6" x2="12" y2="3.4" transform={`rotate(${deg} 12 12)`} />
          ))}
        </g>
      </svg>
    </span>
  );
}
