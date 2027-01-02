/** @vitest-environment jsdom */
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Sheet } from "../Sheet";
import { Dialog } from "../Dialog";

describe("Sheet Escape ownership", () => {
  it("closes exactly once from inside the focused sheet", () => {
    const onClose = vi.fn();
    render(<Sheet open title="Fixture sheet" onClose={onClose}>
      <button>Inside</button>
    </Sheet>);
    const inside = screen.getByRole("button", { name: "Inside" });
    inside.focus();
    fireEvent.keyDown(inside, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("respects a nested control that consumes Escape and a composing event", () => {
    const onClose = vi.fn();
    render(<Sheet open title="Fixture sheet" onClose={onClose}>
      <input aria-label="Filter" onKeyDown={e => { if (e.key === "Escape") e.preventDefault(); }} />
      <button>Inside</button>
    </Sheet>);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Filter" }), { key: "Escape" });
    fireEvent.keyDown(screen.getByRole("button", { name: "Inside" }), { key: "Escape", isComposing: true });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("dismisses a nested dialog only, then the sheet on a later Escape", () => {
    const onClose = vi.fn();
    function NestedFixture() {
      const [nested, setNested] = useState(false);
      return <Sheet open title="Fixture sheet" onClose={onClose}>
        <button onClick={() => setNested(true)}>Open dialog</button>
        <Dialog open={nested} title="Nested dialog" onClose={() => setNested(false)}>
          <button>Nested action</button>
        </Dialog>
      </Sheet>;
    }
    render(<NestedFixture />);
    const open = screen.getByRole("button", { name: "Open dialog" });
    open.focus();
    fireEvent.click(open);
    fireEvent.keyDown(screen.getByRole("button", { name: "Nested action" }), { key: "Escape" });
    expect(screen.queryByRole("heading", { name: "Nested dialog" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(open).toHaveFocus();
    fireEvent.keyDown(open, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
