// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import SprintClosePanel from "../SprintClosePanel";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  refresh.mockReset();
});

function open() {
  render(<SprintClosePanel sprintId="current" memberships={[
    { taskId: "a", title: "Planung", status: "OPEN" },
    { taskId: "b", title: "Termin", status: "IN_PROGRESS" },
    { taskId: "c", title: "Ziel", status: "DONE" },
  ]} />);
  fireEvent.click(screen.getByRole("button", { name: /abschließen/ }));
  return screen.getAllByRole("button", { name: /abschließen/ })[1] as HTMLButtonElement;
}

function transfer() {
  fireEvent.click(screen.getByRole("radio", { name: /verschieben/ }));
}

it("loads destinations on demand, supports bulk and individual choices and requires a report", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ sprints: [
      { id: "current", title: "Jetzt", status: "ACTIVE" },
      { id: "past", title: "Archiv", status: "COMPLETED" },
      { id: "first", title: "März", status: "PLANNED" },
      { id: "second", title: "April", status: "PLANNED" },
    ] }))
    .mockResolvedValueOnce(Response.json({ report: { finishedCount: 1, unfinishedCount: 2 } }));
  vi.stubGlobal("fetch", request);
  const submit = open();
  expect(request).not.toHaveBeenCalled();
  transfer();
  expect(submit.disabled).toBe(true);
  const [all, first, second] = await screen.findAllByRole("combobox") as HTMLSelectElement[];
  expect(all.options.length).toBe(3);
  fireEvent.change(all, { target: { value: "first" } });
  expect(first.value).toBe("first");
  expect(second.value).toBe("first");
  fireEvent.change(second, { target: { value: "second" } });
  expect(all.value).toBe("");
  fireEvent.click(submit);
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(JSON.parse(request.mock.calls[1][1].body).taskDestinations).toEqual([
    { taskId: "a", disposition: "FUTURE_SPRINT", moveToSprintId: "first" },
    { taskId: "b", disposition: "FUTURE_SPRINT", moveToSprintId: "second" },
  ]);
  expect(screen.getByText(/Erledigt: 1, offen: 2/)).toBeTruthy();
  expect(submit.disabled).toBe(true);
  expect(submit.querySelector("svg")).toBeNull();
});

it("allows retrying failed destinations and closing to backlog when no target exists", async () => {
  const request = vi.fn().mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ sprints: [] }))
    .mockResolvedValueOnce(Response.json({}));
  vi.stubGlobal("fetch", request);
  const submit = open();
  transfer();
  fireEvent.click(await screen.findByText("Erneut versuchen"));
  await screen.findByText(/Keine Zielphase verfügbar/);
  expect(submit.disabled).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: /Backlog/ }));
  fireEvent.click(submit);
  expect((await screen.findByRole("alert")).textContent).toContain("nicht bestätigt");
  expect(refresh).not.toHaveBeenCalled();
  await waitFor(() => expect(submit.disabled).toBe(false));
});

it("requires an explicit decision before closing with unfinished work", () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  const submit = open();
  expect(submit).toBeDisabled();
  fireEvent.click(submit);
  expect(request).not.toHaveBeenCalled();
  const backlog = screen.getByRole("radio", { name: /Backlog/ });
  expect(backlog).not.toBeChecked();
  fireEvent.click(backlog);
  expect(submit).toBeEnabled();
});

it("does not require a destination for completed and cancelled tasks", () => {
  render(<SprintClosePanel sprintId="finished" memberships={[
    { taskId: "done", title: "Bericht", status: "DONE" },
    { taskId: "cancelled", title: "Absage", status: "CANCELLED" },
  ]} />);
  fireEvent.click(screen.getByRole("button", { name: /abschließen/ }));
  expect(screen.queryByRole("radio", { name: /Backlog/ })).toBeNull();
  expect(screen.getAllByRole("button", { name: /abschließen/ })[1]).toBeEnabled();
});
