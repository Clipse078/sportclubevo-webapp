// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { InternalCommentsPanel } from "../InternalCommentsPanel";

const props = {
  tenantSlug: "test", targetType: "REGISTRATION" as const,
  targetId: "one", canEdit: true, currentUserId: "user",
};
const result = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const empty = () => result({}, 404);
const existing = () => result({ thread: { id: "thread" } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Kommentieren" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("does not flash an empty state or use a late lookup for a different record", async () => {
  let resolve!: (response: Response) => void;
  const first = new Promise<Response>(done => { resolve = done; });
  const request = vi.fn<typeof fetch>().mockReturnValueOnce(first).mockResolvedValueOnce(empty());
  vi.stubGlobal("fetch", request);
  const ui = render(<InternalCommentsPanel {...props} />);
  expect(screen.getByRole("status")).toBeVisible();
  expect(screen.queryByText(/Noch keine/)).toBeNull();
  ui.rerender(<InternalCommentsPanel {...props} targetId="two" />);
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: "Nur zwei" } });
  await act(async () => { resolve(existing()); await first; });
  expect(request).toHaveBeenCalledTimes(2);
  expect(input).toHaveValue("Nur zwei");
  ui.rerender(<InternalCommentsPanel {...props} enabled={false} />);
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("leaves missing threads untouched for readers and never offers a composer", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(empty());
  vi.stubGlobal("fetch", request);
  render(<InternalCommentsPanel {...props} canEdit={false} />);
  expect(await screen.findByText(/Noch keine/)).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it("creates the thread only on submission and keeps text after rejection", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(empty())
    .mockResolvedValueOnce(existing()).mockResolvedValueOnce(result({}, 403));
  vi.stubGlobal("fetch", request);
  render(<InternalCommentsPanel {...props} />);
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: "Entwurf" } });
  expect(request).toHaveBeenCalledTimes(1);
  submit();
  expect(await screen.findByRole("alert")).toHaveTextContent("Speichern nicht bestätigt");
  expect(input).toHaveValue("Entwurf");
  expect(request.mock.calls.map(([url, options]) => [String(url).split("/").pop(), options?.method ?? "GET"])).toEqual([
    ["threads?targetType=REGISTRATION&targetId=one", "GET"], ["threads", "POST"], ["comments", "POST"],
  ]);
});

it("retries only the read after a confirmed write and failed refresh", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(existing())
    .mockResolvedValueOnce(result({ comments: [] }))
    .mockResolvedValueOnce(result({ comment: { id: "one", threadId: "thread", body: "Test", authorDisplayName: "QA", authorUserId: "user", createdAt: "2026-01-01T12:00:00Z", mentions: [] } }, 201))
    .mockResolvedValueOnce(result({}, 503))
    .mockResolvedValueOnce(result({ comments: [] }));
  vi.stubGlobal("fetch", request);
  render(<InternalCommentsPanel {...props} />);
  fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Test" } });
  submit();
  expect(await screen.findByText(/Änderung gespeichert/)).toBeVisible();
  expect(screen.getByText("Test")).toBeVisible();
  const nextDraft = screen.getByRole("textbox");
  expect(nextDraft).toHaveValue("");
  fireEvent.change(nextDraft, { target: { value: "New draft" } });
  fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(screen.getByRole("textbox")).toHaveValue("New draft");
  expect(request.mock.calls.map(([, options]) => options?.method ?? "GET")).toEqual([
    "GET", "GET", "POST", "GET", "GET",
  ]);
});
