// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SeasonFundingPreview } from "../SeasonFundingPreview";
import type { SeasonFundingPlanningContext } from "@/lib/finance/budget/season-funding-preview";

afterEach(cleanup);
const context: SeasonFundingPlanningContext = { kind:"ready",baselineId:"baseline",financeYearName:"2027",currency:"CHF",lines:[{id:"line",name:"Material",amountMinor:60000}],teams:[
  {id:"old",teamId:"team",name:"Synthetic E1",seasonId:"first",seasonName:"2026/27",from:"2027-01-01",through:"2027-06-30",state:"ELIGIBLE",primaryOrgUnit:{id:"org",name:"Kinderfussball"},annualShareMinor:40000},
  {id:"next",teamId:"team",name:"Synthetic E1",seasonId:"next",seasonName:"2027/28",from:"2027-07-01",through:"2027-12-31",state:"ELIGIBLE",primaryOrgUnit:{id:"org",name:"Kinderfussball"},annualShareMinor:40000},
  {id:"new",teamId:"new",name:"Synthetic F2",seasonId:"next",seasonName:"2027/28",from:"2027-07-01",through:"2027-12-31",state:"ELIGIBLE",primaryOrgUnit:{id:"org",name:"Kinderfussball"},annualShareMinor:null},
  {id:"ended",teamId:"ended",name:"Synthetic ended",seasonId:"first",seasonName:"2026/27",from:"2027-01-01",through:"2027-06-30",state:"SEASON_INACTIVE",primaryOrgUnit:{id:"org",name:"Kinderfussball"},annualShareMinor:20000},
] };
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), {target:{value}});

it("loads only on demand, selects real teams and accounts, validates the annual cap across seasons, and never presents a save or spending approval", async()=>{
  const load = vi.fn(async()=>context);
  render(<SeasonFundingPreview yearId="year" baselineId="baseline" load={load} locale="de-CH" />);
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Vorschau öffnen"}));
  await screen.findByRole("combobox",{name:/^Saison$/});
  for(const label of ["Saison","Team","Aufwandskonto"]) {
    expect(screen.getAllByRole("combobox",{name:new RegExp("^"+label+"$")})).toHaveLength(1);
    expect(screen.getByRole("combobox",{name:new RegExp("^"+label+"$")})).toBe(screen.getByLabelText(label,{exact:true}));
  }
  expect(load).toHaveBeenCalledWith("year","baseline");
  expect((within(screen.getByLabelText("Team")).getByRole("option", {name:/Synthetic ended/}) as HTMLOptionElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", {name:"Teamzuordnungen prüfen · 1"}));
  expect(screen.getByText("Saisonzuordnung inaktiv",{exact:true})).toBeTruthy();
  change("Team","old"); change("Aufwandskonto","line"); change("Betrag (CHF)","250");
  expect((screen.getByLabelText("Finanzierung ab") as HTMLInputElement).value).toBe("2027-01-01");
  expect((screen.getByLabelText("Finanzierung bis") as HTMLInputElement).value).toBe("2027-06-30");
  fireEvent.click(screen.getByRole("button",{name:"In Vorschau aufnehmen"}));
  expect(screen.getByText(/250.*CHF vorgeschlagen/)).toBeTruthy();
  change("Saison","next"); change("Team","next"); change("Betrag (CHF)","200");
  expect(screen.getByText(/übersteigen den gespeicherten Jahresanteil/)).toBeTruthy();
  expect((screen.getByRole("button",{name:"In Vorschau aufnehmen"}) as HTMLButtonElement).disabled).toBe(true);
  change("Team","new");
  fireEvent.click(screen.getByRole("button",{name:"In Vorschau aufnehmen"}));
  expect(screen.getByText(/Fehlende Jahresanteile müssen geprüft/)).toBeTruthy();
  expect(screen.getByText(/Nicht gespeichert, nicht reserviert/)).toBeTruthy();
  expect(screen.queryByRole("button",{name:/speichern|freigeben|bestellen/i})).toBeNull();
  expect(load).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", {name:"Vorschau leeren"}));
  expect(screen.queryByText(/proposed|vorgeschlagen/)).toBeNull();
  expect((screen.getByRole("button",{name:"Neu laden"}) as HTMLButtonElement).disabled).toBe(false);
});

it("withholds all previous context after a failed refresh and never loads without an approved baseline", async()=>{
  const load = vi.fn<() => Promise<SeasonFundingPlanningContext>>().mockResolvedValueOnce(context).mockRejectedValueOnce(new Error("denied"));
  const { unmount } = render(<SeasonFundingPreview yearId="year" baselineId="baseline" load={load} locale="de-CH" />);
  fireEvent.click(screen.getByRole("button",{name:"Vorschau öffnen"}));
  await screen.findByLabelText("Saison");
  fireEvent.click(screen.getByRole("button",{name:"Neu laden"}));
  await screen.findByRole("alert");
  expect(screen.queryByLabelText("Saison")).toBeNull();
  unmount();
  render(<SeasonFundingPreview yearId="year" baselineId={null} load={load} locale="de-CH" />);
  expect(screen.getByText(/freigegebenes Jahresbudget ist erforderlich/)).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Vorschau öffnen"})).toBeNull();
  expect(load).toHaveBeenCalledTimes(2);
});
