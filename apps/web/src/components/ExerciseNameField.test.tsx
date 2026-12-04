// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ExerciseNameField } from "./ExerciseNameField.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  document.body.innerHTML = "";
});

it("lets a finger land on the list to scroll it, and picks only on a tap", () => {
  const onChange = vi.fn();
  const host = document.body.appendChild(document.createElement("div"));
  act(() => createRoot(host).render(<ExerciseNameField value="" onChange={onChange} known={[]} />));
  act(() => host.querySelector("input")!.focus());

  const option = host.querySelector<HTMLElement>('[role="option"]')!;
  act(() => option.dispatchEvent(new Event("pointerdown", { bubbles: true })));
  expect(onChange).not.toHaveBeenCalled();
  expect(host.querySelector('[role="listbox"]')).not.toBeNull();

  act(() => option.click());
  expect(onChange).toHaveBeenCalledWith("Bench press");
});
