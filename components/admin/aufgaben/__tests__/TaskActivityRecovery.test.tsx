// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TaskActivitySection } from "../TaskActivitySection";

const actions = vi.hoisted(() => ({ loadTaskTimelineAction: vi.fn(), createTaskCommentAction: vi.fn() }));
vi.mock("@/app/(admin)/dashboard/aufgaben/actions", () => actions);
const empty = { ok: true, page: { entries: [], nextCursor: null, hasMore: false } };
const load = actions.loadTaskTimelineAction;
const create = actions.createTaskCommentAction;
function open() {
  render(<TaskActivitySection taskId="qa" currentUserId="u" canCollaborate locale="de-CH" timeZone="Europe/Zurich" />);
}
function send() {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Test" } });
  fireEvent.click(screen.getByRole("button", { name: "Senden" }));
}
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("retries only the timeline after a confirmed save and keeps a new draft", async () => {
  load.mockResolvedValueOnce(empty).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(empty);
  create.mockResolvedValueOnce({ ok: true });
  open();
  await screen.findByText("Noch keine Aktivität.");
  send();
  expect(await screen.findByRole("alert")).toHaveTextContent("Änderung gespeichert");
  expect(screen.queryByText("Noch keine Aktivität.")).toBeNull();
  const input = screen.getByRole("textbox");
  await waitFor(() => expect(input).toHaveValue(""));
  fireEvent.change(input, { target: { value: "Next" } });
  fireEvent.click(screen.getByRole("button", { name: "Aktivität neu laden" }));
  await screen.findByText("Noch keine Aktivität.");
  expect(create).toHaveBeenCalledTimes(1);
  expect(load).toHaveBeenCalledTimes(3);
  expect(input).toHaveValue("Next");
});

it("ignores a late initial response after a newer write and refresh", async () => {
  const late = Promise.withResolvers<unknown>();
  load.mockReturnValueOnce(late.promise).mockResolvedValueOnce(empty);
  create.mockResolvedValueOnce({ ok: true });
  open();
  send();
  await screen.findByText("Noch keine Aktivität.");
  await act(async () => late.resolve({ ok: false, message: "stale" }));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Noch keine Aktivität.")).toBeVisible();
});

it("recovers from rejected first loads and older-page requests", async () => {
  load.mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ ok: true, page: { entries: [], hasMore: true, nextCursor: "older" } })
    .mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(empty);
  open();
  fireEvent.click(await screen.findByRole("button", { name: "Aktivität neu laden" }));
  const older = await screen.findByTestId("task-timeline-load-older");
  fireEvent.click(older);
  expect(await screen.findByRole("alert")).toHaveTextContent("Ältere Einträge");
  expect(older).toBeEnabled();
  fireEvent.click(older);
  await waitFor(() => expect(screen.queryByTestId("task-timeline-load-older")).toBeNull());
  expect(load).toHaveBeenLastCalledWith("qa", "older");
  expect(create).not.toHaveBeenCalled();
});
