import { describe, expect, it } from "vitest";
import { todayIso } from "./format.js";

describe("today", () => {
  it("is the date on this device's clock, not in UTC", () => {
    // 00:30 on 3 Dec on the device; in UTC, still 2 Dec for any zone ahead of it.
    expect(todayIso(new Date(2026, 11, 3, 0, 30))).toBe("2026-12-03");
    // 23:30 on 2 Dec on the device; in UTC, already 3 Dec for any zone behind it.
    expect(todayIso(new Date(2026, 11, 2, 23, 30))).toBe("2026-12-02");
  });
});
