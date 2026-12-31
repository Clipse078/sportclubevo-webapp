import {expect,it} from "vitest";
import {resolveTeamProgrammeWorkspace} from "../team-programme-workspace";
const now=new Date("2026-12-31T08:00:00Z");
const zone="Europe/Zurich";
it("queries the selected calendar month with exact tenant-zone bounds even outside the default 90-day horizon",()=>{
  const view=resolveTeamProgrammeWorkspace({ansicht:"kalender",monat:"2026-03"},now,zone,true);
  expect(view.range).toEqual({temporal:"range",from:new Date("2026-02-28T23:00:00Z"),to:new Date("2026-03-31T21:59:59.999Z")});
  expect(view.month.nextParam).toBe("2026-04");
  expect(view.currentMonth).toBe("2026-12");
});
it("keeps normal upcoming and past lists unbounded by month unless explicitly selected",()=>{
  expect(resolveTeamProgrammeWorkspace({},now,zone,true).range).toEqual({temporal:"upcoming"});
  expect(resolveTeamProgrammeWorkspace({zeitraum:"vergangen"},now,zone,true).range).toEqual({temporal:"past"});
  expect(resolveTeamProgrammeWorkspace({monat:"2027-02"},now,zone,true).range).toMatchObject({temporal:"range",from:new Date("2027-01-31T23:00:00Z")});
});
it("preserves allowed filters but never enables matches for a tournament-only team",()=>{
  const one=resolveTeamProgrammeWorkspace({typ:"MATCH"},now,zone,false);
  expect(one.unavailableFilter).toBe(true);
  expect(one.allowedKinds).not.toContain("MATCH");
  expect(one.state.activityKinds).toEqual([]);
  const mixed=resolveTeamProgrammeWorkspace({typ:"MATCH,TOURNAMENT"},now,zone,false);
  expect(mixed.state.activityKinds).toEqual(["TOURNAMENT"]);
  expect(mixed.unavailableFilter).toBe(false);
});
