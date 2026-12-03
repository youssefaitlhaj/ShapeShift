import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import demos from "./exerciseDemos.json";
import { demoFor } from "./exerciseDemos.js";
import { EXERCISE_LIBRARY } from "./exercises.js";

describe("exercise demos", () => {
  it("are keyed by library names and every one has both photos and steps", () => {
    const names = new Set(EXERCISE_LIBRARY.map((e) => e.name));
    for (const [name, demo] of Object.entries(demos)) {
      expect(names.has(name), name).toBe(true);
      expect(demo.steps.length, name).toBeGreaterThan(0);
      for (const frame of [0, 1]) {
        expect(existsSync(new URL(`../../public/exercises/${demo.photos}/${frame}.jpg`, import.meta.url)), name).toBe(true);
      }
    }
  });

  it("matches a name however it is typed, and not a custom one", () => {
    expect(demoFor(demos, "  bench PRESS ")?.photos).toBe("Barbell_Bench_Press_-_Medium_Grip");
    expect(demoFor(demos, "My secret lift")).toBeUndefined();
  });
});
