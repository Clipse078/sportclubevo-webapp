import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {readConsentReminderPreview:read}=await import("./reminder-preview-reader.ts");
const {CONSENT_CATEGORIES}=await import("./categories.ts");
const {consentWordingHash}=await import("./template-version.ts");
const {CLUB_IMAGE_CATEGORIES}=await import("./club-images.ts");
const wording={choiceMode:"CLUB_MEDIA",locale:"de",title:"Test",introduction:"Test",controller:"Test",withdrawalInstructions:"Test",privacyNotice:"Test",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Test"}))},hash=consentWordingHash(wording),now=new Date("2026-12-16T00:00:00Z");
function fixture(){
 const calls=[];
 const person=id=>({id,firstName:id,lastName:"Test",displayName:null,imageUrl:null,isActive:true,email:id+"@example.invalid"});
 const rows=Array.from({length:25},(_,i)=>({id:"delivery-"+i,state:"SENT",reminderOfInvitationId:null,invitationId:"invitation-"+i,invitation:{subjectPersonId:"p"+i,responderPersonId:"r"+i,templateVersionId:"media",wordingHash:hash,revokedAt:null,expiresAt:new Date("2026-12-20"),subject:person("p"+i),responder:person("r"+i),template:{status:"APPROVED",wordingHash:hash,wordingJson:wording}}}));
 const relationships=rows.map(row=>({childPersonId:row.invitation.subjectPersonId,guardianPersonId:row.invitation.responderPersonId}));
 const db={
  consentInvitationDelivery:{findMany:async q=>{calls.push(["queue",q]);return rows;}},
  personConsentDecision:{findMany:async q=>{calls.push(["decisions",q]);return CLUB_IMAGE_CATEGORIES.map(category=>({tenantId:"club",personId:"p0",category,decision:"DENIED",sequence:1}));}},
  personConsentAuthorityDeclaration:{findMany:async q=>{calls.push(["holds",q]);return [{invitation:{subjectPersonId:"p1"},reviews:[]}];}},
  guardianRelationship:{findMany:async q=>{calls.push(["relationships",q]);return relationships;}}
 };
 return {db,rows,relationships,calls};
}
test("25-recipient reminder preview uses four bounded reads and preserves answered/held/candidate results",async()=>{
 const f=fixture(),result=await read("club","123e4567-e89b-42d3-a456-426614174000",f.db,now);
 assert.equal(f.calls.length,4);assert.deepEqual(result.counts,{candidates:23,answered:1,held:1});
 for(const [name,q]of f.calls){assert.equal(q.where.tenantId,"club");assert.ok(q.take<=2501,name);}
 const associations=f.calls.find(([name])=>name==="relationships")[1];
 assert.equal(associations.where.OR.length,25);assert.deepEqual(associations.where.OR[4],{childPersonId:"p4",guardianPersonId:"r4"});
 assert.equal(result.rows.find(row=>row.subjectPersonId==="p0").reason,"RESPONSE_RECORDED");
 assert.equal(result.rows.find(row=>row.subjectPersonId==="p1").reason,"AUTHORITY_REVIEW");
});
test("missing exact guardian association cannot be replaced by another responder",async()=>{
 const f=fixture();f.relationships[2]={childPersonId:"p2",guardianPersonId:"other"};
 const result=await read("club","123e4567-e89b-42d3-a456-426614174000",f.db,now);
 assert.equal(result.rows.find(row=>row.subjectPersonId==="p2").reason,"RELATIONSHIP_REVIEW");
 assert.equal(result.rows.find(row=>row.subjectPersonId==="p2").email,null);
});
test("excess associations fail closed",async()=>{
 const f=fixture();f.relationships.push(...Array.from({length:2476},()=>({childPersonId:"extra",guardianPersonId:"extra"})));
 await assert.rejects(()=>read("club","123e4567-e89b-42d3-a456-426614174000",f.db,now));
});
