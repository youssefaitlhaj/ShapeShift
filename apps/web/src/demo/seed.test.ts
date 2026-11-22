// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_GENERATED_ON, enterDemo, isDemo } from "./mode.js";
import { ensureDemoData, resetDemoData } from "./seed.js";
import { loadTestFoods } from "./testFoods.js";
import { useFakeStorage } from "./testStorage.js";

const foods = [...loadTestFoods().values()];
const load = async () => foods;

describe("the demo copy", () => {
  beforeEach(() => {
    useFakeStorage();
    enterDemo();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("generates on first use", async () => {
    const repo = await ensureDemoData("2026-11-21", load);
    expect(repo.read().profile).not.toBeNull();
    expect(localStorage.getItem(DEMO_GENERATED_ON)).toBe("2026-11-21");
  });

  it("keeps a visitor's edits on the same day, without reloading foods", async () => {
    const repo = await ensureDemoData("2026-11-21", load);
    repo.saveEntry({ ...repo.read().entries[0]!, weightKg: 99 });
    const again = vi.fn(load);
    const second = await ensureDemoData("2026-11-21", again);
    expect(again).not.toHaveBeenCalled();
    expect(second.read().entries.some((e) => e.weightKg === 99)).toBe(true);
  });

  it("regenerates on a later day", async () => {
    await ensureDemoData("2026-11-21", load);
    const repo = await ensureDemoData("2026-11-22", load);
    expect(repo.read().entries.at(-1)!.recordedAt).toBe("2026-11-22");
    expect(repo.read().entries.some((e) => e.recordedAt === "2026-11-21" && e.waistCm !== undefined)).toBe(false);
  });

  it("reset restores the full data after deletes, and stays in the demo", async () => {
    const repo = await ensureDemoData("2026-11-21", load);
    repo.replace({ ...repo.read(), entries: [] });
    resetDemoData();
    expect(isDemo()).toBe(true);
    const restored = await ensureDemoData("2026-11-21", load);
    expect(restored.read().entries.length).toBeGreaterThan(20);
  });

  it("says so when storage is full", async () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await expect(ensureDemoData("2026-11-21", load)).rejects.toThrow(/^The demo couldn't be saved in this browser/);
  });
});
