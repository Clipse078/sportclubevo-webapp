import {beforeEach,expect,it,vi} from "vitest";
import {createHash} from "node:crypto";
import {normalizeImportContactSnapshot} from "@/lib/people/import-contacts";
import {reviewConsentContactBatch,readConsentRetentionInventory} from "@/app/(admin)/dashboard/persons/consent-contact-review-actions";
const m=vi.hoisted(()=>({tenant:vi.fn(),authorize:vi.fn(),permission:vi.fn(),people:vi.fn(),snapshots:vi.fn(),routes:vi.fn(),policies:vi.fn(),holds:vi.fn(),known:vi.fn(),bind:vi.fn(),count:vi.fn(),transaction:vi.fn()}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenantId:m.tenant}));
vi.mock("@/lib/db/prisma",()=>({prisma:{person:{findMany:m.people},personImportContactSnapshot:{findMany:m.snapshots},consentSelfRecipientRoute:{findMany:m.known},personConsentEmailChallenge:{count:m.count},personConsentRateBucket:{count:m.count},personConsentSyntheticDelivery:{count:m.count},personConsentReceipt:{count:m.count},personConsentDecision:{count:m.count},consentInvitationDelivery:{count:m.count},personConsentAuthorityDeclaration:{count:m.count},personConsentAuthorityReview:{count:m.count},consentCampaignAuditEvent:{count:m.count},$transaction:m.transaction}}));
vi.mock("@/lib/consent/session-write-dependencies",()=>({createSessionConsentWriteDependencies:()=>({authorize:m.authorize})}));
vi.mock("@/lib/permissions/resolve-request-any-permission",()=>({resolveRequestAnyPermission:m.permission}));
vi.mock("@/lib/consent/dispatch-review",()=>({reviewRecipients:m.routes}));
vi.mock("@/lib/consent/csv-recipient-binding",()=>({readCsvRoutingPolicies:m.policies,bindAcceptedCsvRecipientRoutes:m.bind}));
vi.mock("@/lib/consent/authority-review-holds",()=>({readConsentAuthorityReviewHolds:m.holds}));
const profile=(id:string,member=false)=>({id,firstName:"Test",lastName:"Member",displayName:null,imageUrl:null,email:"test@example.invalid",dateOfBirth:new Date("1990-01-01"),personMemberships:member?[{id:"membership"}]:[],guardianRelationshipsAsChild:[],externalIdentities:[{source:"CLUBCORNER:fixture",externalPersonId:id}]});
beforeEach(()=>{vi.resetAllMocks();m.tenant.mockResolvedValue("fixture");m.authorize.mockResolvedValue({tenantId:"fixture",actorPersonId:"operator"});m.permission.mockResolvedValue({kind:"granted"});m.snapshots.mockResolvedValue([]);m.known.mockResolvedValue([]);m.policies.mockResolvedValue({wording:{allowSelfDeclarations:true,allowGuardianDeclarations:true},template:{id:"template",wordingHash:"hash"}});m.holds.mockResolvedValue(new Map([["a",false],["b",false]]));m.count.mockResolvedValue(0);m.transaction.mockImplementation(async (queries:Promise<number>[])=>Promise.all(queries));});
it("rejects invalid batch sizes, mismatched tenant and revoked permission before data access",async()=>{
 expect(await reviewConsentContactBatch("fixture",Array.from({length:26},(_,i)=>String(i)))).toEqual({ok:false,reason:"DENIED"});
 expect(await reviewConsentContactBatch("other",["a"])).toEqual({ok:false,reason:"DENIED"});
 m.permission.mockResolvedValue({kind:"denied"});
 expect(await reviewConsentContactBatch("fixture",["a"])).toEqual({ok:false,reason:"DENIED"});
 expect(m.people).not.toHaveBeenCalled();expect(m.routes).not.toHaveBeenCalled();
});
it("rejects inactive, missing and out-of-tenant selections instead of counting them",async()=>{
 m.people.mockResolvedValue([profile("a")]);
 expect(await reviewConsentContactBatch("fixture",["a","b"])).toEqual({ok:false,reason:"DENIED"});
 expect(m.people).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({tenantId:"fixture",isActive:true,id:{in:["a","b"]}})}));
 expect(m.routes).not.toHaveBeenCalled();
});
it("returns only status for imported contacts, without queueing or looking up recipient eligibility",async()=>{
 m.people.mockResolvedValue([profile("a")]);
 expect(await reviewConsentContactBatch("fixture",["a"])).toEqual({ok:true,rows:[{id:"a",group:"Eigene E-Mail vorhanden",review:false,eligibility:"IMPORT_ONLY"}]});
 expect(m.routes).not.toHaveBeenCalled();expect(m.snapshots).toHaveBeenCalled();
});
it("checks active members only, and holds mixed ready and disputed routes",async()=>{
 m.people.mockResolvedValue([profile("a",true),profile("b",true),profile("c")]);
 m.routes.mockResolvedValue({rows:[{subject:{id:"a"},state:"READY",email:"test@example.invalid"},{subject:{id:"b"},state:"READY"},{subject:{id:"b"},state:"HELD"}]});
 const result=await reviewConsentContactBatch("fixture",["a","b","c"]);
 expect(m.routes).toHaveBeenCalledWith("fixture",["a","b"],expect.anything());
 expect(result).toEqual({ok:true,rows:[
  {id:"a",group:"Eigene E-Mail vorhanden",review:false,eligibility:"ROUTE_READY"},
  {id:"b",group:"Eigene E-Mail vorhanden",review:false,eligibility:"ROUTE_HELD",holdReason:"ROUTE_NOT_CONFIRMED"},
  {id:"c",group:"Eigene E-Mail vorhanden",review:false,eligibility:"IMPORT_ONLY"}
 ]});
});
it("retains contact status when a media template is unavailable",async()=>{
 m.people.mockResolvedValue([profile("a",true)]);m.routes.mockResolvedValue(null);
 expect(await reviewConsentContactBatch("fixture",["a"])).toEqual({ok:true,rows:[{id:"a",group:"Eigene E-Mail vorhanden",review:false,eligibility:"POLICY_UNAVAILABLE",holdReason:"POLICY_UNAVAILABLE"}]});
});

it("retention inventory is tenant and audit scoped, count-only and never applies retention",async()=>{
 expect(await readConsentRetentionInventory("other")).toBeNull();
 expect(m.count).not.toHaveBeenCalled();
 expect(await readConsentRetentionInventory("fixture")).toEqual({expiredUnverifiedChallenges:0,expiredRateBuckets:0,expiredSyntheticDeliveries:0,receipts:0,decisions:0,deliveryRecords:0,unresolvedDeliveries:0,authorityDeclarations:0,authorityReviews:0,auditEvents:0});
 expect(m.count).toHaveBeenCalledTimes(10);
 for(const call of m.count.mock.calls)expect(call[0].where.tenantId).toBe("fixture");
 m.count.mockClear();m.permission.mockResolvedValueOnce({kind:"granted"}).mockResolvedValueOnce({kind:"granted"}).mockResolvedValueOnce({kind:"denied"});
 expect(await readConsentRetentionInventory("fixture")).toBeNull();expect(m.count).not.toHaveBeenCalled();
});

it("reports a known authority review without returning email or opening the route",async()=>{
 m.people.mockResolvedValue([profile("a",true)]);
 m.holds.mockResolvedValue(new Map([["a",true]]));
 m.routes.mockResolvedValue({rows:[{subject:{id:"a"},state:"HELD",reason:"AUTHORITY_REVIEW",email:null}]});
 expect(await reviewConsentContactBatch("fixture",["a"])).toEqual({ok:true,rows:[{id:"a",group:"Eigene E-Mail vorhanden",review:false,eligibility:"ROUTE_HELD",holdReason:"AUTHORITY_REVIEW"}]});
 expect(m.bind).not.toHaveBeenCalled();
});

it("allows an accepted CSV response route without linking an existing user account",async()=>{
 const child={...profile("a"),email:null,dateOfBirth:new Date("2018-01-01")};
 const guardian={sourceSlot:1,name:"Test Parent",email:"parent@example.invalid",phone:""};
 const contactJson=normalizeImportContactSnapshot({version:1,emails:{private:"",business:""},phones:{private:"",mobile:"",mobileOwner:"",businessDirect:"",businessSwitchboard:""},address:{street:"",additional:"",postalCode:"",city:"",region:"",country:""},guardians:[guardian]});
 m.snapshots.mockResolvedValue([{personId:"a",source:"CLUBCORNER:fixture",externalPersonId:"a",sourceRecordKind:"MEMBER_DIRECTORY",contactJson,fingerprint:createHash("sha256").update(JSON.stringify(contactJson)).digest("hex")}]);
 const parent={id:"parent",firstName:"Test",lastName:"Parent",displayName:null,email:guardian.email,isActive:true,dateOfBirth:null,userId:"already-an-account"};
 m.people.mockResolvedValueOnce([child]).mockResolvedValueOnce([parent]);
 m.routes.mockResolvedValue({rows:[{subject:{id:"a"},state:"HELD",reason:"NO_RESPONDER"}]});
 expect(await reviewConsentContactBatch("fixture",["a"])).toEqual({ok:true,rows:[{id:"a",group:"CSV-Elternkontakt vorhanden",review:false,eligibility:"CSV_ROUTE_PENDING"}]});
 m.people.mockResolvedValueOnce([child]).mockResolvedValueOnce([{...parent,userId:null}]);
 expect(await reviewConsentContactBatch("fixture",["a"])).toEqual({ok:true,rows:[{id:"a",group:"CSV-Elternkontakt vorhanden",review:false,eligibility:"CSV_ROUTE_PENDING"}]});
 expect(m.bind).not.toHaveBeenCalled();
});

it("does not require a canonical mailbox or complete parent name when the accepted CSV resolves the recipient",async()=>{
 const adult={...profile("a"),email:"profile@example.invalid"};
 const child={...profile("b"),email:null,dateOfBirth:new Date("2018-01-01"),guardianRelationshipsAsChild:[{guardianPerson:{email:"old@example.invalid",isActive:true}}]};
 const snapshot=(id:string,own:string,guardians:{sourceSlot:number;name:string;email:string;phone:string}[])=>{
  const contactJson=normalizeImportContactSnapshot({version:1,emails:{private:own,business:""},phones:{private:"",mobile:"",mobileOwner:"",businessDirect:"",businessSwitchboard:""},address:{street:"",additional:"",postalCode:"",city:"",region:"",country:""},guardians});
  return {personId:id,source:"CLUBCORNER:fixture",externalPersonId:id,sourceRecordKind:"MEMBER_DIRECTORY",contactJson,fingerprint:createHash("sha256").update(JSON.stringify(contactJson)).digest("hex")};
 };
 m.people.mockResolvedValue([adult,child]);
 m.snapshots.mockResolvedValue([snapshot("a","accepted@example.invalid",[]),snapshot("b","",[{sourceSlot:1,name:"",email:"parent@example.invalid",phone:""}])]);
 m.routes.mockResolvedValue({rows:[{subject:{id:"a"},state:"HELD",reason:"NO_RESPONDER"},{subject:{id:"b"},state:"HELD",reason:"NO_RESPONDER"}]});
 const result=await reviewConsentContactBatch("fixture",["a","b"]);
 expect(result).toEqual({ok:true,rows:[{id:"a",group:"CSV-E-Mail vorhanden",review:false,eligibility:"CSV_ROUTE_PENDING"},{id:"b",group:"CSV-Elternkontakt vorhanden",review:false,eligibility:"CSV_ROUTE_PENDING"}]});
 expect(m.bind).not.toHaveBeenCalled();
});
