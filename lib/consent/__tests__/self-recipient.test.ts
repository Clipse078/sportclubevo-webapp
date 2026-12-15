import {it,expect,vi} from "vitest";
import {reviewConsentSelfRecipient} from "../self-recipient-review";
import {readCurrentConsentSelfRoutes,selfRecipientContactFingerprint} from "../self-recipient-routing";
import {authorityPolicyHash} from "../authority-policy";
import {createClubImageTemplate} from "../club-image-template";
const now=new Date("2026-12-15T12:00:00Z"),person={id:"adult",firstName:"Synthetic",lastName:"Member",email:"self@example.invalid"};
const wording={locale:"de",title:"Policy",emailNotice:"Email",selfDeclaration:"Self",guardianDeclaration:"Guardian",intentDeclaration:"Intent",reviewNotice:"Review",allowSelfDeclarations:true,allowGuardianDeclarations:true};
const template=createClubImageTemplate({tenantId:"club",versionId:"template"},{clubName:"Synthetic Club",controller:"Synthetic Controller",privacyNotice:"Privacy",withdrawalInstructions:"Withdrawal",officialChannels:"Official website"});
function fixture(){
 const tx={
  $queryRaw:vi.fn(async()=>[]),person:{findFirst:vi.fn(async({where})=>where.id==="reviewer"?{id:"reviewer",userId:"user"}:person)},
  personConsentAuthorityDeclaration:{findMany:vi.fn(async()=>[])},personConsentTemplateVersion:{findFirst:vi.fn(async()=>({wordingJson:template.wording}))},
  personConsentAuthorityPolicyVersion:{findMany:vi.fn(async()=>[{id:"policy",wordingJson:wording,wordingHash:authorityPolicyHash(wording)}])},
  consentSelfRecipientRoute:{upsert:vi.fn(async()=>({})),updateMany:vi.fn(async()=>({count:1}))},auditLog:{create:vi.fn(async()=>({}))}
 };
 const deps={authorize:vi.fn(async()=>({tenantId:"club",actorPersonId:"reviewer"})),now:()=>now,db:{$transaction:async fn=>fn(tx)}} as unknown as Parameters<typeof reviewConsentSelfRecipient>[1];
 const command={tenantId:"club",personId:"adult",templateVersionId:"template",wordingHash:template.wordingHash,reason:"Personal contact and independent response capability reviewed",confirmed:true};
 return {tx,deps,command};
}
it("requires fresh verifier permission and explicit confirmation before protected reads",async()=>{
 const f=fixture();vi.mocked(f.deps.authorize).mockResolvedValue(null);await expect(reviewConsentSelfRecipient(f.command,f.deps)).rejects.toThrow(/denied/);expect(f.tx.person.findFirst).not.toHaveBeenCalled();
 const g=fixture();await expect(reviewConsentSelfRecipient({...g.command,confirmed:false},g.deps)).rejects.toThrow(/Invalid/);expect(g.tx.person.findFirst).not.toHaveBeenCalled();
});
it("records only a seven-day canonical self-contact route plus append-only reviewer audit",async()=>{
 const f=fixture(),r=await reviewConsentSelfRecipient(f.command,f.deps);expect(r.reviewed).toBe(true);
 expect(f.tx.consentSelfRecipientRoute.upsert).toHaveBeenCalledWith(expect.objectContaining({create:expect.objectContaining({tenantId:"club",subjectPersonId:"adult",reviewedByPersonId:"reviewer",validUntil:new Date("2026-12-22T12:00:00Z"),contactFingerprint:selfRecipientContactFingerprint(person)})}));
 expect(f.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({actorUserId:"user",action:"consent.self-route.review",metadataJson:expect.objectContaining({routingOnly:true})})}));
 expect(JSON.stringify(f.tx)).not.toContain("GRANTED");
});
it("blocks missing personal contacts, unresolved cases and ambiguous policy selection",async()=>{
 for(const mutate of [f=>f.tx.person.findFirst.mockImplementation(async({where})=>where.id==="reviewer"?{id:"reviewer",userId:"user"}:{...person,email:null}),f=>f.tx.personConsentAuthorityDeclaration.findMany.mockResolvedValue([{reviews:[]}]),f=>f.tx.personConsentAuthorityPolicyVersion.findMany.mockResolvedValue([])]){
  const f=fixture();mutate(f);await expect(reviewConsentSelfRecipient(f.command,f.deps)).rejects.toThrow();expect(f.tx.consentSelfRecipientRoute.upsert).not.toHaveBeenCalled();
 }
});
it("revocation records the reviewer and stops the existing route without creating another",async()=>{
 const f=fixture();await reviewConsentSelfRecipient({...f.command,revoke:true},f.deps);expect(f.tx.consentSelfRecipientRoute.updateMany).toHaveBeenCalledWith({where:{tenantId:"club",subjectPersonId:"adult"},data:{revokedAt:now}});expect(f.tx.consentSelfRecipientRoute.upsert).not.toHaveBeenCalled();expect(f.tx.auditLog.create).toHaveBeenCalled();
});
it("loads at most 25 canonical self contacts in one tenant/policy/current-validity scoped query",async()=>{
 const route={subjectPersonId:"adult",subject:person,contactFingerprint:selfRecipientContactFingerprint(person),policy:{wordingJson:wording},policyWordingHash:authorityPolicyHash(wording)};
 const findMany=vi.fn(async()=>[route]);const db={consentSelfRecipientRoute:{findMany}} as unknown as Parameters<typeof readCurrentConsentSelfRoutes>[0];
 expect(await readCurrentConsentSelfRoutes(db,"club",["adult"],"template",template.wordingHash,now)).toHaveLength(1);
 expect(findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({tenantId:"club",revokedAt:null,validUntil:{gt:now},reviewer:{tenantId:"club",isActive:true}}),take:26}));
 findMany.mockResolvedValue([{...route,subject:{...person,email:"changed@example.invalid"}}]);expect(await readCurrentConsentSelfRoutes(db,"club",["adult"],"template",template.wordingHash,now)).toHaveLength(0);
});
