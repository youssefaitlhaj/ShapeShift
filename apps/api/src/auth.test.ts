import { describe, expect, it } from "vitest";
import { SESSION_TTL_DAYS, renewedExpiry, sessionExpiry } from "./auth.ts";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-03T12:00:00Z");

describe("session renewal", () => {
  it("leaves a session issued less than a day ago", () => {
    expect(renewedExpiry(new Date(sessionExpiry(NOW).getTime() - DAY + 1000), NOW)).toBeNull();
  });

  it("moves a session used after a day to a full term from now", () => {
    const renewed = renewedExpiry(new Date(sessionExpiry(NOW).getTime() - 2 * DAY), NOW);
    expect(renewed?.getTime()).toBe(NOW.getTime() + SESSION_TTL_DAYS * DAY);
  });

  it("keeps renewing one close to its end", () => {
    expect(renewedExpiry(new Date(NOW.getTime() + 60_000), NOW)).not.toBeNull();
  });
});
