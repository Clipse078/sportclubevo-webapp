import { it, expect } from "vitest";
import {
  buildTrends, trendWindow,
  comparableYear,
  priorDate,
} from "../reporting/overview-trends";
const date = (s: string) => new Date(s + "T00:00:00Z");
const year = {
  id: "y",
  startDate: date("2025-07-01"),
  endDate: date("2026-06-30"),
};
const entry = (s: string, amountMinor: number, financialAccountId = "a") => ({
  financialAccountId,
  effectiveDate: date(s),
  amountMinor,
});
const input = {
  year,
  cutoff: date("2025-09-15"),
  accounts: [
    {
      id: "a",
      reportingGroupId: "g",
      name: "Fees",
      canonicalSemantic: "INCOME",
    },
    {
      id: "b",
      reportingGroupId: "g",
      name: "Rent",
      canonicalSemantic: "EXPENSE",
    },
  ],
  groups: [{ id: "g", name: "Club" }],
  entries: [
    entry("2025-07-12", 400),
    entry("2025-09-15", 200, "b"),
    entry("2025-09-16", 500),
  ],
  previous: [entry("2024-07-12", 300), entry("2024-09-16", 200)],
  budget: null,
};
it("matches the same fiscal window, excludes later entries and preserves missing months", () => {
  const { series, rows } = buildTrends(input);
  expect(
    series.map((x) => [x.key, x.current?.resultMinor, x.previous?.resultMinor]),
  ).toEqual([
    ["2025-07", 400, 300],
    ["2025-08", undefined, undefined],
    ["2025-09", -200, undefined],
  ]);
  expect(rows.map((x) => x.budget)).toEqual([null, null]);
});
it("uses approved amounts and preserves credits", () => {
  const result = buildTrends({
    ...input,
    budget: new Map([["b", 1200]]),
    entries: [...input.entries, entry("2025-07-14", -75)],
  });
  expect(result.rows.map((x) => [x.actual, x.budget])).toEqual([
    [325, 0],
    [200, 1200],
  ]);
});
it("only accepts one aligned prior fiscal year", () => {
  const prev = {
    id: "prev",
    startDate: date("2024-07-01"),
    endDate: date("2025-06-30"),
  };
  expect(comparableYear(year, [year, prev])).toEqual(prev);
  expect(comparableYear(year, [prev, prev])).toBeNull();
  expect(priorDate(date("2024-02-29"))).toEqual(date("2023-02-28"));
});

it("filters account balances with the chart, preserves credits and omits unallocated annual plans",()=>{
  const data=buildTrends({...input,budget:new Map([["b",1200]]),entries:[...input.entries,entry("2025-09-04",-75)]});
  expect(trendWindow(data,"2025-08","2025-08").rows).toEqual([]);
  const sept=trendWindow(data,"2025-09","2025-09");
  expect(sept.rows.map(r=>[r.actual,r.budget])).toEqual([[-75,null],[200,null]]);
  expect(sept.series[0].current?.resultMinor).toBe(-275);
  expect(trendWindow(data,"2025-07","2025-09")).toBe(data);
});

it("keeps unbooked months empty through the rolling club day and omits tomorrow",()=>{
 const data=buildTrends({...input,cutoff:date("2025-12-13"),entries:[entry("2025-10-24",500),entry("2025-12-14",200)]});
 expect(data.series.at(-1)).toMatchObject({key:"2025-12",current:null});
 expect(data.rows[0].actual).toBe(500);
});

it("distinguishes a zero booking, offsetting amounts and an unbooked account", () => {
  const data = buildTrends({
    ...input,
    entries: [entry("2025-07-01", 0), entry("2025-07-02", 50, "b"), entry("2025-08-01", -50, "b")],
  });
  expect(trendWindow(data, "2025-07", "2025-08").rows.map(row => row.actual)).toEqual([0, 0]);
  expect(trendWindow(data, "2025-08", "2025-08").rows.map(row => row.id)).toEqual(["b"]);
  expect(trendWindow(data, "2025-09", "2025-09").rows).toEqual([]);
});
