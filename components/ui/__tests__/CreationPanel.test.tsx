// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Dialog } from "../Dialog";

afterEach(cleanup);

it("uses the panel for creation and delegates closing to the form guard", async () => {
  const close = vi.fn();
  render(<Dialog open onClose={close} title="Ziel anlegen" presentation="create" size="workspace">
    <input aria-label="Titel" />
  </Dialog>);
  const dialog = await screen.findByRole("dialog", { name: "Ziel anlegen" });
  expect(dialog.getAttribute("data-sce-create-panel")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Dialog schließen" }));
  expect(close).toHaveBeenCalledTimes(1);
  expect(dialog.isConnected).toBe(true);
});

it("keeps the ordinary workspace dialog centred", async () => {
  render(<Dialog open onClose={vi.fn()} title="Vorschau" size="workspace" />);
  expect((await screen.findByRole("dialog")).hasAttribute("data-sce-create-panel")).toBe(false);
});

it("delegates Escape from an input once and respects nested controls", async () => {
  const close = vi.fn();
  render(<Dialog open onClose={close} title="Umbenennen">
    <input aria-label="Name" />
    <input aria-label="Search" onKeyDown={event => event.preventDefault()} />
  </Dialog>);
  const field = await screen.findByLabelText("Name");
  fireEvent.keyDown(screen.getByLabelText("Search"), { key: "Escape" });
  fireEvent.keyDown(field, { key: "Escape", isComposing: true });
  expect(close).not.toHaveBeenCalled();
  fireEvent.keyDown(field, { key: "Escape" });
  expect(close).toHaveBeenCalledTimes(1);
});
