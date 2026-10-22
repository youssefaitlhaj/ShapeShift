// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { clearMealDrafts, readMealDraft, writeMealDraft } from "./mealDrafts.js";

describe("meal drafts", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("are kept per account: one user's plate never opens for another", () => {
    writeMealDraft("alice", "new", { name: "Alice's lunch" });
    expect(readMealDraft("alice", "new")).toEqual({ name: "Alice's lunch" });
    expect(readMealDraft("bob", "new")).toBeNull();
  });

  it("are removed by writing null", () => {
    writeMealDraft("alice", "new", { name: "x" });
    writeMealDraft("alice", "new", null);
    expect(readMealDraft("alice", "new")).toBeNull();
  });

  it("are all wiped at sign-out, and nothing else is", () => {
    writeMealDraft("alice", "new", { name: "x" });
    writeMealDraft("bob", "m1", { name: "y" });
    window.sessionStorage.setItem("something.else", "keep");
    clearMealDrafts();
    expect(readMealDraft("alice", "new")).toBeNull();
    expect(readMealDraft("bob", "m1")).toBeNull();
    expect(window.sessionStorage.getItem("something.else")).toBe("keep");
  });
});
