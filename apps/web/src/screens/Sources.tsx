import { OWN_CHOICES, SOURCE_GROUPS } from "../lib/sources.js";

/**
 * Where every number comes from, and how far to trust it.
 *
 * The disclaimer comes first on purpose: a list of citations can read as a
 * guarantee, and it isn't one. Published equations still describe averages,
 * and the food data has its own error before anyone weighs anything.
 */
export function Sources() {
  return (
    <div className="stack">
      <section className="card stack" data-tone="warn" style={{ gap: 10 }}>
        <p className="eyebrow" style={{ margin: 0 }}>
          Read this first
        </p>
        <h2 className="chart-title">These numbers are estimates, and they can be wrong</h2>
        <ul className="disclaimer-list">
          <li>
            <strong>Equations describe averages, not you.</strong> BMR, maintenance calories and body fat come from
            formulas fitted to groups of people. Yours can differ by several hundred kcal a day; circumference body fat is
            typically ±3–4 percentage points. The bigger the gap between you and the people studied, the bigger the error.
          </li>
          <li>
            <strong>Food values are averages too.</strong> The same apple or chicken breast varies, labels are allowed
            tolerances, and packaged-product data comes from Open Food Facts, which anyone can edit and may contain
            mistakes. Portions are only as accurate as your scale — or your guess.
          </li>
          <li>
            <strong>Photo guesses are guesses.</strong> The dish model names one of 101 dishes and is often wrong on
            anything outside them. It never measures portions.
          </li>
          <li>
            <strong>The app can have bugs.</strong> It is tested, but no software is free of errors. If a number looks
            wrong, trust your judgement over the screen.
          </li>
          <li>
            <strong>This is not medical advice.</strong> It doesn't diagnose or treat anything. Talk to a doctor or a
            registered dietitian before changing how you eat if you are pregnant or breastfeeding, under 18, have — or
            have had — an eating disorder, diabetes, kidney disease or any other medical condition, or take medication
            affected by diet.
          </li>
        </ul>
        <p className="chart-note" style={{ margin: 0 }}>
          Use the figures as a starting point, then adjust by what actually happens: if your weight and measurements
          don't move the way the targets predict over two to three weeks, the targets are what's off.
        </p>
      </section>

      {SOURCE_GROUPS.map((group) => (
        <section className="card stack" key={group.title} style={{ gap: 10 }}>
          <h2 className="chart-title">{group.title}</h2>
          <ol className="source-list">
            {group.sources.map((s) => (
              <li key={s.url + s.cite}>
                <a href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.cite}
                </a>
                <span className="source-use">{s.usedFor}</span>
              </li>
            ))}
          </ol>
        </section>
      ))}

      <section className="card stack" style={{ gap: 10 }}>
        <h2 className="chart-title">Choices the app makes itself</h2>
        <p className="chart-note" style={{ margin: 0 }}>
          Not everything has a single published source. Where ShapeShift picks a value itself, it says so here rather than
          borrowing authority for it.
        </p>
        <ul className="source-list">
          {OWN_CHOICES.map((choice) => (
            <li key={choice}>
              <span>{choice}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
