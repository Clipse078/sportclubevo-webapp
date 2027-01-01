// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SeasonFundingPreview } from "../SeasonFundingPreview";
import { CrossYearSeasonFundingPreview, type YearOptions } from "../CrossYearSeasonFundingPreview";
import { previewCrossYearSeasonFunding, type CrossYearFundingContext, type CrossYearFundingSelection, type CrossYearFundingDraft, type CrossYearFundingLoad } from "@/lib/finance/budget/cross-year-season-funding-preview";

const { primaryModule, crossModule } = vi.hoisted(() => ({ primaryModule: vi.fn(), crossModule: vi.fn() }));
vi.mock("../SeasonFundingFields", async (importOriginal) => {
  primaryModule();
  return await importOriginal<typeof import("../SeasonFundingFields")>();
});
vi.mock("../CrossYearSeasonFundingFields", async (importOriginal) => {
  crossModule();
  return await importOriginal<typeof import("../CrossYearSeasonFundingFields")>();
});

afterEach(cleanup);
const first={year:{yearId:"y26",baselineId:"b26",name:"2026",currency:"CHF",from:"2026-01-01",through:"2026-12-31"},context:{kind:"ready",baselineId:"b26",financeYearName:"2026",currency:"CHF",teams:[{id:"team-season",name:"Team",teamId:"team",seasonId:"season",seasonName:"2026/27",from:"2026-08-01",through:"2026-12-31",primaryOrgUnit:{id:"org",name:"Dept"},state:"ELIGIBLE",annualShareMinor:10000}],lines:[{id:"line26",name:"Material",amountMinor:20000}]}} satisfies CrossYearFundingContext;
const second={year:{yearId:"y27",baselineId:"b27",name:"2027",currency:"CHF",from:"2027-01-01",through:"2027-12-31"},context:{kind:"ready",baselineId:"b27",financeYearName:"2027",currency:"CHF",teams:[{...first.context.teams[0],from:"2027-01-01",through:"2027-06-30",annualShareMinor:12000}],lines:[{id:"line27",name:"Material",amountMinor:20000}]}} satisfies CrossYearFundingContext;
const years:[CrossYearFundingContext,CrossYearFundingContext]=[first,second];

it("does not initialize closed forms, warms code without data on keyboard and pointer intent, and keeps reviewed planning anchored", async()=>{
  const load=vi.fn(async()=>first.context);
  const loadOptions=vi.fn<() => Promise<YearOptions>>().mockResolvedValueOnce({kind:"ready",years:years.map(x=>x.year)}).mockRejectedValueOnce(new Error("denied"));
  const loadContexts=vi.fn<(selection:CrossYearFundingSelection[]) => Promise<CrossYearFundingLoad>>().mockResolvedValue({kind:"ready",years});
  const evaluate=vi.fn(async (selection:CrossYearFundingSelection[],teamSeasonId:string,drafts:CrossYearFundingDraft[])=>{
    expect(selection).toEqual([{yearId:"y26",baselineId:"b26"},{yearId:"y27",baselineId:"b27"}]);
    return {kind:"checked" as const,preview:previewCrossYearSeasonFunding(years,teamSeasonId,drafts)};
  });
  render(<>
    <SeasonFundingPreview yearId="y26" baselineId="b26" locale="de-CH" load={load}/>
    <CrossYearSeasonFundingPreview locale="de-CH" loadOptions={loadOptions} loadContexts={loadContexts} evaluate={evaluate}/>
  </>);
  const primary=screen.getByRole("button",{name:"Vorschau öffnen"});
  const cross=screen.getByRole("button",{name:"Finanzjahre laden"});
  expect(primaryModule).not.toHaveBeenCalled();
  expect(crossModule).not.toHaveBeenCalled();
  expect(load).not.toHaveBeenCalled();
  expect(loadOptions).not.toHaveBeenCalled();
  expect(screen.queryByRole("combobox")).toBeNull();
  fireEvent.focus(primary);
  await waitFor(()=>expect(primaryModule).toHaveBeenCalledTimes(1));
  expect(load).not.toHaveBeenCalled();
  expect(crossModule).not.toHaveBeenCalled();
  fireEvent.click(primary);
  await screen.findByLabelText("Saison");
  expect(load).toHaveBeenCalledWith("y26","b26");
  expect(screen.getByRole("button",{name:"Neu laden"})).toBe(primary);
  expect(document.getElementById("finance-season-funding")?.contains(primary)).toBe(true);

  fireEvent.pointerEnter(cross);
  await waitFor(()=>expect(crossModule).toHaveBeenCalledTimes(1));
  expect(loadOptions).not.toHaveBeenCalled();
  fireEvent.click(cross);
  await screen.findByLabelText("Erstes Finanzjahr");
  expect(screen.getByRole("button",{name:"Finanzjahre neu laden"})).toBe(cross);
  expect(document.getElementById("finance-cross-year-funding")?.contains(cross)).toBe(true);
  fireEvent.click(screen.getByRole("button",{name:"Jahresbudgets vergleichen"}));
  await screen.findByLabelText("Gemeinsame Team-Saison");
  expect(loadContexts).toHaveBeenCalledWith([{yearId:"y26",baselineId:"b26"},{yearId:"y27",baselineId:"b27"}]);
  const change=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label,{exact:true}),{target:{value}});
  change("Gemeinsame Team-Saison","team-season");
  change("Aufwandskonto 2026","line26"); change("Planungsbetrag 2026","90");
  change("Aufwandskonto 2027","line27"); change("Planungsbetrag 2027","110");
  expect(screen.getByText(/Ungeprüfte Vorschau: 200/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Planungsabgleich prüfen"}));
  await screen.findByText(/Geprüfte unverbindliche Planungssumme: 200/);
  expect(evaluate).toHaveBeenCalledTimes(1);
  fireEvent.click(cross);
  await screen.findByText("Freigegebene Finanzjahre konnten nicht geladen werden.");
  expect(screen.queryByLabelText("Gemeinsame Team-Saison")).toBeNull();
  expect(screen.queryByText(/Geprüfte unverbindliche Planungssumme/)).toBeNull();
  expect(screen.getByRole("button",{name:"Finanzjahre laden"})).toBe(cross);
});
