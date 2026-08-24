/**
 * Thrown when an input cannot produce a meaningful result.
 *
 * Every equation in this package throws rather than returning NaN, Infinity, or a
 * physiologically impossible number. A body fat percentage of NaN rendered into a
 * chart is far worse than a rejected input, because it looks like data.
 */
export class CalculationError extends Error {
  readonly field: string | undefined;

  constructor(message: string, field?: string) {
    super(message);
    this.name = "CalculationError";
    this.field = field;
  }
}
