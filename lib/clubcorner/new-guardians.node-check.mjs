import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&(s.startsWith("./")||s.startsWith("../"))&&!/\.(mjs|js|ts)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {validateNewGuardianChoices:validate,planNewClubcornerGuardians:plan,guardianDraftId:id}=await import("./plan-new-guardians.ts");
const {validateClubcornerDetailChoices:details}=await import("./review-detail-choices.ts");
const member=(personId="001")=>({personId,firstName:"Synthetic",lastName:"Child"+personId,membership:{active:false,type:"",since:""},guardians:[{sourceSlot:2}]});
const draft={personId:"001",slot:2,firstName:"Explicit",lastName:"Guardian",email:"explicit@example.invalid"};
test("new guardian needs explicit separated names and a current original source slot",()=>{
 assert.deepEqual(validate([member()],[draft]),[draft]);
 for(const patch of [{firstName:""},{lastName:""},{email:"invalid"},{slot:1},{personId:"stale"},{extra:"not allowed"}])assert.throws(()=>validate([member()],[{...draft,...patch}]),/Invalid/);
});
test("guardian drafts do not parse or infer source names mailboxes or permissions",()=>{
 const result=plan([member()],[draft],[]);
 assert.equal(result.creations[0].firstName,"Explicit");assert.equal(result.creations[0].draftId,id(draft));
 assert.deepEqual(Object.keys(result.creations[0]).sort(),["draftId","email","firstName","lastName","personId","slot"]);
});
test("same names in existing people imported people or two drafts require review",()=>{
 for(const existing of [[{firstName:" explicit ",lastName:"GUARDIAN"}],[{firstName:"Other",lastName:"Person"},{firstName:"Explicit",lastName:"Guardian"}]])assert.equal(plan([member()],[draft],existing).creations.length,0);
 assert.equal(plan([{...member(),firstName:"Explicit",lastName:"Guardian"}],[draft],[]).issues[0].reason,"new-guardian-name-needs-review");
 assert.equal(plan([member(),member("002")],[draft,{...draft,personId:"002"}],[]).creations.length,0);
});
test("one explicit draft can be reused for another child's guardian slot",()=>{
 const target=id(draft),choices={membershipTypes:[],membershipStarts:[],newGuardians:[draft],guardians:[{personId:"001",slot:2,guardianPersonId:target},{personId:"002",slot:2,guardianPersonId:target}]};
 const result=details([member(),member("002")],choices,[],"2026-12-14");assert.equal(result.newGuardians.length,1);assert.equal(result.guardians.length,2);
 assert.equal(plan([member(),member("002")],result.newGuardians,[]).creations.length,1);
});
test("unreferenced duplicate and unknown guardian drafts are rejected",()=>{
 const choices={membershipTypes:[],membershipStarts:[],newGuardians:[draft],guardians:[]};
 assert.throws(()=>details([member()],choices,[],"2026-12-14"),/Invalid/);
 assert.throws(()=>validate([member()],[draft,draft]),/Invalid/);
 assert.throws(()=>details([member()],{...choices,newGuardians:[],guardians:[{personId:"001",slot:2,guardianPersonId:id(draft)}]},[],"2026-12-14"),/Invalid/);
});
