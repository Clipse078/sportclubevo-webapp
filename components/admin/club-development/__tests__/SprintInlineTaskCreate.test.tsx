// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import SprintInlineTaskCreate from "../SprintInlineTaskCreate";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(request: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", request);
  const created = vi.fn();
  const view = render(<SprintInlineTaskCreate sprintId="phase" onCreated={created} />);
  fireEvent.click(view.getByTestId("sprint-inline-task-create-toggle"));
  const title = view.getByLabelText("Titel der Aufgabe") as HTMLInputElement;
  fireEvent.change(title, { target: { value: "  Aufbau  " } });
  fireEvent.submit(title.form!);
  return { view, title, created };
}

it("submits a trimmed title and refreshes only after allocation", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ task: { id: "new" }, sprintAllocated: true }));
  const { created } = setup(request);
  await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
  expect(created).toHaveBeenCalledWith("new");
  expect(request).toHaveBeenCalledTimes(1);
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ title: "Aufbau" });
});

it("preserves the draft and does not refresh after a lost response", async () => {
  const request = vi.fn().mockRejectedValueOnce(new Error("offline"));
  const { view, title, created } = setup(request);
  await view.findByRole("alert");
  expect(title.value).toBe("  Aufbau  ");
  expect(created).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledTimes(1);
});

it("recovers partial saves by retrying membership only, even after another failure", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ task: { id: "existing" }, sprintAllocated: false }, { status: 207 }))
    .mockResolvedValueOnce(Response.json({ error: "Fehler" }, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ membership: { taskId: "existing", sprintId: "other" } }))
    .mockResolvedValueOnce(Response.json({ membership: { taskId: "existing", sprintId: "phase" } }, { status: 201 }));
  const { view, created } = setup(request);
  const retry = await view.findByRole("button", { name: "Erneut zuordnen" });
  await waitFor(() => expect((retry as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(retry);
  await view.findByText("Fehler");
  await waitFor(() => expect((retry as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(retry);
  await view.findByText(/Zuordnung nicht bestätigt/);
  expect(created).not.toHaveBeenCalled();
  await waitFor(() => expect((retry as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(retry);
  await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
  expect(created).toHaveBeenCalledWith("existing");
  const base = "/api/club-development/sprints/phase/tasks";
  expect(request.mock.calls.map(([url]) => url)).toEqual([base + "/create", base, base, base]);
  for (const [, init] of request.mock.calls.slice(1)) {
    expect(JSON.parse(init.body)).toEqual({ taskId: "existing" });
  }
});
