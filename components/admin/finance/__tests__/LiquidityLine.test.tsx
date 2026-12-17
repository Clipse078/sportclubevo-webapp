// @vitest-environment jsdom
import React from "react";
import {it,expect} from "vitest";
import {render,fireEvent,within} from "@testing-library/react";
import {LiquidityLine,liquiditySeries} from "../LiquidityLine";
import type {FinanceForecastTimingVisualModel as Model} from "@/lib/finance/forecast/finance-forecast-timing-visual-types";
const entry=(day:string,n:number,end=day)=>({interval:{startDateIso:day,endDateIso:end},accountType:n<0?"EXPENSE":"INCOME",expectedAmountMinor:Math.abs(n)*100,temporalPositionAtCutoff:"FUTURE_TIMED"});
const visual={window:{actualsThroughDateIso:"2026-10-24"},markers:[entry("2026-11-15",60000),entry("2026-12-31",-3000),entry("2027-01-01",30000),entry("2027-03-01",15000,"2027-03-31"),entry("2027-03-01",999,"2027-04-01")]} as unknown as Model;
it("carries gaps, excludes ambiguous timing and suppresses overallocations",()=>{
 expect(liquiditySeries(visual).map(p=>p.net/100)).toEqual([0,60000,57000,87000,87000,102000]);
 expect(liquiditySeries({...visual,isOverallocated:true})).toEqual([]);
});
it("updates projected balances and exposes signed amounts on focus",()=>{
 const v=render(<LiquidityLine visual={visual} locale="en" currency="CHF"/>);
 const ui=within(v.container);
 fireEvent.change(ui.getByRole("textbox"),{target:{value:"-58000"}});
 expect(v.container.textContent).toContain("44,000 CHF");
 const dec=ui.getAllByRole("button")[2];
 fireEvent.focus(dec);
 expect(dec.getAttribute("aria-pressed")).toBe("true");
 expect(v.container.querySelector('[aria-live] [data-sign="-1"]')?.textContent).toBe("-3,000 CHF");
 v.unmount();
});
it("refreshes labels, fractional values and forecast data when props change",()=>{
 const v=render(<LiquidityLine visual={visual} locale="en" currency="CHF"/>);
 const ui=within(v.container);
 fireEvent.change(ui.getByRole("textbox"),{target:{value:"-0,25"}});
 expect(v.container.textContent).toContain("101,999.75 CHF");
 v.rerender(<LiquidityLine visual={{...visual,markers:[visual.markers[0]]}} locale="de-DE" currency="EUR"/>);
 expect(v.container.textContent).toContain("59.999,75 EUR");
 expect(ui.getAllByRole("button")).toHaveLength(2);
 v.rerender(<LiquidityLine visual={{...visual,isOverallocated:true}} locale="de-DE" currency="EUR"/>);
 expect(ui.queryByRole("textbox")).toBeNull();
 v.unmount();
});
