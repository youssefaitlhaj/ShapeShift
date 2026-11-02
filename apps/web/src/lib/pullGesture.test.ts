import { describe, expect, it } from "vitest";
import { readDrag } from "./pullGesture.js";

describe("readDrag", () => {
  it("waits until the finger has moved far enough to tell", () => {
    expect(readDrag(2, 3)).toBe("undecided");
  });

  it("calls a mostly downward drag a pull", () => {
    expect(readDrag(3, 20)).toBe("pull");
  });

  /*
   * The tab bar sits at the top of the page, where a pull can start. A swipe
   * along it always drifts a little downward; claiming that as a pull froze
   * the tabs, and the last ones on a phone could never be reached.
   */
  it("leaves a sideways swipe that drifts down to the page", () => {
    expect(readDrag(-40, 6)).toBe("not-pull");
    expect(readDrag(25, 12)).toBe("not-pull");
  });

  it("leaves an upward drag to the page", () => {
    expect(readDrag(0, -20)).toBe("not-pull");
  });
});
