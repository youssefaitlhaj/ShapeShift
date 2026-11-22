// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "./api.js";
import { DEMO_USER, enterDemo } from "./demo/mode.js";
import { useFakeStorage } from "./demo/testStorage.js";

describe("request in the demo", () => {
  beforeEach(() => {
    useFakeStorage();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("refuses every request without fetching, even with a real session hint", async () => {
    localStorage.setItem("shapeshift.session", "1");
    localStorage.setItem("shapeshift.user", JSON.stringify(DEMO_USER));
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    enterDemo();

    await expect(request("/auth/me")).rejects.toMatchObject({ status: 0, message: "Not in the demo." });
    await expect(request("/foods/search?q=milk")).rejects.toMatchObject({ status: 0 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("still fetches outside the demo", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));

    await request("/auth/logout", { method: "POST" });
    expect(fetchSpy).toHaveBeenCalledOnce();
  });
});
