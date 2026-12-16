// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CommunicationInboxPaneResizeHandle } from "@/components/admin/communication/inbox/CommunicationInboxPaneResizeHandle";

let frame: FrameRequestCallback;
beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frame = callback; return 1; });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.style.removeProperty("cursor");
  document.body.style.removeProperty("user-select");
});

function start() {
  const change = vi.fn();
  const end = vi.fn();
  const view = render(<CommunicationInboxPaneResizeHandle orientation="vertical" label="Liste"
    valueNow={38} valueMin={20} valueMax={70} onResizeDelta={change} onResizeEnd={end} />);
  const handle = screen.getByRole("separator");
  fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 100 });
  return { change, end, view };
}

it("measures from the start and flushes the release position exactly once", () => {
  const { change, end } = start();
  fireEvent.pointerMove(window, { pointerId: 1, clientX: 110 });
  fireEvent.pointerMove(window, { pointerId: 1, clientX: 127 });
  frame(0);
  expect(change.mock.calls).toEqual([[27]]);
  fireEvent.pointerUp(window, { pointerId: 2, clientX: 333 });
  expect(end).not.toHaveBeenCalled();
  fireEvent.pointerUp(window, { pointerId: 1, clientX: 142 });
  expect(change.mock.calls).toEqual([[27], [42]]);
  expect(end).toHaveBeenCalledTimes(1);
});

it("rolls back interrupted drags and restores existing document styles on unmount", () => {
  document.body.style.cursor = "pointer";
  document.body.style.userSelect = "text";
  const { change, end, view } = start();
  fireEvent.pointerMove(window, { pointerId: 1, clientX: 82 });
  frame(0);
  fireEvent.pointerCancel(window, { pointerId: 1 });
  expect(change.mock.calls).toEqual([[-18], [0]]);
  expect(end).not.toHaveBeenCalled();
  fireEvent.pointerDown(screen.getByRole("separator"), { button: 0, pointerId: 3, clientX: 122 });
  expect(document.body.style.cursor).toBe("col-resize");
  view.unmount();
  expect(document.body.style.userSelect).toBe("text");
  expect(document.body.style.cursor).toBe("pointer");
  fireEvent.pointerUp(window, { pointerId: 3, clientX: 160 });
  expect(end).not.toHaveBeenCalled();
});
