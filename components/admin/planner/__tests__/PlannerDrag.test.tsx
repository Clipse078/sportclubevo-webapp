// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MoveHandle } from "../PlannerDrag";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "elementFromPoint");
});

function setup() {
  vi.stubGlobal("PointerEvent", class extends MouseEvent {
    readonly isPrimary = true;
    readonly pointerId = 1;
  });
  const choose = vi.fn();
  render(<MoveHandle days={[{ dayKey: "2026-12-19" }]} title="Training" id="qa"
    expanded={false} choose={choose} />);
  const handle = screen.getByRole("button");
  Object.defineProperty(document, "elementFromPoint", {
    configurable: true, value: () => document.querySelector("[data-plan-drop] b"),
  });
  fireEvent.pointerDown(handle, { clientX: 10 });
  fireEvent.pointerMove(handle, { clientX: 25 });
  return { handle, choose };
}

it("opens the dropped date only once even with the subsequent pointer click", () => {
  const { handle, choose } = setup();
  expect(screen.getByText("19")).toBeTruthy();
  fireEvent.pointerUp(handle);
  fireEvent.click(handle, { detail: 1 });
  expect(choose.mock.calls).toEqual([["2026-12-19"]]);
});

it("cancels with Escape and leaves keyboard activation available", () => {
  const { handle, choose } = setup();
  fireEvent.keyDown(handle, { key: "Escape" });
  fireEvent.pointerUp(handle);
  expect(screen.queryByText("19")).toBeNull();
  expect(choose).not.toHaveBeenCalled();
  fireEvent.click(handle, { detail: 0 });
  expect(choose.mock.calls).toEqual([[]]);
});
