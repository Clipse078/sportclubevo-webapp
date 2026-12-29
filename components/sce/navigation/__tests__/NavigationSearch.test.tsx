/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NavigationSearch } from "../NavigationSearch";
import type { NavigationDomain } from "@/lib/nav/app-navigation-domains";

const model = [{ destinations: [{ label: "Aufgaben", href: "/dashboard/aufgaben" }] }] as unknown as NavigationDomain[];
const navigate = vi.fn();
const resolveHref = vi.fn((href: string) => href + "?season=fixture");
const fetcher = vi.fn();
const row = { kind: "goals", title: "Synthetic goal", href: "/vereinsleitung/targets/fixture", reference: "SCE-000047", status: "Aktiv" };
function deferred() {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>(r => { resolve = r; });
  return { resolve, promise };
}
function response(results: unknown[]) {
  return { ok: true, json: async () => ({ results }) } as Response;
}
function setup() {
  render(<NavigationSearch domains={model} domainLabel={() => "Verein"} navigate={navigate} resolveHref={resolveHref} beforeOpen={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Verein durchsuchen" }));
  return screen.getByRole("combobox");
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetcher);
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true; } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); } },
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("SCE search dialog", () => {
  it("shows local destinations immediately and doesn't fetch for empty input", () => {
    const input = setup();
    expect(screen.getByRole("option", { name: /Aufgaben/ })).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(navigate).toHaveBeenCalledWith("/dashboard/aufgaben?season=fixture");
  });
  it("opens an exact authorized result without mutating its route or accepting injected links", async () => {
    fetcher.mockResolvedValue(response([row, { ...row, href: "//example.invalid" }, { ...row, href: "/vereinsleitung/targets/../private" }]));
    const input = setup();
    fireEvent.change(input, { target: { value: "SCE-47" } });
    expect(await screen.findByRole("option", { name: /Synthetic goal/ })).toBeTruthy();
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: "POST", cache: "no-store", body: JSON.stringify({ query: "SCE-47" }) });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(navigate).toHaveBeenCalledWith(row.href);
    expect(resolveHref).not.toHaveBeenCalled();
  });
  it.each([
    { kind: "people", query: "Personen Müller", title: "Fixture person", href: "/dashboard/persons/person", wrong: "/dashboard/teams/person" },
    { kind: "teams", query: "Team F2", title: "Fixture team", href: "/dashboard/teams/team", wrong: "/dashboard/persons/team" },
  ])("opens an authorized $kind result and rejects a cross-kind route", async ({ kind, query, title, href, wrong }) => {
    const result = { kind, title, href, reference: null, status: null };
    fetcher.mockResolvedValue(response([result, { ...result, href: wrong }, { ...result, href: "//example.invalid" }]));
    const input = setup();
    fireEvent.change(input, { target: { value: query } });
    expect(await screen.findByRole("option", { name: new RegExp(title) })).toBeTruthy();
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(navigate).toHaveBeenCalledWith(href);
    expect(resolveHref).not.toHaveBeenCalled();
  });
  it("aborts superseded requests, ignores stale replies and labels unsupported queries", async () => {
    const old = deferred(), fresh = deferred();
    fetcher.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    const input = setup();
    fireEvent.change(input, { target: { value: "SCE-47" } });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    fireEvent.change(input, { target: { value: "SCE-48" } });
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => { fresh.resolve(response([{ ...row, title: "Current result" }])); });
    expect(await screen.findByText("Current result")).toBeTruthy();
    await act(async () => { old.resolve(response([row])); });
    expect(screen.queryByText("Synthetic goal")).toBeNull();
    fireEvent.change(input, { target: { value: "Team:F2 morgen" } });
    expect(screen.getByRole("status").textContent).toContain("noch nicht verfügbar");
    expect(screen.queryByText("Current result")).toBeNull();
  });
  it("shows an explicit fetch failure and clears results on close", async () => {
    fetcher.mockRejectedValueOnce(new Error("network"));
    const input = setup();
    fireEvent.change(input, { target: { value: "SCE-47" } });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("vorübergehend"));
    fireEvent.click(screen.getByRole("button", { name: "Suche schliessen" }));
    expect(navigate).not.toHaveBeenCalled();
  });
});
