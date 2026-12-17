/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState, type ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { HeaderPopover } from "../HeaderPopover";

const gate = vi.hoisted(() => {
  let resume!: () => void;
  const wait = new Promise<void>(resolve => { resume = resolve; });
  return { wait, resume, started: vi.fn() };
});
vi.mock("@/components/ui/Popover", async () => {
  gate.started();
  await gate.wait;
  return { PopoverContent: ({ children }: { children: ReactNode }) => <div role="dialog">{children}</div> };
});

function Fixture({ name }: { name: string }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, toggle] = useState(false);
  return <>
    <button ref={anchor} onClick={() => toggle(!open)}>Menu</button>
    {open && <HeaderPopover role="dialog" anchorRef={anchor} open onOpenChange={toggle}>{name}</HeaderPopover>}
  </>;
}

it("allows cancellation while loading and reuses only component code on subsequent opens", async () => {
  const ui = render(<Fixture name="First" />);
  const trigger = screen.getByText("Menu");
  fireEvent.click(trigger);
  expect(screen.getByRole("status")).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(trigger);
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole("status")).toBeNull();
  await vi.waitFor(() => expect(gate.started).toHaveBeenCalledOnce());
  gate.resume();
  await vi.dynamicImportSettled();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(trigger);
  expect((await screen.findByRole("dialog")).textContent).toBe("First");
  fireEvent.click(trigger);
  ui.rerender(<Fixture name="Second" />);
  fireEvent.click(trigger);
  expect(screen.getByRole("dialog").textContent).toBe("Second");
});
