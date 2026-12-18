import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&(s.startsWith("./")||s.startsWith("../"))&&!/\.(mjs|js|ts)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {clubcornerRoleSources:sources,validateClubcornerRoleChoices:validate,resolvedMemberRoles:resolve}=await import("./review-role-choices.ts");
const member=(patch={})=>({trainer:{active:true},staff:{active:true,function:"Medic"},functionary:{active:true,function:"Committee"},referee:{active:true,qualification:"Ref"},miniReferee:{active:false},...patch});
test("active sport staff and organisational capacities stay independent",()=>{
 assert.deepEqual(sources([member()]).map(s=>s.kind),["trainer","staff","functionary","referee"]);
 assert.equal(resolve(member(),[]).unresolved.length,4);
});
test("reviewed staff and canonical function choices resolve only their source kind",()=>{
 const choices=[{kind:"trainer",source:"",role:"ASSISTANT"},{kind:"staff",source:"Medic",role:"PHYSIO"},{kind:"functionary",source:"Committee",orgUnitId:"unit",functionKey:"VORSTANDSMITGLIED"},{kind:"referee",source:"Ref",orgUnitId:"unit",functionKey:"SCHIEDSRICHTER"}];
 const valid=validate([member()],choices,["unit"]);assert.equal(resolve(member(),valid).unresolved.length,0);
 assert.equal("permission" in valid[0],false);
});
test("foreign inactive unknown duplicate and privilege-like role choices are rejected",()=>{
 for(const choice of [{kind:"trainer",source:"",role:"ADMIN"},{kind:"functionary",source:"Committee",orgUnitId:"foreign",functionKey:"VORSTANDSMITGLIED"},{kind:"functionary",source:"Committee",orgUnitId:"unit",functionKey:"ADMIN"},{kind:"staff",source:"Stale",role:"CARE"},{kind:"trainer",source:"",role:"TRAINER",permissions:["ALL"]}])assert.throws(()=>validate([member()],[choice],["unit"]),/Invalid/);
 const selected={kind:"staff",source:"Medic",role:"PHYSIO"};assert.throws(()=>validate([member()],[selected,{...selected,source:" medic "}],["unit"]),/Invalid/);
});
test("same source label in different capacities never collapses independent choices",()=>{
 const m=member({staff:{active:true,function:"Same"},functionary:{active:true,function:"Same"}});
 const chosen=validate([m],[{kind:"staff",source:"Same",role:"CARE"},{kind:"functionary",source:"Same",orgUnitId:"unit",functionKey:"FREIWILLIGER"}],["unit"]);
 assert.equal(chosen.length,2);assert.equal(resolve(m,chosen).unresolved.length,2);
});
test("source catalogue counts are normalized and inactive capacities are absent",()=>{
 const a=member({staff:{active:true,function:" medic "}});assert.equal(sources([member(),a]).find(s=>s.kind==="staff").affectedPeople,2);
 assert.equal(sources([member({trainer:{active:false},staff:{active:false},functionary:{active:false},referee:{active:false}})]).length,0);
 assert.throws(()=>validate([member()],Array(501).fill({}),["unit"]),/Invalid/);
});
