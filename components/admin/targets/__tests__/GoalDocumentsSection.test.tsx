// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import GoalDocumentsSection from "../GoalDocumentsSection";

const endpoint = "/api/targets/goal-a/documents";
const existing = { items: [{ id: "ref1", title: "Local fixture", version: 1 }], more: false };
const options = { items: [{ id: "v2", title: "Example version", version: 2 }], more: false };

afterEach(() => vi.unstubAllGlobals());

const open = () => fireEvent.click(screen.getByRole("button", { name: /Dokument verknüpfen/ }));
const search = () => {
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "example" } });
  fireEvent.click(screen.getByRole("button", { name: "Suchen" }));
};

it("loads only the linked list for readers and uses the goal-specific download", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(existing));
  vi.stubGlobal("fetch", fetch);
  render(<GoalDocumentsSection targetId="goal-a" canManage={false} />);
  expect(screen.queryByTestId("goal-documents-toggle")).toBeNull();
  const download = await screen.findByRole("link", { name: "Local fixture · Version 1 herunterladen" });
  expect(download).toHaveAttribute("href", endpoint + "?reference=ref1");
  expect(fetch).toHaveBeenCalledExactlyOnceWith(endpoint + "?offset=0", {
    cache: "no-store", signal: expect.any(AbortSignal),
  });
  expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button",{name:/Verknüpfung entfernen/})).toBeNull();
});

it("searches after intent and writes exactly the chosen version once", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(existing))
    .mockResolvedValueOnce(Response.json(options))
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(Response.json(existing));
  vi.stubGlobal("fetch", fetch);
  render(<GoalDocumentsSection targetId="goal-a" canManage />);
  await screen.findByRole("link");
  expect(fetch).toHaveBeenCalledTimes(1);
  open();
  search();
  const option = await screen.findByRole("radio", { name: "Example version · Version 2" });
  const link = screen.getByRole("button", { name: "Version verknüpfen" });
  expect(link).toBeDisabled();
  fireEvent.click(option);
  fireEvent.click(link);
  fireEvent.click(link);
  expect(await screen.findByText("Dokument verknüpft.")).toBeInTheDocument();
  expect(screen.queryByRole("searchbox")).toBeNull();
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
  await screen.findByRole("link");
  expect(fetch).toHaveBeenCalledTimes(1);
  open();
  search();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "changed" } });
  finish(Response.json(options));
  expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
});

it("removes protected rows on a goal change and offers a fresh retry on read failure", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(existing))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ items: [], more: false }));
  vi.stubGlobal("fetch", fetch);
  const view = render(<GoalDocumentsSection targetId="goal-a" canManage={false} />);
  await screen.findByRole("link");
  view.rerender(<GoalDocumentsSection targetId="goal-b" canManage={false} />);
  expect(within(screen.getByTestId("goal-documents")).queryByRole("link", { hidden: true })).toBeNull();
  expect(await screen.findByRole("alert")).toHaveTextContent("Dokumente konnten nicht geladen werden.");
  fireEvent.click(screen.getByRole("button", { name: "Erneut laden" }));
  expect(await screen.findByText("Keine freigegebenen Dokumente verknüpft.")).toBeInTheDocument();
});

it.each(["search", "save"])("closes the picker when the parent closes during %s", async step => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(existing));
  if (step === "save") fetch.mockResolvedValueOnce(Response.json(options));
  fetch.mockResolvedValueOnce(new Response(null, { status: 409 }));
  vi.stubGlobal("fetch", fetch);
  render(<GoalDocumentsSection targetId="goal-a" canManage />);
  await screen.findByRole("link");
  open();
  search();
  if (step === "save") {
    fireEvent.click(await screen.findByRole("radio"));
    fireEvent.click(screen.getByRole("button", { name: "Version verknüpfen" }));
  }
  expect(await screen.findByRole("alert")).toHaveTextContent("schreibgeschützt");
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.queryByTestId("goal-documents-toggle")).toBeNull();
  expect(screen.getByRole("link")).toHaveAttribute("href", endpoint + "?reference=ref1");
  expect(screen.queryByText("Dokument verknüpft.")).toBeNull();
  expect(fetch.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(step === "save" ? 1 : 0);
});

it("clears pending search and protected choices when the picker closes", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(existing))
    .mockImplementationOnce(() => new Promise(() => {}));
  vi.stubGlobal("fetch", fetch);
  render(<GoalDocumentsSection targetId="goal-a" canManage />);
  await screen.findByRole("link");
  open();
  search();
  fireEvent.click(screen.getByRole("button", { name: "Schliessen" }));
  expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
  expect(screen.queryByRole("searchbox", { hidden: true })).toBeNull();
  expect(screen.queryByRole("radio", { hidden: true })).toBeNull();
});

it("drops an outstanding search after role revocation and only reloads the authorised list", async () => {
  let finish: (response: Response) => void = () => {};
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(existing))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(Response.json({ items: [], more: false }));
  vi.stubGlobal("fetch", fetch);
  const view = render(<GoalDocumentsSection targetId="goal-a" canManage />);
  await screen.findByRole("link");
  open();
  search();
  view.rerender(<GoalDocumentsSection targetId="goal-a" canManage={false} />);
  finish(Response.json(options));
  expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
  expect(await screen.findByText("Keine freigegebenen Dokumente verknüpft.")).toBeVisible();
  expect(screen.queryByTestId("goal-documents-toggle")).toBeNull();
  expect(screen.queryByRole("radio", { hidden: true })).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
  expect(document.querySelector('input[type="file"]')).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(3);
});

it("removes only the selected link with a single guarded DELETE and refreshes", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(existing))
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(Response.json({ items: [], more: false }));
  vi.stubGlobal("fetch", fetch);
  render(<GoalDocumentsSection targetId="goal-a" canManage />);
  const remove = await screen.findByRole("button", { name: "Verknüpfung entfernen: Local fixture" });
  expect(remove).toHaveClass("size-11");
  fireEvent.click(remove);fireEvent.click(remove);
  expect(await screen.findByText("Verknüpfung entfernt.")).toBeVisible();
  expect(await screen.findByText("Keine freigegebenen Dokumente verknüpft.")).toBeVisible();
  expect(fetch.mock.calls.filter(([,init])=>init?.method==="DELETE")).toEqual([[endpoint+"?reference=ref1",{method:"DELETE"}]]);
});
it("keeps links on closure and removes the edit controls", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(existing)).mockResolvedValueOnce(new Response(null,{status:409}));
  vi.stubGlobal("fetch", fetch);
  render(<GoalDocumentsSection targetId="goal-a" canManage />);
  fireEvent.click(await screen.findByRole("button",{name:"Verknüpfung entfernen: Local fixture"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("schreibgeschützt");
  expect(screen.queryByRole("button",{name:"Verknüpfung entfernen: Local fixture"})).toBeNull();
  expect(screen.getByRole("link")).toHaveAttribute("href",endpoint+"?reference=ref1");
});
