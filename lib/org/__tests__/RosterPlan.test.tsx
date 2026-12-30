// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { RosterPlan } from "../RosterPlan";
import type { PlanningRow } from "../roster-planning";

vi.mock("@/components/shared/PersonAvatar", () => ({ PersonAvatar: () => null }));
afterEach(cleanup);

const row = (id: string, current: string[], upcoming: string[], primary: string | null): PlanningRow => ({
  id, name: id, imageUrl: null, current, upcoming, blockedGroups: [], currentPrimary: primary,
});

test("separates legitimate secondary teams from unresolved primary assignments in the review filter", () => {
  render(<RosterPlan currentName="2026/27" upcomingName="2027/28"
    currentTeams={[{ id: "a", name: "Rot", ageGroup: null }, { id: "b", name: "Blau", ageGroup: null }]}
    upcomingTeams={[{ id: "n", name: "Neu", ageGroup: null }]}
    rows={[row("Fiktiv A", ["a", "b"], [], "a"), row("Fiktiv B", ["a", "b"], [], null),
      row("Fiktiv C", [], ["n"], null)]} />);
  expect(screen.getByText("Hauptteam", { exact: true }).parentElement?.textContent).toBe("Hauptteam · Rot");
  expect(screen.getByText(/Zusatzteam · Blau/)).toBeDefined();
  expect(screen.getByText("Hauptteam prüfen")).toBeDefined();
  expect(screen.queryByRole("combobox", { name: "Zielteam für Fiktiv C" })).toBeNull();
  fireEvent.click(screen.getByRole("switch", { name: /Prüfen · 1/ }));
  expect(screen.queryByText("Fiktiv A")).toBeNull();
  expect(screen.getByText("Fiktiv B")).toBeDefined();
  expect(screen.queryByText("Fiktiv C")).toBeNull();
});

test("allows an independent new draft even when a different existing assignment needs review", () => {
  const save = vi.fn(async () => ({ ok: true as const, revision: 1 }));
  render(<RosterPlan currentName="2026/27" upcomingName="2027/28"
    currentTeams={[{ id: "a", name: "Rot", ageGroup: null }, { id: "b", name: "Blau", ageGroup: null }]}
    upcomingTeams={[{ id: "n", name: "Neu", ageGroup: null }]}
    rows={[row("Fiktiv A", ["a"], [], "a"), row("Fiktiv B", ["a", "b"], [], null)]}
    saveDraftAction={save} />);
  const select = screen.getByRole("combobox", { name: "Zielteam für Fiktiv A" });
  fireEvent.change(select, { target: { value: "n" } });
  expect(within(select).getByRole("option", { name: "Neu" })).toBeDefined();
  const button = screen.getByRole("button", { name: "Entwurf speichern" }) as HTMLButtonElement;
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  expect(save).toHaveBeenCalledWith(0, [{ personId: "Fiktiv A", teamSeasonId: "n" }]);
});

test("focuses a team without losing the other teams' existing draft proposals", () => {
  const save = vi.fn(async () => ({ ok: true as const, revision: 3 }));
  render(<RosterPlan currentName="2026/27" upcomingName="2027/28" initialTeamId="a"
    currentTeams={[{ id: "a", name: "Rot", ageGroup: null }, { id: "b", name: "Blau", ageGroup: null }]}
    upcomingTeams={[{ id: "n", name: "Neu", ageGroup: null }]}
    rows={[row("Fiktiv A", ["a"], [], "a"), row("Fiktiv B", ["b"], [], "b")]}
    draft={{ revision: 2, proposals: [{ personId: "Fiktiv B", teamSeasonId: "n" }] }}
    saveDraftAction={save} />);
  expect(screen.getByText("Fiktiv A")).toBeDefined();
  expect(screen.queryByText("Fiktiv B")).toBeNull();
  fireEvent.change(screen.getByRole("combobox", { name: "Zielteam für Fiktiv A" }), { target: { value: "n" } });
  fireEvent.click(screen.getByRole("button", { name: "Entwurf speichern" }));
  expect(save).toHaveBeenCalledWith(2, [
    { personId: "Fiktiv B", teamSeasonId: "n" }, { personId: "Fiktiv A", teamSeasonId: "n" },
  ]);
  fireEvent.change(screen.getByRole("combobox", { name: "Ausgangsteam filtern" }), { target: { value: "b" } });
  expect(screen.getByText("Fiktiv B")).toBeDefined();
  expect(screen.queryByText("Fiktiv A")).toBeNull();
});

test("requires a reviewed saved draft before internal publication and reflects the resulting primary team",async()=>{
  const proposal={personId:"p1",teamSeasonId:"n"};
  const publish=vi.fn(async()=>({ok:true as const,revision:3,published:[proposal]}));
  const save=vi.fn(async()=>({ok:true as const,revision:2}));
  render(<RosterPlan currentName="2026/27" upcomingName="2027/28"
    currentTeams={[{id:"a",name:"Rot",ageGroup:null}]}
    upcomingTeams={[{id:"n",name:"Neu",ageGroup:null}]}
    rows={[row("p1",["a"],[],"a")]} draft={{revision:1,proposals:[]}}
    saveDraftAction={save} publishDraftAction={publish}/>);
  expect(screen.getByRole("button",{name:"Kader übernehmen"})).toBeDisabled();
  fireEvent.change(screen.getByRole("combobox",{name:"Zielteam für p1"}),{target:{value:"n"}});
  expect(screen.getByRole("button",{name:"Kader übernehmen"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Entwurf speichern"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Kader übernehmen"})).toBeEnabled());
  fireEvent.click(screen.getByRole("button",{name:"Kader übernehmen"}));
  expect(publish).not.toHaveBeenCalled();
  expect(screen.getByRole("region",{name:"Kaderübernahme bestätigen"})).toHaveTextContent("p1");
  fireEvent.click(screen.getByRole("button",{name:"Abbrechen"}));
  expect(publish).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Kader übernehmen"}));
  fireEvent.click(screen.getByRole("button",{name:"Jetzt intern übernehmen"}));
  await waitFor(()=>expect(screen.queryByRole("combobox",{name:"Zielteam für p1"})).toBeNull());
  expect(publish).toHaveBeenCalledWith(2,[proposal],true);
  expect(screen.getByText("1 Zuweisungen intern übernommen.")).toBeVisible();
});

test("saves and reviews a distinct optional secondary team then displays both effective placements",async()=>{
  const proposal={personId:"p1",teamSeasonId:"n",secondaryTeamSeasonId:"x"};
  const publish=vi.fn(async()=>({ok:true as const,revision:3,published:[proposal]}));
  const save=vi.fn(async()=>({ok:true as const,revision:2}));
  render(<RosterPlan currentName="2026/27" upcomingName="2027/28"
    currentTeams={[{id:"a",name:"Rot",ageGroup:null}]}
    upcomingTeams={[{id:"n",name:"Neu",ageGroup:null},{id:"x",name:"Zusatz",ageGroup:null}]}
    rows={[row("p1",["a"],[],"a")]} draft={{revision:1,proposals:[]}}
    saveDraftAction={save} publishDraftAction={publish}/>);
  const main=screen.getByRole("combobox",{name:"Zielteam für p1"});
  fireEvent.change(main,{target:{value:"n"}});
  const extra=screen.getByRole("combobox",{name:"Zusatzteam für p1"});
  expect(within(extra).queryByRole("option",{name:"Neu"})).toBeNull();
  fireEvent.change(extra,{target:{value:"x"}});
  fireEvent.click(screen.getByRole("button",{name:"Entwurf speichern"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Kader übernehmen"})).toBeEnabled());
  expect(save).toHaveBeenCalledWith(1,[proposal]);
  fireEvent.click(screen.getByRole("button",{name:"Kader übernehmen"}));
  expect(screen.getByRole("region",{name:"Kaderübernahme bestätigen"})).toHaveTextContent("Hauptteam: Neu · Zusatzteam: Zusatz");
  fireEvent.click(screen.getByRole("button",{name:"Jetzt intern übernehmen"}));
  await waitFor(()=>expect(screen.queryByRole("combobox",{name:"Zielteam für p1"})).toBeNull());
  expect(publish).toHaveBeenCalledWith(2,[proposal],true);
  expect(screen.getByText("Zusatzteam · Zusatz")).toBeVisible();
});

test("retains reviewed future playing status through the private draft and confirmation",async()=>{
  const proposal={personId:"p1",teamSeasonId:"n",status:"ABSENT" as const};
  const save=vi.fn(async()=>({ok:true as const,revision:2}));
  const publish=vi.fn(async()=>({ok:true as const,revision:3,published:[proposal]}));
  render(<RosterPlan currentName="2026/27" upcomingName="2027/28"
    currentTeams={[{id:"a",name:"Rot",ageGroup:null}]}
    upcomingTeams={[{id:"n",name:"Neu",ageGroup:null}]}
    rows={[row("p1",["a"],[],"a")]} draft={{revision:1,proposals:[{personId:"p1",teamSeasonId:"n"}]}}
    saveDraftAction={save} publishDraftAction={publish}/>);
  const status=screen.getByRole("combobox",{name:"Spielerstatus für p1"});
  expect(within(status).queryByRole("option",{name:"Archiviert"})).toBeNull();
  fireEvent.change(status,{target:{value:"ABSENT"}});
  expect(screen.getByRole("button",{name:"Kader übernehmen"})).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Entwurf speichern"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Kader übernehmen"})).toBeEnabled());
  expect(save).toHaveBeenCalledWith(1,[proposal]);
  fireEvent.click(screen.getByRole("button",{name:"Kader übernehmen"}));
  expect(screen.getByRole("region",{name:"Kaderübernahme bestätigen"})).toHaveTextContent("Abwesend");
  fireEvent.click(screen.getByRole("button",{name:"Jetzt intern übernehmen"}));
  await waitFor(()=>expect(screen.queryByRole("combobox",{name:"Zielteam für p1"})).toBeNull());
  expect(publish).toHaveBeenCalledWith(2,[proposal],true);
});
