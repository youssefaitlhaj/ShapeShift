# @shapeshift/core

The calculation engine. Pure functions over plain numbers — no I/O, no dependencies, no knowledge
of React, HTTP, or the database.

The same code runs in the browser (live preview as the user types) and on the server
(authoritative values), so the two can never disagree. **Everything computes in metric.** Imperial
exists only at the UI edge, via `units.ts`.

## Formulas and sources

Every equation here is published and cited. None are invented.

| Function | Equation | Source |
|---|---|---|
| `calculateBmi` | `kg / m²` | [WHO](https://www.who.int/data/gho/data/themes/topics/topic-details/GHO/body-mass-index) |
| `calculateBodyFatNavy` | US Navy / Hodgdon-Beckett (1984) | [Navy body fat](https://www.omnicalculator.com/health/navy-body-fat) |
| `calculateFfmi` / `calculateNormalizedFfmi` | `LBM / m²`, normalized `+ 6.1·(1.8 − h)` | [FFMI](https://www.omnicalculator.com/health/ffmi) |
| `calculateBmrMifflinStJeor` | Mifflin-St Jeor | [BMR](https://www.omnicalculator.com/health/bmr) |
| `calculateBmrKatchMcArdle` | `370 + 21.6·LBM` | [BMR](https://www.omnicalculator.com/health/bmr) |
| `calculateTdee` | `BMR × activity factor` | [Activity multipliers](https://fitnessvolt.com/tdee-calculator/activity-level-guide/) |
| `calculateProteinTarget` | ISSN Position Stand | [ISSN](https://www.tandfonline.com/doi/full/10.1186/s12970-017-0177-8) |
| `portionNutrients` | `per100g × g / 100`; energy as the source states it (EU 1169/2011 Annex XIV factors) | [Regulation (EU) 1169/2011](https://eur-lex.europa.eu/eli/reg/2011/1169/oj) |
| `ironReferenceMg` | 11 mg men / 16 menstruating / 14 menopause / 11 after / 27 pregnant / 16 breastfeeding | [DGE/ÖGE reference values, 2024](https://www.dge.de/wissenschaft/referenzwerte/eisen/) |
| `calculateEnergyAvailability` | `(intake − exercise kcal) / FFM`, low below 30 kcal/kg FFM | [Loucks & Thuma 2003](https://doi.org/10.1210/jc.2002-020369); [IOC REDs 2023](https://doi.org/10.1136/bjsports-2023-106994) |
| `estimateOneRepMaxEpley` | `w · (1 + r/30)`, 1–12 reps | Epley, B. (1985). *Poundage Chart*. Boyd Epley Workout |
| `estimateOneRepMaxBrzycki` | `w · 36 / (37 − r)`, 1–12 reps | Brzycki, M. (1993). *JOPERD* 64(1), 88–90 |

### Body fat, exactly

```
Men:   BF% = 495 / (1.0324 − 0.19077·log₁₀(waist − neck) + 0.15456·log₁₀(height)) − 450
Women: BF% = 495 / (1.29579 − 0.35004·log₁₀(waist + hip − neck) + 0.22100·log₁₀(height)) − 450
```

All inputs in **centimetres**, logarithms **base 10**.

## Three traps this package deliberately avoids

These are the mistakes that make fitness calculators quietly wrong. Each has a test pinning it.

**1. The Navy formula's linear form is imperial.** The widely reproduced
`86.010·log₁₀(waist−neck) − 70.041·log₁₀(height) + 36.76` expects **inches**. Feeding it
centimetres inflates the result by a constant ~6.5 points for men and ~26.5 for women. The test
suite cross-checks our metric implementation against that imperial form *with correct conversion* —
they agree to within 0.5pp, which is what proves the constants here are transcribed correctly.

**2. Normalized FFMI's sign gets published backwards.** It is `FFMI + 6.1·(1.8 − height_m)`, not
`(height_m − 1.8)`. The adjustment compensates for taller people carrying more lean mass at the
same build, so it must *add* below 1.8 m and *subtract* above. `ffmi.test.ts` asserts the direction.

**3. The ISSN cutting range is per kg of LEAN mass.** `2.3–3.1 g/kg` applies to lean mass, not
bodyweight — applying it to bodyweight overshoots badly for anyone carrying fat. The parameter is
named `leanMassKg` so misuse is hard, and when lean mass is unknown the function falls back to the
conservative bodyweight range rather than guessing.

## Design rules

- **Never return `NaN`.** Every function throws `CalculationError` (naming the offending field)
  rather than emitting `NaN`, `Infinity`, or an impossible value. A `NaN` rendered into a chart is
  worse than a rejected input, because it looks like data.
- **Ranges stay ranges.** `calculateProteinTarget` returns min/max because the evidence is a range;
  collapsing it would invent precision the science doesn't have.
- **Attribute every number.** `selectBmr` returns which equation it used, so the UI can always
  answer "where did this come from?"

## Accuracy

Circumference-based body fat carries roughly ±3–4% error against hydrostatic weighing. A single
reading is an estimate — the signal is in the **trend across readings**. These are population-level
estimates, not medical diagnoses.

## Commands

```
pnpm --filter @shapeshift/core test           # 97 tests
pnpm --filter @shapeshift/core test:coverage  # gated at 100%
pnpm --filter @shapeshift/core typecheck
```
