// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import InitiativeBacklogWorkspace from "../InitiativeBacklogWorkspace";

vi.mock("next/navigation", () => ({
  usePathname: () => "/vereinsleitung/club-entwicklung",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/admin/initiatives/CreateInitiativeWorkspaceCollapsibleCard", () => ({default: ({canCreate}:{canCreate:boolean}) => canCreate ? <input aria-label="Entwurf"/> : null}));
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

const proposals = ["Training","Finanzen"].map((title,index)=>({
  id:title, slug:title, title, status:"PLANNED", updatedAt:"2026-09-22T12:00:00.000Z",
  backlogPriority:index+1, disposition:"NONE", owner:null, dueDate:null,
}));
it.each(["cancel","saved","reload"])("keeps a draft and restores keyboard focus after %s",async result=>{
  const request = vi.fn(async (_url:string, init?:RequestInit) => init?.method==="PATCH"
    ? result==="reload" ? Response.json({error:"Veraltet"},{status:409}) : Response.json({changed:2})
    : Response.json({initiatives:proposals}));
  vi.stubGlobal("fetch",request);
  render(<InitiativeBacklogWorkspace initialInitiatives={[]} loadOnOpen canManage canView/>);
  const draft=screen.getByLabelText("Entwurf");
  fireEvent.change(draft,{target:{value:"Kurs planen"}});
  const rank={name:"Reihenfolge bearbeiten"};
  fireEvent.click(await screen.findByRole("button",rank));
  expect(screen.getByText("Aufgaben priorisieren")).toHaveFocus();
  expect(draft).not.toBeVisible();
  fireEvent.click(screen.getByLabelText("Nach unten · Training"));
  fireEvent.click(screen.getByRole("button",{name:result==="cancel"?"Abbrechen":"Speichern"}));
  if(result==="reload") fireEvent.click(await screen.findByRole("button",{name:"Neu laden"}));
  await waitFor(()=>expect(screen.getByRole("button",rank)).toHaveFocus());
  expect(screen.getByLabelText("Entwurf")).toHaveValue("Kurs planen");
  expect(!!screen.queryByText("Reihenfolge gespeichert.")).toBe(result==="saved");
  expect(request.mock.calls.filter(([,opts])=>opts?.method==="PATCH")).toHaveLength(result==="cancel"?0:1);
});
