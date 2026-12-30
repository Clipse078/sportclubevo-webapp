import { expect,it } from "vitest";
import { buildTeamDirectoryAnalytics, type AnalyticsSource } from "../team-directory-analytics";
const unit=(id:string,parentId:string|null=null,status="ACTIVE")=>({id,name:id,parentId,status,archivedAt:null});
const link=(orgUnitId:string,isPrimary=true,tenantId="a",owner=tenantId)=>({orgUnitId,isPrimary,displayOrder:0,tenantId,orgUnit:{tenantId:owner}});
const row=(teamId:string,orgUnits:AnalyticsSource["orgUnits"],patch:Partial<AnalyticsSource>={}):AnalyticsSource=>({teamId,orgUnits,
  websiteVisible:true,infoboardVisible:true,team:{websiteVisible:true,infoboardVisible:false},
  _count:{playerSquadMembers:15,staffAssignments:3,trainerTeamMembers:1},...patch});
it("counts each active team once under its primary unit; channel flags require both levels",()=>{
  const result=buildTeamDirectoryAnalytics("a",[unit("root"),unit("second","root")],[row("t1",[link("root"),link("second",false)]),row("t2",[link("second")],{websiteVisible:false})]);
  expect(result).toMatchObject({ok:true,totals:{teams:2,roster:30,staff:6,trainerAccess:2,website:1,infoboard:0},
    groups:[{id:"root",teams:1,roster:15,staff:3},{id:"second",teams:1,roster:15,staff:3}],unassigned:{teams:0}});
});
it("keeps foreign, ambiguous, missing and inactive ancestry out of organisation groups",()=>{
  const result=buildTeamDirectoryAnalytics("a",[unit("root"),unit("disabled",null,"INACTIVE"),unit("orphan","disabled"),unit("cycle","cycle")],[
    row("a",[link("root"),link("foreign",false,"b")]),row("b",[link("root"),link("orphan")]),row("c",[link("orphan")]),
    row("d",[link("cycle")]),row("e",[]),row("f",[link("root",true,"a","b")])]);
  expect(result).toMatchObject({ok:true,groups:[],unassigned:{teams:6,roster:90,staff:18}});
  expect(JSON.stringify(result)).not.toMatch(/foreign|orphan|cycle/);
});
it("fails closed on duplicate teams, invalid count, and exceeded cardinality",()=>{
  expect(buildTeamDirectoryAnalytics("a",[],[row("x",[]),row("x",[])])).toEqual({ok:false,reason:"integrity"});
  expect(buildTeamDirectoryAnalytics("a",[],[row("x",[],{_count:{playerSquadMembers:-1,staffAssignments:0,trainerTeamMembers:0}})])).toEqual({ok:false,reason:"integrity"});
  expect(buildTeamDirectoryAnalytics("a",Array.from({length:301},(_,i)=>unit(String(i))),[])).toEqual({ok:false,reason:"limit"});
});
