// @vitest-environment jsdom
import {financeSeason,localDay,seasonSlice} from "@/lib/finance/finance-season";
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
