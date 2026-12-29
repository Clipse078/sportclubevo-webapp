// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PeoplePicker } from "../PeoplePicker";

const person = (id: string) => ({
  id, firstName: id, lastName: "Muster", displayName: null, email: null, phone: null,
});
const onSelect = vi.fn();
const pending: { resolve: (value: Response) => void; signal?: AbortSignal }[] = [];
const input = () => screen.getByRole("combobox");
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(300); });
const respond = (index: number, names: string[], status = 200) => act(async () => {
  pending[index].resolve(Response.json(names.map(person), { status }));
});

beforeEach(() => {
  vi.useFakeTimers();
  onSelect.mockReset();
  pending.length = 0;
  // Deliberately allow old responses to settle even when fetch was aborted.
  vi.stubGlobal("fetch", vi.fn((_url: string, options: { signal?: AbortSignal }) =>
    new Promise<Response>(resolve => pending.push({ resolve, signal: options.signal })),
  ));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("does not reopen old player results after switching team seasons", async () => {
  const view = (id: string) => <PeoplePicker mode="player" teamSeasonId={id} onSelect={onSelect} />;
  const { rerender } = render(view("first"));
  type("Mu");
  await tick();
  rerender(view("second"));
  await tick();
  await respond(1, ["Current"]);
  await respond(0, ["Old"]);
  expect(screen.queryByText("Old Muster")).toBeNull();
  expect(pending[0].signal?.aborted).toBe(true);
  fireEvent.keyDown(input(), { key: "Enter" });
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(person("Current"));
});

it("blocks stale keyboard selection during the debounce interval", async () => {
  render(<PeoplePicker onSelect={onSelect} />);
  type("Mu");
  await tick();
  await respond(0, ["Old"]);
  type("Mue");
  fireEvent.keyDown(input(), { key: "Enter" });
  expect(onSelect).not.toHaveBeenCalled();
  expect(screen.queryByText("Old Muster")).toBeNull();
  expect(screen.queryByText("Keine Personen gefunden.")).toBeNull();
});

it("ignores an earlier error after the latest search succeeds", async () => {
  render(<PeoplePicker onSelect={onSelect} />);
  type("Mu");
  await tick();
  type("Mus");
  await tick();
  await respond(1, ["Current"]);
  await respond(0, [], 403);
  expect(screen.getByText("Current Muster")).toBeInTheDocument();
  expect(screen.queryByText("Personensuche fehlgeschlagen.")).toBeNull();
});

it("displays an empty state only after a successful empty search", async () => {
  render(<PeoplePicker onSelect={onSelect} />);
  type("Mu");
  expect(screen.queryByText("Keine Personen gefunden.")).toBeNull();
  await tick();
  await respond(0, []);
  expect(screen.getByText("Keine Personen gefunden.")).toBeInTheDocument();
  expect(input()).toHaveAttribute("aria-expanded", "false");
});

it("immediately removes newly excluded IDs and keeps the active option selectable", async () => {
  const { rerender } = render(<PeoplePicker onSelect={onSelect} />);
  type("Mu");
  await tick();
  await respond(0, ["One", "Two"]);
  fireEvent.keyDown(input(), { key: "ArrowDown" });
  rerender(<PeoplePicker onSelect={onSelect} excludeIds={["Two"]} />);
  expect(screen.queryByText("Two Muster")).toBeNull();
  const option = screen.getByRole("option");
  expect(option.id).not.toBe("");
  expect(input()).toHaveAttribute("aria-activedescendant", option.id);
  fireEvent.keyDown(input(), { key: "Enter" });
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(person("One"));
  expect(fetch).toHaveBeenCalledTimes(1);
});

it.each(["Escape", "disable", "unmount", "outside"])("cancels a pending search on %s", async action => {
  const { rerender, unmount } = render(<PeoplePicker onSelect={onSelect} />);
  type("Mu");
  await tick();
  if (action === "Escape") fireEvent.keyDown(input(), { key: "Escape" });
  if (action === "disable") rerender(<PeoplePicker onSelect={onSelect} disabled />);
  if (action === "unmount") unmount();
  if (action === "outside") fireEvent.mouseDown(document.body);
  await respond(0, ["Late"]);
  expect(screen.queryByText("Late Muster")).toBeNull();
  expect(pending[0].signal?.aborted).toBe(true);
  expect(onSelect).not.toHaveBeenCalled();
});

it("does not reuse settled matches after re-enabling a picker", async () => {
  const { rerender } = render(<PeoplePicker onSelect={onSelect} />);
  type("Mu");
  await tick();
  await respond(0, ["Old"]);
  rerender(<PeoplePicker onSelect={onSelect} disabled />);
  rerender(<PeoplePicker onSelect={onSelect} />);
  expect(screen.queryByText("Old Muster")).toBeNull();
  await tick();
  await respond(1, ["Current"]);
  expect(screen.getByText("Current Muster")).toBeInTheDocument();
});

it("keeps the active option in view and lets a second Escape reach the dialog", async () => {
  const parent = vi.fn();
  render(<div onKeyDown={parent}><PeoplePicker onSelect={onSelect} /></div>);
  type("Mu");
  await tick();
  await respond(0, ["First", "Second"]);
  const second = screen.getAllByRole("option")[1];
  second.scrollIntoView = vi.fn();
  fireEvent.keyDown(input(), { key: "ArrowDown" });
  expect(second.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  expect(input()).toHaveAttribute("aria-activedescendant", second.id);
  parent.mockClear();
  fireEvent.keyDown(input(), { key: "Escape" });
  expect(parent).not.toHaveBeenCalled();
  expect(screen.queryByRole("listbox")).toBeNull();
  fireEvent.keyDown(input(), { key: "Escape" });
  expect(parent).toHaveBeenCalledOnce();
});
