// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import TeamRolloverPanel from "../TeamRolloverPanel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/icons/ProductDomainSceIcon", () => ({ ProductDomainSceIcon: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const teams = Array.from({ length: 6 }, (_, i) => ({
  id: String(i), name: (i < 2 ? "Junioren " : "Aktive ") + i,
  slug: "group-" + i, hasOrgUnitHistory: i !== 5,
  sourceSeasonName: i === 0 ? "Saison 2026/27" : "Saison 2025/26", needsPrimaryReview: i === 0,
  sportOffer: i === 0 ? { tournamentOnly: true, standingsEnabled: false } : null,
}));
const response = { ok: true, json: async () => ({ candidates: teams }) };
const button = (name: string) => screen.getByRole("button", { name });
const panel = (id = "next") => <TeamRolloverPanel seasonId={id} seasonName="Sommer" />;

it("scopes deselection to matches and reveals hidden choices before confirmation", async () => {
  const request = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", request);
  render(panel());
  fireEvent.click(button("Teams übernehmen"));
  const search = await screen.findByLabelText("Teams suchen");
  expect(screen.getByText("Saison 2026/27")).toBeVisible();
  expect(screen.getByText("Hauptzuordnung prüfen")).toBeVisible();
  expect(screen.getAllByRole("switch", { name: /^(?!Sportangebot).* übernehmen$/, checked: true })).toHaveLength(6);
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  fireEvent.change(search, { target: { value: "junioren" } });
  expect(screen.getAllByRole("switch", { name: /^(?!Sportangebot).* übernehmen$/ })).toHaveLength(2);
  fireEvent.click(button("2 abwählen"));
  expect(screen.getByText(/4 ausserhalb des Filters/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "4 Teams übernehmen" })).toBeNull();
  fireEvent.click(button("Auswahl prüfen"));
  expect(screen.getAllByRole("switch", { name: /^(?!Sportangebot).* übernehmen$/, checked: true })).toHaveLength(4);
  expect(button("4 Teams übernehmen")).toBeEnabled();
  expect(request).toHaveBeenCalledTimes(1);
});

it("keeps teams without previous units eligible and scopes selection to filtered results", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  render(panel());
  fireEvent.click(button("Teams übernehmen"));
  const filter = await screen.findByLabelText("Teamansicht");
  fireEvent.click(button("6 abwählen"));
  fireEvent.change(filter, { target: { value: "missing" } });
  fireEvent.click(button("1 auswählen"));
  expect(screen.getByRole("switch", { name: /^(?!Sportangebot).* übernehmen$/, checked: true })).toBeEnabled();
  expect(button("1 Team übernehmen")).toBeEnabled();
  fireEvent.click(button("Filter zurücksetzen"));
  fireEvent.change(screen.getByLabelText("Teams suchen"), { target: { value: "GROUP-5" } });
  expect(screen.getByRole("switch", { name: /^(?!Sportangebot).* übernehmen$/, checked: true })).toBeTruthy();
});

it("clears stale results on reopen and permits a read retry", async () => {
  const request = vi.fn().mockResolvedValueOnce(response)
    .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Fehler" }) })
    .mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", request);
  render(panel());
  fireEvent.click(button("Teams übernehmen"));
  await screen.findByLabelText("Teams suchen");
  fireEvent.click(button("Schliessen"));
  fireEvent.click(button("Teams übernehmen"));
  await screen.findByRole("alert");
  expect(screen.queryAllByRole("switch", { name: /^(?!Sportangebot).* übernehmen$/ })).toHaveLength(0);
  expect(screen.queryByRole("button", { name: "6 Teams übernehmen" })).toBeNull();
  fireEvent.click(button("Erneut laden"));
  await screen.findByLabelText("Teams suchen");
  expect(screen.getAllByRole("switch", { name: /^(?!Sportangebot).* übernehmen$/ })).toHaveLength(6);
  expect(request).toHaveBeenCalledTimes(3);
});

it("describes private rollover before confirmation and sends only the selected teams", async () => {
  const request = vi.fn().mockResolvedValueOnce(response)
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ createdCount: 6, alreadyPresentCount: 0, rejectedCount: 0, outcomes: [] }),
    });
  vi.stubGlobal("fetch", request);
  render(panel());
  fireEvent.click(button("Teams übernehmen"));
  const confirm = await screen.findByRole("button", { name: "6 Teams übernehmen" });
  expect(confirm).toHaveAccessibleDescription(/Website und Infoboard sind für neue Team-Saisons ausgeschaltet/);
  expect(request).toHaveBeenCalledTimes(1);

  fireEvent.click(confirm);
  await screen.findByText(/6 übernommen/);
  expect(request).toHaveBeenCalledTimes(2);
  expect(JSON.parse(request.mock.calls[1]![1].body)).toEqual({ teamIds: teams.map(team => team.id) });
});

it("previews selected teams' sport offer only after opt-in and shows the confirmed result", async () => {
  const request = vi.fn().mockResolvedValueOnce(response).mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      createdCount: 6, alreadyPresentCount: 0, rejectedCount: 0, sportOfferCarriedCount: 1, outcomes: [],
    }),
  });
  vi.stubGlobal("fetch", request);
  render(panel());
  fireEvent.click(button("Teams übernehmen"));
  const toggle = await screen.findByRole("switch", { name: "Sportangebot übernehmen" });
  expect(toggle).toHaveAttribute("aria-checked", "false");
  expect(screen.queryByText("Turniere statt Einzelspiele")).not.toBeInTheDocument();
  fireEvent.click(toggle);
  expect(screen.getByText("Turniere statt Einzelspiele")).toBeVisible();
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(button("6 Teams übernehmen"));
  await screen.findByText(/1 Team mit übernommenem Sportangebot/);
  expect(JSON.parse(request.mock.calls[1]![1].body)).toEqual({
    teamIds: teams.map(team => team.id), carrySportOffer: true,
  });
});

it("discards an earlier season response even if the transport ignores cancellation", async () => {
  let resolve!: (r: typeof response) => void;
  const pending = new Promise<typeof response>(done => { resolve = done; });
  const request = vi.fn().mockReturnValueOnce(pending)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ candidates: [teams[0]] }) });
  vi.stubGlobal("fetch", request);
  const ui = render(panel());
  fireEvent.click(button("Teams übernehmen"));
  ui.rerender(panel("later"));
  expect(request.mock.calls[0]![1].signal.aborted).toBe(true);
  fireEvent.click(button("Teams übernehmen"));
  await screen.findByRole("switch", { name: /^(?!Sportangebot).* übernehmen$/ });
  await act(async () => { resolve(response); await pending; });
  expect(screen.getAllByRole("switch", { name: /^(?!Sportangebot).* übernehmen$/ })).toHaveLength(1);
  expect(button("1 Team übernehmen")).toBeEnabled();
});

it("limits mounted team-selection toggles and applies the stated scope across all matching pages", async () => {
  const candidates = Array.from({ length: 1000 }, (_, i) => ({
    id: String(i), name: (i < 28 ? "West " : "Ost ") + i, slug: String(i), hasOrgUnitHistory: true, sourceSeasonName: "Saison 2026/27",
  }));
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ candidates }) });
  vi.stubGlobal("fetch", request);
  render(panel());
  fireEvent.click(button("Teams übernehmen"));
  const search = await screen.findByLabelText("Teams suchen");
  expect(screen.getAllByRole("switch", { name: /^(?!Sportangebot).* übernehmen$/ })).toHaveLength(25);
  fireEvent.click(button("Nächste"));
  expect(screen.getByText("26–50 von 1000")).toBeTruthy();
  fireEvent.change(search, { target: { value: "West" } });
  expect(screen.getByText("1–25 von 28")).toBeTruthy();
  expect(screen.getByRole("group", { name: /auf allen Seiten/ })).toBeTruthy();
  fireEvent.click(button("28 abwählen"));
  fireEvent.click(button("Nächste"));
  expect(screen.getAllByRole("switch", { name: /^(?!Sportangebot).* übernehmen$/, checked: false })).toHaveLength(3);
  expect(screen.getByText(/972 ausserhalb des Filters/)).toBeTruthy();
  fireEvent.click(button("Auswahl prüfen"));
  expect(screen.getByText("1–25 von 972")).toBeTruthy();
  expect(button("972 Teams übernehmen")).toBeEnabled();
  expect(request).toHaveBeenCalledTimes(1);
});

it("shows actual source placements and sends reviewed revisions, including rejection reasons",async()=>{
  const reviewed=teams.map(team=>({...team,sourceRevision:"a".repeat(64),sourceUnits:team.id==="0"?[{name:"Junioren",isPrimary:true}]:[]}));
  const request=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({candidates:reviewed})})
    .mockResolvedValueOnce({ok:true,json:async()=>({createdCount:5,alreadyPresentCount:0,rejectedCount:1,outcomes:[{
      teamId:"0",teamName:"Junioren 0",status:"REJECTED_ERROR",message:"Ausgangsteam geändert. Bitte Auswahl neu laden."
    }]})});
  vi.stubGlobal("fetch",request);
  render(panel());fireEvent.click(button("Teams übernehmen"));
  expect(await screen.findByText("Junioren · Hauptzuordnung")).toBeVisible();
  fireEvent.click(button("6 Teams übernehmen"));
  expect(await screen.findByText("Ausgangsteam geändert. Bitte Auswahl neu laden.")).toBeVisible();
  expect(JSON.parse(request.mock.calls[1]![1].body).sourceRevisions).toEqual(Object.fromEntries(reviewed.map(team=>[team.id,team.sourceRevision])));
});

it("keeps inactive or missing seasonal sources out of default and bulk selection; allows deliberate individual opt-in", async () => {
  const active = { ...teams[0], name: "Aktive Quelle", hasImmediateActiveSource: true, sourceRevision: "a".repeat(64) };
  const inactive = { ...teams[1], name: "Inaktive Saison", sourceSeasonName: "Ältere aktive Saison", hasImmediateActiveSource: false, hasOrgUnitHistory: false, sourceRevision: "b".repeat(64) };
  const unassigned = { ...teams[2], name: "Ohne Saison", sourceSeasonName: null, hasImmediateActiveSource: false, hasOrgUnitHistory: false, sourceRevision: "c".repeat(64) };
  const request = vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({candidates:[active,inactive,unassigned]})})
    .mockResolvedValueOnce({ok:true,json:async()=>({createdCount:2,alreadyPresentCount:0,rejectedCount:0,outcomes:[]})});
  vi.stubGlobal("fetch", request);
  render(panel());
  fireEvent.click(button("Teams übernehmen"));
  const activeBox = await screen.findByRole("switch", {name:/Aktive Quelle/});
  const inactiveBox = screen.getByRole("switch", {name:/Inaktive Saison/});
  const unassignedBox = screen.getByRole("switch", {name:/Ohne Saison/});
  expect(activeBox).toBeChecked();
  expect(inactiveBox).not.toBeChecked();
  expect(unassignedBox).not.toBeChecked();
  fireEvent.click(button("1 abwählen"));
  fireEvent.click(button("1 auswählen"));
  expect(activeBox).toBeChecked();
  expect(inactiveBox).not.toBeChecked();
  expect(unassignedBox).not.toBeChecked();
  fireEvent.click(unassignedBox);
  expect(unassignedBox).toBeChecked();
  fireEvent.click(button("2 Teams übernehmen"));
  await screen.findByText(/2 übernommen/);
  expect(JSON.parse(request.mock.calls[1]![1].body)).toEqual({
    teamIds:[active.id,unassigned.id],sourceRevisions:{[active.id]:active.sourceRevision,[unassigned.id]:unassigned.sourceRevision}
  });
});
