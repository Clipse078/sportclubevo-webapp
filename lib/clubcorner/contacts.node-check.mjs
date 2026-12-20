import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&(s.startsWith("./")||s.startsWith("../"))&&!/\.(mjs|js|ts)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {clubcornerContactSnapshot:snapshot}=await import("./contact-snapshot.ts");
const {planImportedPersonContacts:plan,emptyCanonicalContacts:empty,normalizeImportContactSnapshot:normalize}=await import("../people/import-contacts.ts");
const {readPersonImportContactSnapshots:read}=await import("../people/import-contact-queries.ts");
const {listClubcornerImportHistory:history}=await import("./import-history.ts");
const member=()=>({firstName:"Synthetic",lastName:"Child",email:"child@example.invalid",businessEmail:"work@example.invalid",phones:{private:"+31 20 000 0000",mobile:"+31 6 000 0000",mobileOwner:"Other Parent",businessDirect:"+31 20 111",businessSwitchboard:"+31 20 222"},address:{street:"Example Road 12A",additional:"Flat 3",postalCode:"0012 AB",city:"Example",canton:"Region",country:"Netherlands"},guardians:[{sourceSlot:2,name:"Private Parent",email:"parent@example.invalid",phone:"+31 6 123"}],ahv:"EXCLUDED"});
const options=(patch={})=>({isNew:true,mode:"new-only",existing:empty(),firstName:"Synthetic",lastName:"Child",...patch});
test("contact allowlist preserves international addresses and additional source fields without AHV",()=>{
 const data=snapshot(member());assert.equal(data.address.postalCode,"0012 AB");assert.equal(data.address.country,"Netherlands");assert.equal(data.address.additional,"Flat 3");assert.equal(data.phones.businessSwitchboard,"+31 20 222");assert.equal(data.guardians[0].sourceSlot,2);assert.equal(JSON.stringify(data).includes("EXCLUDED"),false);
});
test("new profile contacts use own addresses and never a guardian mailbox or ambiguous mobile owner",()=>{
 const m=member(),data=snapshot(m),patch=plan(data,options());
 assert.equal(patch.email,"child@example.invalid");assert.equal(patch.phone,m.phones.private);assert.equal(patch.street,"Example Road 12A");assert.equal("houseNumber" in patch,false);
 data.emails.private="";data.emails.business="";data.phones.private="";data.phones.businessDirect="";
 assert.equal(plan(data,options()).email,undefined);assert.equal(plan(data,options()).phone,undefined);
 data.phones.mobileOwner="Synthetic Child";assert.equal(plan(data,options()).phone,data.phones.mobile);
});
test("existing contact values and partial addresses remain unchanged even in explicit fill-empty mode",()=>{
 const data=snapshot(member());assert.deepEqual(plan(data,options({isNew:false})),{});
 const existing={...empty(),email:"manual@example.invalid",phone:"manual phone",city:"Manual City"};
 const patch=plan(data,options({isNew:false,mode:"fill-empty",existing}));assert.deepEqual(patch,{});
 const emptyExisting=plan(data,options({isNew:false,mode:"fill-empty"}));assert.equal(emptyExisting.email,"child@example.invalid");assert.equal(emptyExisting.postalCode,"0012 AB");
});
test("oversized invalid and control-bearing contact fields require review instead of truncation",()=>{
 for(const alter of [m=>m.email="not-email",m=>m.address.street="a".repeat(501),m=>m.phones.private="x".repeat(101),m=>m.address.city="two\nlines"]){const m=member();alter(m);assert.throws(()=>snapshot(m),/Invalid import contact/);}
});
test("source contact reader always scopes tenant and person and strips unknown JSON fields",async()=>{
 let query;
 const db={personImportContactSnapshot:{findMany:async value=>{query=value;return [{id:"snapshot",createdAt:new Date("2026-12-14T10:00:00Z"),source:"CLUBCORNER:3502",contactJson:{...snapshot(member()),ahv:"DO NOT RETURN"}}];}}};
 const result=await read(db,"tenant-a","person-a");assert.deepEqual(query.where,{tenantId:"tenant-a",personId:"person-a",person:{tenantId:"tenant-a"}});assert.equal(query.take,8);assert.equal(JSON.stringify(result).includes("DO NOT RETURN"),false);assert.equal(result[0].sourceLabel,"Clubcorner");
});
test("history is bounded graph-only with a composite cursor and no private values",async()=>{
 let query;const rows=Array.from({length:21},(_,i)=>({id:"run-"+String(99-i),createdAt:new Date("2026-12-14T10:00:00Z"),createdCount:2,matchedCount:1,summaryJson:null}));
 const db={clubcornerImportRun:{findMany:async value=>{query=value;return rows;}}};
 const result=await history(db,"tenant-a");assert.equal(result.entries.length,20);assert.equal(query.take,21);assert.equal(query.where.tenantId,"tenant-a");assert.deepEqual(query.where.AND,[{source:{startsWith:"CLUBCORNER:"}},{source:{endsWith:":GRAPH"}}]);
 assert.equal(result.entries[0].summary,null);const cursor=JSON.parse(result.nextBefore);assert.equal(cursor.id,"run-80");
 await history(db,"tenant-a",result.nextBefore);assert.ok(query.where.OR.some(v=>v.id?.lt==="run-80"));assert.equal("contactJson" in query.select,false);
 await assert.rejects(history(db,"tenant-a","invalid"),/cursor/);
});
test("history summary projects numeric counts without echoing stored extra fields",async()=>{
 const value={version:1,people:3,memberships:2,guardianPeople:1,guardianLinks:2,players:2,staff:1,functions:1,contactSnapshots:2,contactFields:6,email:"DO NOT RETURN"};
 const db={clubcornerImportRun:{findMany:async()=>[{id:"run",createdAt:new Date(),createdCount:3,matchedCount:0,summaryJson:value}]}};
 const result=await history(db,"tenant-a");assert.equal(result.entries[0].summary.contactFields,6);assert.equal(JSON.stringify(result).includes("DO NOT RETURN"),false);
});


test("source contact snapshots must remain within field bounds after NFC normalization",()=>{
 const expansion="\u0344";
 const cases=[
  [500,(m,v)=>m.address.street=v,data=>data.address.street],
  [500,(m,v)=>m.address.additional=v,data=>data.address.additional],
  [180,(m,v)=>m.phones.mobileOwner=v,data=>data.phones.mobileOwner],
  [100,(m,v)=>m.phones.private=v,data=>data.phones.private],
  [100,(m,v)=>m.address.postalCode=v,data=>data.address.postalCode],
  [180,(m,v)=>m.guardians[0].name=v,data=>data.guardians[0].name],
 ];
 for(const [max,set,read] of cases){
  const valid=member();set(valid,expansion.repeat(max/2));
  const archive=snapshot(valid);
  assert.equal(read(archive).length,max);
  assert.deepEqual(normalize(archive),archive);
  const invalid=member();set(invalid,expansion.repeat(max/2+1));
  assert.throws(()=>snapshot(invalid),/Invalid import contact data/,"never archive a field which fails its own canonical validation");
 }
});


test("NFC-expanded mailboxes are never archived past their validated bound",()=>{
 const suffix="@example.invalid",expansion="\u0344";
 const valid=member();valid.businessEmail=expansion.repeat(Math.floor((254-suffix.length)/2))+suffix;
 const archive=snapshot(valid);assert.ok(archive.emails.business.length<=254);
 assert.deepEqual(normalize(archive),archive);
 for(const field of ["private","business","guardian"]){
  const m=member(),invalid=expansion.repeat(125)+suffix;
  if(field==="private")m.email=invalid;else if(field==="business")m.businessEmail=invalid;else m.guardians[0].email=invalid;
  assert.throws(()=>snapshot(m),/Invalid import contact data/);
 }
});
