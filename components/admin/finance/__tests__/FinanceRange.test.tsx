// @vitest-environment jsdom
import {financeSeason,localDay,seasonSlice} from "@/lib/finance/finance-season";
import { SeasonProvider } from "../SeasonProvider";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, fireEvent, within, cleanup } from "@testing-library/react";
import { monthKeys, useFinanceRange } from "../useFinanceRange";
import { FinanceMonthPeriodSlicer } from "../FinanceMeasurementPeriodSlicer";

const dates = ["2026-11-10", "2027-02-01", "2027-01-10"];
function TestPeriod(){
  const period=useFinanceRange(dates,"de-CH","Rechnungsdatum");
  return <>{period.control}<output>{dates.filter(d=>period.contains(d)).length}</output></>;
}

describe("Finance reporting periods",()=>{
  it("fills gaps and respects boundaries across years",()=>{
    expect(monthKeys([null,"","bad","2026-13",...dates,...dates])).toEqual(["2026-11","2026-12","2027-01","2027-02"]);
    expect(monthKeys([])).toEqual([]);
  });
  it("limits rows to the applied range, preserves empty months and resets",()=>{
    const view=render(<TestPeriod/>);
    try {
      const ui=within(view.container);
      fireEvent.click(ui.getByText("Februar"));
      expect(ui.getByRole("status").textContent).toBe("1");
      fireEvent.click(ui.getByLabelText("Vorheriger Zeitraum"));
      fireEvent.click(ui.getByLabelText("Vorheriger Zeitraum"));
      expect(ui.getByRole("status").textContent).toBe("0");
      fireEvent.click(ui.getByText("Alle 4 Monate"));
      expect(ui.getByRole("status").textContent).toBe("3");
    } finally { cleanup() }
  });
  it("passes fiscal month indexes to the actuals URL handler",()=>{
    const change=vi.fn();
    const options=monthKeys(dates).map((key,index)=>({index,label:key,startDateIso:key+"-01"}));
    const view=render(<FinanceMonthPeriodSlicer options={options} startIndex={0} endIndex={3}
      onRangeChange={change} ariaLabel="Ist" selectedRangeAriaLabel="Alle"/>);
    try{
      fireEvent.click(within(view.container).getByText("3 Monate"));
      expect(change).toHaveBeenCalledWith(1,3);
    }finally{ cleanup() }
  });
});

describe("Club finance season",()=>{
  it("switches at club-local midnight in July and never pins the year",()=>{
    const seasonAt=(iso:string)=>financeSeason(localDay(new Date(iso),"Europe/Zurich"));
    expect(seasonAt("2031-06-30T21:59:59Z").name).toBe("2030/31");
    expect(seasonAt("2031-06-30T22:00:00Z")).toEqual({start:"2031-07",end:"2032-06",name:"2031/32"});
    expect(seasonAt("2032-02-29T10:00:00Z").name).toBe("2031/32");
  });
  it("honours a club-specific transition and a linked season before defaults",()=>{
    const config={seasonTransitionMonth:8,seasonTransitionDay:1};
    expect(financeSeason("2031-07-15",config).name).toBe("2030/31");
    expect(financeSeason("2031-07-15",config,{startDate:new Date("2031-01-01"),endDate:new Date("2031-12-31")}).name).toBe("2031");
  });
  it("clips to the available reporting year while preserving historical selections",()=>{
    const season=financeSeason("2031-10-01");
    expect(seasonSlice(monthKeys(["2031-01","2031-12"]),season)).toEqual({...season,end:"2031-12"});
    expect(seasonSlice(["2025-07","2025-08"],season)).toBeNull();
  });
});

vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));

function Invoices({dates}:{dates:string[]}) {
 const p=useFinanceRange(dates,"de-CH","Invoices",undefined,true);
 return <>{p.control}<output>{dates.filter(p.contains).join(",")}</output></>;
}
function invoicesAt(day:string,dates:string[]) {
 return <SeasonProvider day={day} zone="Europe/Zurich" season={financeSeason(day,{seasonTransitionMonth:8})}>
  <Invoices dates={dates}/>
 </SeasonProvider>;
}
describe("Invoice registers follow the club day",()=>{
 it("anchors presets to today across month changes and keeps future invoices reachable",()=>{
  const dates=["2031-07-11","2031-08-03","2031-12-16","2031-12-17","2032-02-05"];
  const v=render(invoicesAt("2031-12-16",dates));
  try{
   const ui=within(v.container);
   const shown=()=>ui.getByRole("status").textContent;
   expect(shown()).toBe("2031-08-03,2031-12-16");
   expect(ui.getByText(/16\. Dez\. 2031/)).toBeTruthy();
   fireEvent.click(ui.getByText("Dezember"));
   expect(shown()).toBe("2031-12-16");
   v.rerender(invoicesAt("2031-12-17",dates));
   expect(shown()).toBe("2031-12-16,2031-12-17");
   v.rerender(invoicesAt("2032-01-01",dates));
   expect(shown()).toBe("");
   fireEvent.click(ui.getByText("Alle 8 Monate"));
   expect(shown()).toBe(dates.join(","));
   fireEvent.click(ui.getByText("Saison 2031/32"));
   expect(shown()).toBe("2031-08-03,2031-12-16,2031-12-17");
   v.rerender(invoicesAt("2032-08-01",dates));
   expect(shown()).toBe("");
  }finally{cleanup()}
 });
 it("keeps same-month future rows available even on the first day of a new season",()=>{
  const dates=["2031-08-01","2031-08-31"];
  const v=render(invoicesAt("2031-08-01",dates));
  try{
   const ui=within(v.container);
   expect(ui.getByRole("status").textContent).toBe("2031-08-01");
   fireEvent.click(ui.getByText("Ganzer Monat"));
   expect(ui.getByRole("status").textContent).toBe(dates.join(","));
   expect(ui.getByText(/^Saison/).getAttribute("aria-pressed")).toBe("false");
  }finally{cleanup()}
 });
});
