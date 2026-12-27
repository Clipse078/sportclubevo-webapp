import {beforeEach,expect,it,vi} from "vitest";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";
const m=vi.hoisted(()=>({tenant:vi.fn(),decision:vi.fn(),findCases:vi.fn(),review:vi.fn(),audit:vi.fn(),send:vi.fn()}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenantId:m.tenant}));
vi.mock("@/lib/consent/session-write-dependencies",()=>({createSessionConsentWriteDependencies:(_tenant:string,keys:string[]=[])=>({authorize:(operation:string)=>m.decision(operation,keys)})}));
vi.mock("@/lib/db/prisma",()=>({prisma:{personConsentAuthorityDeclaration:{findMany:m.findCases},consentCampaignAuditEvent:{findMany:m.audit}}}));
vi.mock("@/lib/consent/dispatch-review",()=>({reviewRecipients:m.review}));
vi.mock("@/lib/email/mailer",()=>({sendMail:m.send}));
import {readConsentCampaignAudit,reviewConsentCampaignRecipients} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
import {readPersonConsentReviews} from "@/app/(admin)/dashboard/persons/consent-review-actions";
const actor={tenantId:"fictional",actorPersonId:"operator"};
beforeEach(()=>{
 vi.resetAllMocks();m.tenant.mockResolvedValue("fictional");m.decision.mockResolvedValue(actor);
 m.audit.mockResolvedValue([]);m.findCases.mockResolvedValue([]);m.review.mockResolvedValue({rows:[]});
});
it("requires explicit audit and contact/people rights before reading campaign history",async()=>{
 m.decision.mockImplementation(async(_op,keys:string[])=>keys.includes(P.CONSENT_AUDIT_VIEW)?null:actor);
 expect(await readConsentCampaignAudit("ad14d8c2-3523-45eb-91fc-8bc44cb113ba")).toEqual({ok:false});
 expect(m.audit).not.toHaveBeenCalled();
 m.decision.mockResolvedValue(actor);
 expect(await readConsentCampaignAudit("ad14d8c2-3523-45eb-91fc-8bc44cb113ba")).toEqual({ok:true,items:[]});
 expect(m.decision).toHaveBeenLastCalledWith("ISSUE_LINK",expect.arrayContaining([P.PEOPLE_VIEW,P.PEOPLE_CONTACT_VIEW,P.CONSENT_AUDIT_VIEW]));
 expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"fictional",campaignKey:"ad14d8c2-3523-45eb-91fc-8bc44cb113ba"}}));
});
it("drops projected private history when the operator is revoked after the read",async()=>{
 m.decision.mockResolvedValueOnce(actor).mockResolvedValueOnce(null);
 expect(await readConsentCampaignAudit("ad14d8c2-3523-45eb-91fc-8bc44cb113ba")).toEqual({ok:false});
 expect(m.audit).toHaveBeenCalledOnce();
});
it("recipient review cannot return data after a changed identity or tenant",async()=>{
 m.decision.mockResolvedValueOnce(actor).mockResolvedValueOnce(actor).mockResolvedValueOnce({...actor,actorPersonId:"another"});
 expect(await reviewConsentCampaignRecipients(["fictional-person"])).toEqual({ok:false});
 expect(m.review).toHaveBeenCalledWith("fictional",["fictional-person"]);
 expect(m.send).not.toHaveBeenCalled();
});
it("authority review requires explicit people read and clears projected rows on revocation",async()=>{
 m.decision.mockResolvedValueOnce(actor).mockResolvedValueOnce(null);
 expect(await readPersonConsentReviews("fictional-person")).toEqual({ok:false});
 expect(m.decision).toHaveBeenCalledWith("VERIFY_AUTHORITY",[P.PEOPLE_VIEW]);
 expect(m.findCases).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({tenantId:"fictional",invitation:{tenantId:"fictional",subjectPersonId:"fictional-person"}})}));
});
