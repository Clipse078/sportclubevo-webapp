// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import InitiativeBacklogWorkspace from "../InitiativeBacklogWorkspace";

vi.mock("next/navigation", () => ({
  usePathname: () => "/vereinsleitung/club-entwicklung",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/admin/initiatives/CreateInitiativeWorkspaceCollapsibleCard", () => ({default: () => null}));
vi.mock("../VorhabenWorkspaceCardList", () => ({default: () => <div>Einträge</div>}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("cancels obsolete searches and clears filters without losing the selected goal", async () => {
  const request = vi.fn().mockImplementationOnce(() => new Promise(() => {}))
    .mockImplementation(() => Promise.resolve(Response.json({ initiatives: [] })));
  vi.stubGlobal("fetch", request);
  render(<InitiativeBacklogWorkspace initialInitiatives={[]} canView canManage={false} initialTargetId="goal" />);
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, {target:{value:"Alt"}});
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  fireEvent.change(search, {target:{value:"Kurs"}});
  expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  expect(await screen.findByText("0 Treffer")).toBeTruthy();
  expect(request.mock.calls[1][0]).toContain("search=Kurs&targetId=goal");
  fireEvent.click(screen.getByRole("button", {name:"Filter zurücksetzen"}));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(request.mock.calls[2][0]).toMatch(/backlog\?targetId=goal$/);
  expect(search).toHaveValue("");
});

it("does not load or display records without access", () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  const ui = render(<InitiativeBacklogWorkspace initialInitiatives={[]} loadOnOpen canView={false} canManage={false} />);
  expect(ui.container).toBeEmptyDOMElement();
  expect(request).not.toHaveBeenCalled();
});
