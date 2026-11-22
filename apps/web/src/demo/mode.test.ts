// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_GENERATED_ON, consumeDemoPath, enterDemo, isDemo, leaveDemo } from "./mode.js";
import { useFakeStorage } from "./testStorage.js";

describe("demo mode", () => {
  beforeEach(() => {
    useFakeStorage();
    history.replaceState(null, "", "/");
  });

  it("is off until entered, and off again after leaving", () => {
    expect(isDemo()).toBe(false);
    enterDemo();
    expect(isDemo()).toBe(true);
    leaveDemo();
    expect(isDemo()).toBe(false);
  });

  it("never touches a real account's keys", () => {
    const real = {
      "shapeshift.session": "1",
      "shapeshift.user": '{"id":"u1"}',
      "shapeshift.u.u1.entries": "[]",
      "shapeshift.entries.v1": "[]",
      "shapeshift.theme.v1": "dark",
    };
    for (const [k, v] of Object.entries(real)) localStorage.setItem(k, v);
    sessionStorage.setItem("shapeshift.mealDraft.u1.new", "{}");

    enterDemo();
    localStorage.setItem("shapeshift.u.demo.entries", "[1]");
    localStorage.setItem("shapeshift.demo.theme.v1", "light");
    localStorage.setItem(DEMO_GENERATED_ON, "2026-11-21");
    sessionStorage.setItem("shapeshift.mealDraft.demo.new", "{}");
    leaveDemo();

    for (const [k, v] of Object.entries(real)) expect(localStorage.getItem(k)).toBe(v);
    expect(sessionStorage.getItem("shapeshift.mealDraft.u1.new")).toBe("{}");
    expect(localStorage.getItem("shapeshift.u.demo.entries")).toBeNull();
    expect(localStorage.getItem("shapeshift.demo.theme.v1")).toBeNull();
    expect(localStorage.getItem(DEMO_GENERATED_ON)).toBeNull();
    expect(sessionStorage.getItem("shapeshift.mealDraft.demo.new")).toBeNull();
  });

  it("turns /demo into / and enters the demo", () => {
    history.replaceState(null, "", "/demo");
    consumeDemoPath();
    expect(location.pathname).toBe("/");
    expect(isDemo()).toBe(true);
  });

  it("leaves other paths alone", () => {
    history.replaceState(null, "", "/training");
    consumeDemoPath();
    expect(location.pathname).toBe("/training");
    expect(isDemo()).toBe(false);
  });
});
