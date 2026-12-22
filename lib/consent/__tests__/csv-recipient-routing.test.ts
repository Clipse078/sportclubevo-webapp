import {describe,it,expect} from "vitest";
import {createHash} from "node:crypto";
import {csvMemberScope,csvRouteMatchesPerson,planCsvRecipient,type CsvProfile,type CsvSource} from "../csv-recipient-routing";
import {normalizeImportContactSnapshot} from "../../people/import-contacts";
const now=new Date("2026-12-22T12:00:00Z");
const profile=(id="child",birth="2014-01-01",email:string|null=null):CsvProfile=>({id,firstName:"Test",lastName:"Family",displayName:null,dateOfBirth:new Date(birth),email,externalIdentities:[{source:"SFV:fixture",externalPersonId:id}]});
function source(p:CsvProfile,guardians:{sourceSlot:number;name:string;email:string;phone:string}[]=[],own="",kind="MEMBER_DIRECTORY"):CsvSource{
 const contactJson=normalizeImportContactSnapshot({version:1,emails:{private:own,business:""},phones:{private:"",mobile:"",mobileOwner:"",businessDirect:"",businessSwitchboard:""},address:{street:"",additional:"",postalCode:"",city:"",region:"",country:""},guardians});
 return {personId:p.id,source:"SFV:fixture",externalPersonId:p.id,sourceRecordKind:kind,contactJson,fingerprint:createHash("sha256").update(JSON.stringify(contactJson)).digest("hex")};
}
const parent={sourceSlot:1,name:"Test Parent",email:"parent@example.invalid",phone:""};
const plan=(p:CsvProfile,rows:CsvSource[])=>planCsvRecipient("fixture",p,rows,now);
describe("accepted SFV CSV campaign scope and routing",()=>{
 it("accepts exact member-directory scope but never player-only or a different subject",()=>{
  const p=profile();expect(csvMemberScope(p,[source(p,[parent])])).toBe(true);
  expect(csvMemberScope(p,[source(p,[parent],"","PLAYER_REGISTER")])).toBe(false);
  expect(csvMemberScope(p,[source(profile("other"),[parent])])).toBe(false);
 });
 it("uses the explicit parent data, not the minor's private mailbox; a sibling is a separate subject",()=>{
  const p=profile(),sibling=profile("sibling");
  const a=plan(p,[source(p,[parent],"child@example.invalid")]),b=plan(sibling,[source(sibling,[parent])]);
  expect(a.routes[0]).toMatchObject({kind:"PARENT",email:parent.email,slot:1,name:parent.name});
  expect(a.routes[0].fingerprint).not.toBe(b.routes[0].fingerprint);
  expect(plan(p,[source(p,[],"child@example.invalid")]).reason).toBe("CONTACT_MISSING");
  expect(csvRouteMatchesPerson(a.routes[0],{email:parent.email,firstName:"Parent",lastName:"Test",displayName:null})).toBe(true);
 });
 it("adults use only an accepted own mailbox and never fall back to parents",()=>{
  const p=profile("adult","1990-01-01","adult@example.invalid");
  expect(plan(p,[source(p,[parent],p.email!)]).routes[0]).toMatchObject({kind:"SELF",email:p.email});
  expect(plan(p,[source(p,[parent])]).reason).toBe("CONTACT_MISSING");
  expect(plan(p,[source(p,[parent],"accepted@example.invalid")]).routes[0]).toMatchObject({kind:"SELF",email:"accepted@example.invalid"});
  expect(p.email).toBe("adult@example.invalid");
 });
 it("accepts incomplete parent names and prioritizes directory contacts",()=>{
  const p=profile();
  expect(plan(p,[source(p,[{...parent,name:""}])]).routes[0]).toMatchObject({kind:"PARENT",email:parent.email,name:""});
  expect(plan(p,[source(p,[{...parent,name:"Parent"}])]).routes[0]).toMatchObject({kind:"PARENT",email:parent.email,name:"Parent"});
  expect(plan(p,[source(p,[parent]),source(p,[{...parent,email:"old@example.invalid"}],"","PLAYER_REGISTER")]).routes[0].email).toBe(parent.email);
 });
 it("holds conflicting, corrupted and mismatched archives",()=>{
  const p=profile(),a=source(p,[parent]),b=source(p,[{...parent,email:"other@example.invalid"}]);
  expect(plan(p,[a,b]).reason).toBe("CONTACT_CONFLICT");
  expect(plan(p,[a,{...a,fingerprint:"bad"}]).reason).toBe("SOURCE_CONFLICT");
  expect(plan(p,[a,{...a,personId:"different"}]).reason).toBe("SOURCE_CONFLICT");
  expect(plan(p,[source(p,[parent,{...parent,sourceSlot:2,name:"Other Parent"}])]).reason).toBe("CONTACT_CONFLICT");
 });
 it("keeps all 746 accepted directory contacts in scope without changing membership",()=>{
  const rows=Array.from({length:746},(_,i)=>{const p=profile("fixture-"+i);return plan(p,[source(p,[parent])])});
  expect(rows.filter(r=>r.scope&&r.routes.length===1)).toHaveLength(746);
 });
});


import {memberCsvArchive} from "../../people/member-csv-archive";
it("uses ordinary tenant CSV imports as exact subject-bound member and parent routing evidence",()=>{
 const minor=profile(),adult=profile("adult-generic","1990-01-01","adult@example.invalid");
 const fields={email:"adult@example.invalid",guardianFirstName:"Test",guardianLastName:"Parent",guardianEmail:"parent@example.invalid"};
 for(const [p,kind,email] of [[minor,"PARENT",fields.guardianEmail],[adult,"SELF",fields.email]] as const){
  const archive=memberCsvArchive("fixture",p.id,fields);
  const csvProfile={...p,externalIdentities:[archive.identity]};
  expect(csvMemberScope(csvProfile,[archive.snapshot])).toBe(true);
  expect(plan(csvProfile,[archive.snapshot]).routes[0]).toMatchObject({kind,email});
  expect(csvMemberScope({...csvProfile,externalIdentities:[{...archive.identity,source:"CSV:UNKNOWN"}]},[{...archive.snapshot,source:"CSV:UNKNOWN"}])).toBe(false);
 }
 const noParent=memberCsvArchive("fixture",minor.id,{...fields,guardianEmail:null});
 expect(plan({...minor,externalIdentities:[noParent.identity]},[noParent.snapshot]).reason).toBe("CONTACT_MISSING");
});
