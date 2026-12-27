import { beforeEach, describe, expect, it, vi } from "vitest";
import { reviewSponsorRecordMessage } from "@/lib/communication/sponsor/sponsor-record-message-review";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { INBOX_REPLY_PERMISSIONS, INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/authorization";

const db = vi.hoisted(() => ({
  member: vi.fn(), sponsor: vi.fn(), roles: vi.fn(), overrides: vi.fn(), attachments: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  tenantMembership: { findFirst: db.member },
  userRole:{findMany:db.roles}, userPermissionOverride:{findMany:db.overrides},
  sponsorOrganisation: { findFirst: db.sponsor },
} }));
vi.mock("@/lib/communication/attachment-service", () => ({ validateOutboundAttachmentSelection: db.attachments }));

const input = {
  tenantId:"club-a", tenantKey:"a", actorUserId:"manager-a", sponsorOrganisationId:"sponsor-a",
  selectedEmails:["company@example.test", "billing@example.test"], subject:" Zusammenarbeit ",
  bodyText:" Guten Tag\r\nDanke. ", attachmentIds:["file-a"],
};
const contact = (overrides={}) => ({
  id:"contact-a", firstName:"Alex", lastName:"Fixture", email:"company@example.test",
  personId:null, communicationPreferences:[], ...overrides,
});
const sponsor = (contacts=[contact()]) => ({
  id:"sponsor-a", companyEmail:"COMPANY@example.test", invoiceEmail:"billing@example.test", contacts,
});

const role = (keys:string[]) => ({userId:input.actorUserId,tenantId:input.tenantId,role:{rolePermissions:keys.map(key=>({permission:{key,scope:"TENANT"}}))}});

describe("sponsor record-message server review", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.member.mockResolvedValue({id:"member-a"});
    db.roles.mockResolvedValue([role([P.SPONSORING_MANAGE, INBOX_REPLY_PERMISSIONS[0]])]);
    db.overrides.mockResolvedValue([]);
    db.sponsor.mockResolvedValue(sponsor());
    db.attachments.mockResolvedValue(["file-a"]);
  });

  it("refuses private routing addresses as known recipients and in copied content",async()=>{
    const route="reply+sce2-"+"c".repeat(48)+"@reply.example.test";
    db.sponsor.mockResolvedValueOnce({...sponsor(),companyEmail:route});
    expect(await reviewSponsorRecordMessage({...input,selectedEmails:[route]}))
      .toEqual({kind:"REJECTED",reason:"INVALID_ADDRESS"});
    for(const change of [{subject:route},{bodyText:encodeURIComponent(route)},
      {bodyText:"Forwarded: reply%2B"+"f".repeat(48)+"%40reply.example.test"},
      {bodyText:route.slice(0,26)+"\u200b"+route.slice(26)},
      {bodyText:route.slice(0,26)+"\r\n> "+route.slice(26)}]){
      await expect(reviewSponsorRecordMessage({...input,...change})).rejects.toMatchObject({code:"INVALID_INPUT"});
    }
    expect(db.attachments).not.toHaveBeenCalled();
  });
  it("requires active user and tenant membership before any recipient reads", async () => {
    db.member.mockResolvedValueOnce(null);
    await expect(reviewSponsorRecordMessage(input)).rejects.toMatchObject({code:"TENANT_FORBIDDEN"});
    expect(db.member.mock.calls[0]![0].where).toMatchObject({tenantId:"club-a",userId:"manager-a",isActive:true,tenant:{key:"a",status:"ACTIVE"},user:{isActive:true}});
    expect(db.roles).not.toHaveBeenCalled();
    expect(db.sponsor).not.toHaveBeenCalled();
  });

  it("requires sponsor manage and inbox reply; read-only access is never sufficient", async () => {
    db.roles.mockResolvedValueOnce([role([P.SPONSORING_VIEW, INBOX_REPLY_PERMISSIONS[0]])]);
    await expect(reviewSponsorRecordMessage(input)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    db.roles.mockResolvedValueOnce([role([P.SPONSORING_MANAGE, INBOX_VIEW_PERMISSIONS[0]])]);
    await expect(reviewSponsorRecordMessage(input)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    expect(db.sponsor).not.toHaveBeenCalled();
    expect(db.attachments).not.toHaveBeenCalled();
  });

  it("explicit reply denial defeats legacy tenant administration before recipient or file access", async () => {
    db.roles.mockResolvedValue([role([P.SPONSORING_MANAGE,P.USERS_MANAGE_MEMBERSHIPS])]);
    db.overrides.mockResolvedValue([{userId:input.actorUserId,effect:"DENY",permission:{key:P.COMMUNICATION_INBOX_REPLY,scope:"TENANT",grantableByAdmin:true}}]);
    await expect(reviewSponsorRecordMessage(input)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
    expect(db.sponsor).not.toHaveBeenCalled();
    expect(db.attachments).not.toHaveBeenCalled();
  });

  it("reviews exact active tenant record and deduplicates approved known source evidence", async () => {
    const result=await reviewSponsorRecordMessage({...input,selectedEmails:[" COMPANY@example.test ","company@example.test","billing@example.test"]});
    expect(result).toMatchObject({
      kind:"REVIEWED",tenantId:"club-a",targetId:"sponsor-a",actorUserId:"manager-a",
      subject:"Zusammenarbeit",bodyText:"Guten Tag\nDanke.",attachmentIds:["file-a"],
      recipients:[{email:"company@example.test",sources:[{kind:"COMPANY"},{kind:"CONTACT",contactId:"contact-a"}]},{email:"billing@example.test",sources:[{kind:"BILLING"}]}],
    });
    const query=db.sponsor.mock.calls[0]![0];
    expect(query.where).toEqual({tenantId:"club-a",id:"sponsor-a",status:"ACTIVE"});
    expect(query.select.contacts).toMatchObject({where:{tenantId:"club-a",isActive:true},take:501,orderBy:{id:"asc"}});
    // No Person address projection and no filtered-away linked-contact evidence.
    expect(query.select.contacts.where.person).toBeUndefined();
    expect(query.select.contacts.select.person).toBeUndefined();
    expect(db.attachments).toHaveBeenCalledWith({tenantId:"club-a",actorUserId:"manager-a",attachmentIds:["file-a"]});
  });

  it("defers file ownership only for the internal reservation path while keeping authorization and strict IDs",async()=>{
    const options={deferAttachmentValidationToReservation:true} as const;
    expect(await reviewSponsorRecordMessage(input,options)).toMatchObject({kind:"REVIEWED",attachmentIds:["file-a"]});
    expect(db.attachments).not.toHaveBeenCalled();
    await expect(reviewSponsorRecordMessage({...input,attachmentIds:["file-a","file-a"]},options)).rejects.toMatchObject({code:"INVALID_INPUT"});
    db.roles.mockResolvedValueOnce([role([P.SPONSORING_VIEW, INBOX_REPLY_PERMISSIONS[0]])]);
    await expect(reviewSponsorRecordMessage(input,options)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
  });
  it("does not review archived, absent or foreign-tenant sponsors", async () => {
    db.sponsor.mockResolvedValueOnce(null);
    await expect(reviewSponsorRecordMessage(input)).rejects.toMatchObject({code:"TARGET_NOT_FOUND"});
    expect(db.attachments).not.toHaveBeenCalled();
  });

  it("rejects recipient evidence returned for a different sponsor, even with matching addresses", async () => {
    db.sponsor.mockResolvedValueOnce({...sponsor(), id:"sponsor-other"});
    await expect(reviewSponsorRecordMessage(input)).rejects.toMatchObject({code:"TARGET_NOT_FOUND"});
    expect(db.attachments).not.toHaveBeenCalled();
  });

  it("never uses incomplete paginated evidence as authorization", async () => {
    db.sponsor.mockResolvedValueOnce(sponsor(Array.from({length:501},(_,i)=>contact({id:"c"+i}))));
    expect(await reviewSponsorRecordMessage(input)).toEqual({kind:"REJECTED",reason:"INCOMPLETE_EVIDENCE"});
    expect(db.attachments).not.toHaveBeenCalled();
  });

  it("rejects unknown recipients and header injection", async () => {
    expect(await reviewSponsorRecordMessage({...input,selectedEmails:["unknown@example.test"]})).toEqual({kind:"REJECTED",reason:"UNKNOWN_ADDRESS"});
    expect(await reviewSponsorRecordMessage({...input,selectedEmails:["company@example.test\r\nBcc: other@example.test"]})).toEqual({kind:"REJECTED",reason:"INVALID_ADDRESS"});
    await expect(reviewSponsorRecordMessage({...input,subject:"Hi\r\nBcc: other@example.test"})).rejects.toMatchObject({code:"INVALID_INPUT"});
    expect(db.attachments).not.toHaveBeenCalled();
  });

  it("blocks a duplicate company/contact address when the contact opted out", async () => {
    db.sponsor.mockResolvedValueOnce(sponsor([contact({communicationPreferences:[{id:"disabled"}]})]));
    expect(await reviewSponsorRecordMessage(input)).toEqual({kind:"REJECTED",reason:"CONTACT_OPTED_OUT"});
    expect(db.attachments).not.toHaveBeenCalled();
  });

  it("never uses a company/billing duplicate to bypass a linked person policy", async () => {
    db.sponsor.mockResolvedValueOnce(sponsor([contact({personId:"linked-person"})]));
    expect(await reviewSponsorRecordMessage(input)).toEqual({kind:"REJECTED",reason:"LINKED_PERSON_REQUIRES_CANONICAL_POLICY"});
    expect(db.attachments).not.toHaveBeenCalled();
  });

  it("re-resolves changing addresses and propagates attachment validation failures safely", async () => {
    await expect(reviewSponsorRecordMessage(input)).resolves.toMatchObject({kind:"REVIEWED"});
    db.sponsor.mockResolvedValueOnce({...sponsor([]), companyEmail:"changed@example.test"});
    expect(await reviewSponsorRecordMessage(input)).toEqual({kind:"REJECTED",reason:"UNKNOWN_ADDRESS"});
    db.attachments.mockRejectedValueOnce(new Error("attachment forbidden"));
    await expect(reviewSponsorRecordMessage(input)).rejects.toThrow("attachment forbidden");
  });
});

