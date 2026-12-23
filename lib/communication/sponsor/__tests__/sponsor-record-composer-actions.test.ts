import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadSponsorMessageRecipientsAction, reviewSponsorMessageAction, reviewSponsorRecordDraftAction } from "@/lib/communication/sponsor/sponsor-record-composer-actions";
const mocks=vi.hoisted(()=>({auth:vi.fn(),tenant:vi.fn(),transaction:vi.fn(),authority:vi.fn(),evidence:vi.fn(),review:vi.fn()}));
vi.mock("@/auth",()=>({auth:mocks.auth}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:mocks.tenant}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:mocks.transaction}}));
vi.mock("@/lib/communication/sponsor/sponsor-record-delivery-guard",()=>({hasSponsorRecordSendAuthority:mocks.authority}));
vi.mock("@/lib/communication/sponsor/sponsor-record-recipient-evidence",()=>({readSponsorRecordRecipientEvidence:mocks.evidence}));
vi.mock("@/lib/communication/sponsor/sponsor-record-message-review",()=>({reviewSponsorRecordMessage:mocks.review}));

const user={id:"user-a",activeTenantId:"tenant-a",effectiveUserId:"user-a"};
const tenant={id:"tenant-a",key:"a"};
const scope={tenantId:"tenant-a",tenantKey:"a",actorUserId:"user-a",targetId:"sponsor-a"};
const tx={};
const candidates=[
  {email:"a@example.test",sources:[{kind:"COMPANY",label:"Firma"},{kind:"CONTACT",label:"Alex",linkedPerson:false,commercialEmailOptOut:false}]},
  {email:"b@example.test",sources:[{kind:"BILLING",label:"Rechnung"},{kind:"CONTACT",label:"Blocked",linkedPerson:false,commercialEmailOptOut:true}]},
  {email:"c@example.test",sources:[{kind:"CONTACT",label:"Private",linkedPerson:true,commercialEmailOptOut:false}]},
];
const input={sponsorId:"sponsor-a",selectedEmails:["a@example.test"],subject:"Question",bodyText:"Hello"};
describe("read-only record composer server actions",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    mocks.auth.mockResolvedValue({user});
    mocks.tenant.mockResolvedValue(tenant);
    mocks.transaction.mockImplementation(async fn=>fn(tx));
    mocks.authority.mockResolvedValue(true);
    mocks.evidence.mockResolvedValue({targetId:"sponsor-a",completeServerCandidateEvidence:true,candidates});
    mocks.review.mockResolvedValue({kind:"REVIEWED",recipients:[candidates[0]],subject:input.subject,bodyText:input.bodyText,attachmentIds:[]});
  });
  it("derives tenant/actor from the session and returns only explicitly eligible addresses and source labels",async()=>{
    expect(await loadSponsorMessageRecipientsAction(input.sponsorId)).toEqual({ok:true,candidates:[{email:"a@example.test",labels:["Firma","Alex"]}],excludedCount:2});
    expect(mocks.authority).toHaveBeenCalledExactlyOnceWith(tx,scope);
    expect(mocks.evidence).toHaveBeenCalledExactlyOnceWith(tx,scope);
    expect(mocks.transaction.mock.calls[0]![1]).toEqual({isolationLevel:"Serializable"});
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it.each([null,{user:{...user,isImpersonating:true}},{user:{...user,effectiveUserId:"other"}},{user:{...user,activeTenantId:"tenant-b"}}])("denies missing, impersonated or mismatched session %o",async session=>{
    mocks.auth.mockResolvedValue(session);
    expect(await loadSponsorMessageRecipientsAction(input.sponsorId)).toMatchObject({ok:false});
    expect(await reviewSponsorMessageAction(input)).toMatchObject({ok:false});
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("does not reveal recipients after role denial or foreign/missing record",async()=>{
    mocks.authority.mockResolvedValueOnce(false);
    expect(await loadSponsorMessageRecipientsAction(input.sponsorId)).toMatchObject({ok:false});
    expect(mocks.evidence).not.toHaveBeenCalled();
    mocks.evidence.mockResolvedValueOnce(null);
    expect(await loadSponsorMessageRecipientsAction(input.sponsorId)).toMatchObject({ok:false});
    mocks.evidence.mockResolvedValueOnce({targetId:"foreign",completeServerCandidateEvidence:true,candidates});
    expect(await loadSponsorMessageRecipientsAction(input.sponsorId)).toMatchObject({ok:false});
    mocks.authority.mockResolvedValueOnce(false);
    expect(await reviewSponsorMessageAction(input)).toMatchObject({ok:false});
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("rejects partial evidence, forged IDs and overlong or attachment/sender/actor override payloads",async()=>{
    mocks.evidence.mockResolvedValueOnce({targetId:"sponsor-a",completeServerCandidateEvidence:false,candidates});
    expect(await loadSponsorMessageRecipientsAction(input.sponsorId)).toMatchObject({ok:false});
    expect(await loadSponsorMessageRecipientsAction("a/b")).toMatchObject({ok:false});
    for(const raw of [null,{...input,tenantId:"tenant-b"},{...input,attachmentIds:["file"]},{...input,sender:"me"},{...input,selectedEmails:Array(26).fill("a@example.test")},{...input,bodyText:"x".repeat(20001)}]) {
      expect(await reviewSponsorMessageAction(raw)).toMatchObject({ok:false});
    }
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("performs actual server review using trusted scope but returns no routing secrets or persisted send authorization",async()=>{
    expect(await reviewSponsorMessageAction(input)).toEqual({ok:true,recipients:["a@example.test"],subject:"Question",bodyText:"Hello"});
    expect(mocks.review).toHaveBeenCalledExactlyOnceWith({tenantId:"tenant-a",tenantKey:"a",actorUserId:"user-a",sponsorOrganisationId:"sponsor-a",selectedEmails:input.selectedEmails,subject:input.subject,bodyText:input.bodyText,attachmentIds:[]});
    mocks.review.mockResolvedValueOnce({kind:"REJECTED",reason:"CONTACT_OPTED_OUT"});
    expect(await reviewSponsorMessageAction(input)).toMatchObject({ok:false});
  });
  it("bound composer action still validates the untrusted target and rejects embedded record overrides",async()=>{
    const {sponsorId,...draft}=input;
    expect(await reviewSponsorRecordDraftAction(sponsorId,draft)).toMatchObject({ok:true});
    expect(await reviewSponsorRecordDraftAction(sponsorId,{...draft,sponsorId:"foreign"})).toMatchObject({ok:false});
    expect(await reviewSponsorRecordDraftAction("a/b",draft)).toMatchObject({ok:false});
    expect(mocks.review).toHaveBeenCalledTimes(1);
  });
  it("never returns private database error details",async()=>{
    mocks.transaction.mockRejectedValueOnce(new Error("secret payload"));
    expect(JSON.stringify(await loadSponsorMessageRecipientsAction(input.sponsorId))).not.toContain("secret payload");
    mocks.review.mockRejectedValueOnce(new Error("secret payload"));
    expect(JSON.stringify(await reviewSponsorMessageAction(input))).not.toContain("secret payload");
  });
});
