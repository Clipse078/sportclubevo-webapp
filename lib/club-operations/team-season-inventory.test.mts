import { expect,it } from "vitest";
import { selectTeamInventorySeason, exportTeamSeasonCsv, teamInventorySeasons } from "./team-season-inventory";
import type { TeamInventoryGroup } from "./team-inventory";
const group:TeamInventoryGroup={id:"team",name:"=Synthetic",isActive:true,quantity:9,late:4,soon:2,undated:3,items:[{id:"ball",title:"Ball",category:"Sport",location:"Lager",sample:false,quantity:9,late:4,soon:2,undated:3,dates:[["2026-12-27",4],["2026-12-31",2],["",3]],custody:[{id:"private-one",teamSeasonId:"s1",season:"2026/27",custodian:"PRIVATE",quantity:2,due:"2026-12-27"},{id:"private-two",teamSeasonId:"s2",season:"2027/28",custodian:"PRIVATE",quantity:2,due:"2026-12-31"},{id:"invalid",season:"Saison nicht verfügbar",custodian:"PRIVATE",quantity:1,due:"2026-12-27"}],legacyQuantity:2}]};
const day="2026-12-30";
it("separates verified seasons, invalid and legacy allocations without inventing history",()=>{
  expect(teamInventorySeasons(group).map(([id])=>id)).toEqual(["s2","s1"]);
  expect(selectTeamInventorySeason(group,"s1",day)).toMatchObject({quantity:2,late:2,soon:0});
  expect(selectTeamInventorySeason(group,"s2",day)).toMatchObject({quantity:2,late:0,soon:2});
  expect(selectTeamInventorySeason(group,"unassigned",day)).toMatchObject({quantity:5,late:2,undated:3});
  expect(selectTeamInventorySeason(group,"foreign",day)).toBeNull();
  expect(selectTeamInventorySeason(group,"new-but-verified",day,"new-but-verified")).toMatchObject({quantity:0,items:[],late:0,soon:0,undated:0});
  expect(selectTeamInventorySeason(group,"foreign",day,"different")).toBeNull();
});
it("exports only selected units, escapes formulas, excludes people and allocation IDs",()=>{
  const csv=exportTeamSeasonCsv(group,"s1",day);
  expect(csv).toContain("'=Synthetic");expect(csv).toContain("2026/27");expect(csv).not.toMatch(/PRIVATE|private-one|2027\/28/);
  expect(exportTeamSeasonCsv(group,"foreign",day)).toBeNull();
});
