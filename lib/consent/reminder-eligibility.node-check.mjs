import {test} from "node:test";import assert from "node:assert/strict";import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {assessConsentReminder:assess,readConsentReminderLimits:limits}=await import("./reminder-eligibility.ts");
const {createClubImageTemplate:create}=await import("./club-image-template.ts");
const now=new Date("2026-12-15T12:00:00Z"),policy={minIntervalSeconds:604800,maxReminders:2};
function fixture(){
 const template=create({tenantId:"club",versionId:"policy"},{clubName:"Synthetic",controller:"Synthetic",privacyNotice:"Synthetic",withdrawalInstructions:"Synthetic",officialChannels:"https://club.example"});
 let history=[];
 const db={personConsentInvitationLink:{findFirst:async({where})=>where.tenantId==="club"&&where.id==="original"?{subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"policy",wordingHash:template.wordingHash,template:{wordingHash:template.wordingHash,wordingJson:template.wording}}:null},personConsentDecision:{findFirst:async()=>null},personConsentAuthorityDeclaration:{findMany:async()=>[]},guardianRelationship:{findFirst:async()=>({id:"relationship"})},consentInvitationDelivery:{findFirst:async()=>({sentAt:new Date("2026-12-01T12:00:00Z"),updatedAt:new Date("2026-12-01T12:00:00Z")}),findMany:async()=>history}};
 return {db,setHistory:value=>{history=value;}};
}
test("reminder limits must be explicit bounded positive integers",()=>{assert.equal(limits({}),null);assert.deepEqual(limits({SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS:"604800",SCE_CONSENT_REMINDER_MAX_COUNT:"2"}),policy);for(const count of ["0","101","2.5","-1"])assert.equal(limits({SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS:"1",SCE_CONSENT_REMINDER_MAX_COUNT:count}),null);});
test("an unanswered original becomes eligible after the configured interval",async()=>{const f=fixture(),r=await assess("club","original",policy,f.db,now);assert.equal(r.eligible,true);assert.equal(r.reminderCount,0);assert.equal(r.nextEligibleAt,"2026-12-08T12:00:00.000Z");});
test("self reminders stay held after routing review expiry or revocation",async()=>{const f=fixture(),load=f.db.personConsentInvitationLink.findFirst;f.db.personConsentInvitationLink.findFirst=async q=>({...await load(q),subjectPersonId:"self",responderPersonId:"self"});f.db.consentSelfRecipientRoute={findMany:async()=>[]};assert.equal((await assess("club","original",policy,f.db,now)).reason,"SELF_CONTACT_REVIEW");});
test("any media response open objection missing relationship or foreign original blocks a reminder",async()=>{for(const kind of ["response","objection","relationship","foreign"]){const f=fixture();if(kind==="response")f.db.personConsentDecision.findFirst=async()=>({id:"response"});if(kind==="objection")f.db.personConsentAuthorityDeclaration.findMany=async()=>[{reviews:[]}];if(kind==="relationship")f.db.guardianRelationship.findFirst=async()=>null;assert.equal((await assess(kind==="foreign"?"foreign":"club","original",policy,f.db,now)).eligible,false);}});
test("cooldown maximum count and pending or uncertain rounds block additional preparations",async()=>{const f=fixture();f.setHistory([{id:"previous",state:"SENT",attempts:1,sentAt:new Date("2026-12-14T12:00:00Z"),updatedAt:now}]);assert.equal((await assess("club","original",policy,f.db,now)).reason,"REMINDER_COOLDOWN");f.setHistory([1,2].map(id=>({id:String(id),state:"SENT",attempts:1,sentAt:new Date("2026-12-02T12:00:00Z"),updatedAt:now})));assert.equal((await assess("club","original",policy,f.db,now)).reason,"REMINDER_LIMIT");for(const state of ["PREPARED","SENDING","UNCERTAIN","HELD"]){f.setHistory([{id:"pending",state,attempts:1,sentAt:null,updatedAt:now}]);assert.equal((await assess("club","original",policy,f.db,now)).reason,"REMINDER_PENDING");}});
test("the same round retries without counting itself but a different round remains blocked",async()=>{const f=fixture();f.setHistory([{id:"own",state:"UNCERTAIN",attempts:1,sentAt:null,updatedAt:now}]);assert.equal((await assess("club","original",policy,f.db,now,"own")).eligible,true);assert.equal((await assess("club","original",policy,f.db,now)).eligible,false);});
test("cancelled unused rounds do not consume the send limit and history overflow fails closed",async()=>{const f=fixture();f.setHistory([{id:"cancelled",state:"CANCELLED",attempts:0,sentAt:null,updatedAt:now}]);assert.equal((await assess("club","original",policy,f.db,now)).eligible,true);f.setHistory(Array(101).fill({id:"old",state:"CANCELLED",attempts:0}));assert.equal((await assess("club","original",policy,f.db,now)).reason,"REMINDER_HISTORY_REVIEW");});
test("a retry excludes its own round before bounding the other 100 history rows",async()=>{
 const f=fixture();
 const history=Array.from({length:100},(_,i)=>({id:"unused-"+i,state:"CANCELLED",attempts:0,sentAt:null,updatedAt:now}));
 f.db.consentInvitationDelivery.findMany=async({where,take})=>{
  assert.equal(where.tenantId,"club");assert.equal(where.reminderOfInvitationId,"original");assert.equal(take,101);
  return history.filter(row=>row.id!==where.id?.not).slice(0,take);
 };
 assert.equal((await assess("club","original",policy,f.db,now)).eligible,true);
 history.unshift({id:"own",state:"UNCERTAIN",attempts:1,sentAt:null,updatedAt:now});
 assert.equal((await assess("club","original",policy,f.db,now,"own")).eligible,true);
 history.at(-1).state="PREPARED";
 assert.equal((await assess("club","original",policy,f.db,now,"own")).reason,"REMINDER_PENDING");
 history.push({id:"overflow",state:"CANCELLED",attempts:0,sentAt:null,updatedAt:now});
 assert.equal((await assess("club","original",policy,f.db,now,"own")).reason,"REMINDER_HISTORY_REVIEW");
});

test("only a manual reminder round can skip the interval, never the cap or response checks",async()=>{
 const f=fixture(),manual="84e8d296-cac1-4dbe-b7cd-28fd668ee0db-manual";
 const check=key=>assess("club","original",policy,f.db,now,undefined,key);
 const recent={id:"recent",state:"SENT",attempts:1,sentAt:new Date(+now-1000),updatedAt:now};
 f.setHistory([recent]);
 for(const key of [undefined,manual.slice(0,-7),"anything-manual"])assert.equal((await check(key)).reason,"REMINDER_COOLDOWN");
 assert.equal((await check(manual)).eligible,true);
 f.setHistory([recent,{...recent,id:"another"}]);
 assert.equal((await check(manual)).reason,"REMINDER_LIMIT");
 f.setHistory([{...recent,state:"UNCERTAIN"}]);
 assert.equal((await check(manual)).reason,"REMINDER_PENDING");
 f.setHistory([]);
 f.db.personConsentDecision.findFirst=async()=>({id:"answered"});
 assert.equal((await check(manual)).reason,"RESPONSE_RECORDED");
});
