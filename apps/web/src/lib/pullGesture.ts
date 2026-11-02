/** How far a finger moves before its direction is trusted. */
const SLOP_PX = 8;

/**
 * What a drag from rest at the top of the page is, from how far it has moved.
 *
 * Only a mostly downward drag is a pull. Anything else -- a swipe along the
 * tab bar, which always drifts a little -- belongs to the page, and must be
 * left alone before anything claims it.
 */
export function readDrag(dx: number, dy: number): "pull" | "not-pull" | "undecided" {
  if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return "undecided";
  return dy > Math.abs(dx) ? "pull" : "not-pull";
}
