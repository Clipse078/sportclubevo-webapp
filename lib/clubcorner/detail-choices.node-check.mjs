import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&(s.startsWith("./")||s.startsWith("../"))&&!/\.(mjs|js|ts)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {validateClubcornerDetailChoices:validate,membershipSources,emptyDetailChoices}=await import("./review-detail-choices.ts");
import {planClubcornerMemberDetails as plan} from "./plan-member-details.ts";
const member=(patch={})=>({personId:"001",membership:{active:true,type:"Supporter",since:""},guardians:[{sourceSlot:2,name:"Private Parent",email:"private@example.invalid"}],...patch});
const empty=emptyDetailChoices,today="2026-12-14",people=["parent","child"];
test("empty choices remain explicit and normalized membership categories are counted",()=>{
 assert.deepEqual(validate([member()],undefined,people,today),empty());
 assert.deepEqual(membershipSources([member(),member({personId:"002",membership:{active:true,type:" supporter ",since:""}})]),[{source:"Supporter",affectedPeople:2}]);
});
test("explicit category date and original guardian slot validate against upload and tenant",()=>{
 const chosen={membershipTypes:[{source:"Supporter",target:"PASSIVE_MEMBER"}],membershipStarts:[{personId:"001",startsAt:"2020-08-01"}],guardians:[{personId:"001",slot:2,guardianPersonId:"parent"}]};
 assert.deepEqual(validate([member()],chosen,people,today),chosen);
});
test("unknown fields malformed collections and excessive choice counts are rejected",()=>{
 for(const value of [null,[],{}, {...empty(),other:true},{...empty(),membershipTypes:{}},{...empty(),guardians:Array(4001).fill({})}]){
  assert.throws(()=>validate([member()],value,people,today),/Invalid/);
 }
});
test("foreign stale and duplicate membership choices cannot be replayed",()=>{
 for(const membershipTypes of [[{source:"Other",target:"PASSIVE_MEMBER"}],[{source:"Supporter",target:"ADMIN"}],[{source:"Supporter",target:"ACTIVE_MEMBER"},{source:" supporter ",target:"PASSIVE_MEMBER"}]]){
  assert.throws(()=>validate([member()],{...empty(),membershipTypes},people,today),/Invalid/);
 }
});
test("entry date decisions must name a current membership and use a real past date",()=>{
 for(const patch of [{personId:"stale",startsAt:"2020-01-01"},{personId:"001",startsAt:"2026-02-30"},{personId:"001",startsAt:"2027-01-01"},{personId:"001",startsAt:"1799-01-01"},{personId:"001",startsAt:"01.01.2020"}]){
  assert.throws(()=>validate([member()],{...empty(),membershipStarts:[patch]},people,today),/Invalid/);
 }
 const noMembership=member({membership:{active:false,type:"",since:""}});
 assert.throws(()=>validate([noMembership],{...empty(),membershipStarts:[{personId:"001",startsAt:"2020-01-01"}]},people,today));
});
test("guardian choices reject foreign people missing source slots duplicates and stale children",()=>{
 for(const guardians of [[{personId:"001",slot:2,guardianPersonId:"foreign"}],[{personId:"001",slot:1,guardianPersonId:"parent"}],[{personId:"stale",slot:2,guardianPersonId:"parent"}],[{personId:"001",slot:2,guardianPersonId:"parent"},{personId:"001",slot:2,guardianPersonId:"child"}]]){
  assert.throws(()=>validate([member()],{...empty(),guardians},people,today),/Invalid/);
 }
});
test("a blank membership category can only resolve through an explicit blank-source choice",()=>{
 const m=member({membership:{active:true,type:"",since:"2020-08-01"},guardians:[]});
 const options={today,subjectPersonId:null,membershipTypes:[],existingMemberships:[],guardianResolutions:[],tenantGuardianPersonIds:[],existingGuardianLinks:[]};
 assert.equal(plan(m,options).requiresReview,true);
 const choices=validate([m],{...empty(),membershipTypes:[{source:"",target:"OTHER"}]},people,today);
 assert.equal(plan(m,{...options,membershipTypes:choices.membershipTypes}).memberships[0].membershipType,"OTHER");
});
