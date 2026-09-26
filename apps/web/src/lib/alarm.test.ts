// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startAlarm } from "./alarm.js";

describe("startAlarm", () => {
  let calls: Array<number | number[]>;

  beforeEach(() => {
    vi.useFakeTimers();
    calls = [];
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value: (pattern: number | number[]) => {
        calls.push(pattern);
        return true;
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("rings at once and keeps ringing until stopped", () => {
    const stop = startAlarm();
    expect(calls).toHaveLength(1);

    // Well past the moment the old timer used to give up on its own.
    vi.advanceTimersByTime(30_000);
    expect(calls.length).toBeGreaterThan(15);

    stop();
    const rung = calls.length;
    // Stopping cancels a vibration already in progress...
    expect(calls[rung - 1]).toBe(0);
    // ...and nothing rings afterwards.
    vi.advanceTimersByTime(30_000);
    expect(calls).toHaveLength(rung);
  });
});
