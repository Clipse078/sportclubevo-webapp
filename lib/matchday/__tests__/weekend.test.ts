import { expect, it } from "vitest";
import { homeWeekend } from "../weekend";

it("uses the club calendar through Sunday, switching on local Monday", () => {
  const range = (instant: string) => homeWeekend(new Date(instant), "Europe/Zurich");
  const current = range("2027-01-07T12:00Z");
  expect(current).toEqual({from:new Date("2027-01-07T23:00Z"),until:new Date("2027-01-10T23:00Z")});
  expect(range("2027-01-10T22:59Z")).toEqual(current);
  expect(range("2027-01-10T23:00Z").from).toEqual(new Date("2027-01-14T23:00Z"));
});

it("resolves both boundaries independently through short and long weekends", () => {
  for (const [instant, hours] of [["2027-03-28",71],["2027-10-31",73]] as const) {
    const { from, until } = homeWeekend(new Date(instant), "Europe/Zurich");
    expect((+until - +from)/3_600_000).toBe(hours);
  }
});
