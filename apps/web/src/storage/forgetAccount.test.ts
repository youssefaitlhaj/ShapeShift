// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { useFakeStorage } from "../demo/testStorage.js";
import { forgetAccountOnDevice } from "./forgetAccount.js";
import { createLocalRepo, draftKey, stamp } from "./localRepo.js";

beforeEach(() => {
  useFakeStorage();
});

describe("forgetting an account on this device", () => {
  it("removes its records, workout in progress and scanned foods, and only its own", async () => {
    for (const id of ["u1", "u2"]) {
      createLocalRepo(id).saveEntry(stamp({ id: "e", recordedAt: "2026-12-01", weightKg: 80 }));
      localStorage.setItem(draftKey(id), "{}");
    }
    localStorage.setItem("shapeshift.foods.off.v1", "{}");
    localStorage.setItem("shapeshift.theme.v1", "volt");

    await forgetAccountOnDevice("u1");

    const left = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "");
    expect(left.filter((k) => k.includes(".u1."))).toEqual([]);
    expect(left.filter((k) => k.includes(".u2.")).length).toBeGreaterThan(0);
    expect(localStorage.getItem("shapeshift.foods.off.v1")).toBeNull();
    // A device preference, not account data.
    expect(localStorage.getItem("shapeshift.theme.v1")).toBe("volt");
  });
});
