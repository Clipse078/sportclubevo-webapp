// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import GoalDocumentsSection from "../GoalDocumentsSection";

const endpoint = "/api/targets/goal-a/documents";
const existing = { items: [{ id: "ref1", title: "Local fixture", version: 1 }], more: false };
const options = { items: [{ id: "v2", title: "Example version", version: 2 }], more: false };

afterEach(() => vi.unstubAllGlobals());

const open = () => fireEvent.click(screen.getByRole("button", { name: "Dokumente anzeigen" }));
const search = () => {
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "example" } });
  fireEvent.click(screen.getByRole("button", { name: "Suchen" }));
};

it("requests nothing before intent, and uses the goal-specific download for readers", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(existing));
  vi.stubGlobal("fetch", fetch);
  render(<GoalDocumentsSection targetId="goal-a" canManage={false} />);
  expect(fetch).not.toHaveBeenCalled();
  open();
  const download = await screen.findByRole("link", { name: "Local fixture · Version 1 herunterladen" });
  expect(download).toHaveAttribute("href", endpoint + "?reference=ref1");
  expect(fetch).toHaveBeenCalledExactlyOnceWith(endpoint + "?offset=0", {
    cache: "no-store", signal: expect.any(AbortSignal),
  });
  expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
});

it("searches after intent and writes exactly the chosen version once", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(existing))
    .mockResolvedValueOnce(Response.json(options))
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(Response.json(existing));
  vi.stubGlobal("fetch", fetch);
  render(<GoalDocumentsSection targetId="goal-a" canManage />);
  open();
  await screen.findByRole("link");
  search();
  const option = await screen.findByRole("radio", { name: "Example version · Version 2" });
  const link = screen.getByRole("button", { name: "Version verknüpfen" });
  expect(link).toBeDisabled();
  fireEvent.click(option);
  fireEvent.click(link);
  fireEvent.click(link);
  expect(await screen.findByText("Dokument verknüpft.")).toBeInTheDocument();
  expect(fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toEqual([
    [endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"versionId":"v2"}' }],
  ]);
  expect(fetch).toHaveBeenLastCalledWith(endpoint + "?offset=0", expect.any(Object));
});

it("clears a stale picker response after input changes", async () => {
  let finish: (response: Response) => void = () => {};
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(existing))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", fetch);
  render(<GoalDocumentsSection targetId="goal-a" canManage />);
  open();
  await screen.findByRole("link");
  search();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "changed" } });
  finish(Response.json(options));
  expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
});

it("removes protected rows on close and offers a fresh retry on read failure", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(existing))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ items: [], more: false }));
  vi.stubGlobal("fetch", fetch);
  render(<GoalDocumentsSection targetId="goal-a" canManage={false} />);
  open();
  await screen.findByRole("link");
  open();
  expect(within(screen.getByTestId("goal-documents")).queryByRole("link", { hidden: true })).toBeNull();
  open();
  expect(await screen.findByRole("alert")).toHaveTextContent("Dokumente konnten nicht geladen werden.");
  fireEvent.click(screen.getByRole("button", { name: "Erneut laden" }));
  expect(await screen.findByText("Keine freigegebenen Dokumente verknüpft.")).toBeInTheDocument();
});
