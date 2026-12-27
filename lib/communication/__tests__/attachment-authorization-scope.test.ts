import {recordUploadScope} from "../record-upload-scope";
import {recordInboundAttachmentId} from "../record-inbound-identity";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  membership: vi.fn(), parents:vi.fn(),
  attachment: vi.fn(),
  inboxMessage: vi.fn(),
  registrationMessage: vi.fn(),
  platformMessage: vi.fn(),
  snapshot: vi.fn(),
  permissions: vi.fn(),
  freshPermissions: vi.fn(),
  sponsor: vi.fn(),
  clubAccess:vi.fn(),teamAccess:vi.fn(),sponsorRestricted:vi.fn(),sponsorAccess:vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    tenantMembership: { findFirst: mocks.membership },
    communicationAttachment: { findFirst: mocks.attachment },
    communicationCenterMessage: { findFirst: mocks.inboxMessage },
    communicationMessage: { findFirst: mocks.registrationMessage, findMany:mocks.parents },
    sponsorOrganisation: { findFirst: mocks.sponsor },
    platformCommunication: { findFirst: mocks.platformMessage },
    platformCommunicationRecipientSnapshot: { findFirst: mocks.snapshot },
  },
}));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  createEffectivePermissionResolver: () => ({ getEffectivePermissions: mocks.permissions }),
  readFreshRecordSources: mocks.freshPermissions,
}));
vi.mock("@/lib/teams/team-document-auth", () => ({
  isPlatformSuperAdmin: async () => false,
  isTenantClubAdmin: async () => false,
}));
vi.mock("@/lib/communication/club/club-communication-authorization",()=>({resolveClubCommunicationAuthorization:mocks.clubAccess}));
vi.mock("@/lib/communication/team/team-communication-authorization",()=>({resolveTeamCommunicationAuthorization:mocks.teamAccess}));
vi.mock("@/lib/communication/campaign/campaign-sponsor-scope",()=>({campaignNeedsSponsorScope:mocks.sponsorRestricted,hasCampaignSponsorScope:mocks.sponsorAccess}));
vi.mock("@/lib/communication/attachment-service", () => ({
  CommunicationAttachmentServiceError: class extends Error {
    constructor(readonly code: string, message: string) {
      super(message);
    }
  },
}));

import { authorizeCommunicationAttachmentAccess } from "@/lib/communication/attachment-authorization";

const snapshot = (tenant: string[], denied = new Set<string>()) => ({ tenant, denied, platform: [], legacyDomainAdmin: false });
const actor = { tenantId: "club-a", tenantKey: "club-a", actorUserId: "reader", attachmentId: "file" };
const attachment = {
  id: "file",
  tenantId: "club-a",
  storageKey: "synthetic-key",
  sanitizedFilename: "document.pdf",
  contentType: "application/pdf",
  sizeBytes: 10,
  lifecycleStatus: "READY",
  scanStatus: "CLEAN",
  checksumSha256: "synthetic",
  messageLinks: [],
  communicationCenterMessageLinks: [{ messageId: "inbox-message" }],
  platformCommunicationLinks: [],
};

describe("shared attachment authorization scope", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.clubAccess.mockResolvedValue({canView:false,canSend:false});
    mocks.teamAccess.mockResolvedValue({canView:false,canSend:false});
    mocks.sponsorRestricted.mockResolvedValue(false);
    mocks.sponsorAccess.mockResolvedValue(false);
    mocks.membership.mockResolvedValue({ id: "active-membership" });
    mocks.attachment.mockResolvedValue(attachment);
    mocks.permissions.mockResolvedValue({ tenant: ["communication.inbox.view"] });
    mocks.freshPermissions.mockResolvedValue(snapshot(["communication.inbox.view", "sponsoring.view"]));
    mocks.sponsor.mockResolvedValue({ id: "s1" });
  });

  it("checks active tenant membership before loading the attachment", async () => {
    mocks.membership.mockResolvedValueOnce(null);
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.attachment).not.toHaveBeenCalled();
    expect(mocks.inboxMessage).not.toHaveBeenCalled();
  });

  it("constrains all attachment links and uses the actual inbox thread visibility predicate", async () => {
    mocks.inboxMessage.mockResolvedValueOnce({ id: "inbox-message" });
    await expect(authorizeCommunicationAttachmentAccess(actor)).resolves.toMatchObject({ id: "file" });
    expect(mocks.attachment).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "file", tenantId: "club-a" },
      select: expect.objectContaining({
        messageLinks: { where: { tenantId: "club-a" }, select: { messageId: true } },
        communicationCenterMessageLinks: { where: { tenantId: "club-a" }, select: { messageId: true } },
        platformCommunicationLinks: { where: { tenantId: "club-a" }, select: { communicationId: true } },
      }),
    }));
    expect(mocks.inboxMessage).toHaveBeenCalledWith({
      where: {
        id: "inbox-message", tenantId: "club-a",
        conversation: {
          tenantId: "club-a",
          OR: [
            { channel: "EMAIL" },
            { channel: "SCE", participants: { some: { tenantId: "club-a", userId: "reader" } } },
          ],
        },
      },
      select: { id: true },
    });
  });

  it("rejects an invisible parent despite an existing attachment and inbox permission", async () => {
    mocks.inboxMessage.mockResolvedValueOnce(null);
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires an inbox role before looking up an inbox attachment parent", async () => {
    mocks.freshPermissions.mockResolvedValueOnce(snapshot([]));
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.inboxMessage).not.toHaveBeenCalled();
  });

  it("keeps platform access bound to both the conversation tenant and intended user snapshot", async () => {
    mocks.attachment.mockResolvedValueOnce({
      ...attachment,
      communicationCenterMessageLinks: [],
      platformCommunicationLinks: [{ communicationId: "club-post" }],
    });
    mocks.permissions.mockResolvedValue({ tenant: [] });
    mocks.platformMessage.mockResolvedValueOnce({
      createdByUserId: "coordinator",
      status: "PUBLISHED",
      conversation: { contextKind: "ORGANISATION", teamId: null,conversationKind:"ORG_GENERAL",namedThreadSlug:"" },
    });
    mocks.snapshot.mockResolvedValueOnce({ id: "published-recipient" });
    await expect(authorizeCommunicationAttachmentAccess(actor)).resolves.toMatchObject({ id: "file" });
    expect(mocks.platformMessage).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "club-post", tenantId: "club-a", conversation: { tenantId: "club-a" } },
    }));
    expect(mocks.snapshot).toHaveBeenCalledWith(expect.objectContaining({
      where: { communicationId: "club-post", tenantId: "club-a", deliveryUserId: "reader" },
    }));
  });

  it("does not grant broad club/team access to private or sponsor-only platform files",async()=>{
    mocks.attachment.mockResolvedValue({...attachment,communicationCenterMessageLinks:[],platformCommunicationLinks:[{communicationId:"fixture"}]});
    mocks.clubAccess.mockResolvedValue({canView:true,canSend:true});
    const published={createdByUserId:"other",status:"PUBLISHED"};
    mocks.platformMessage.mockResolvedValue({...published,conversation:{contextKind:"ORGANISATION",teamId:null,conversationKind:"DIRECT_THREAD",namedThreadSlug:"private"}});
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({code:"FORBIDDEN"});
    expect(mocks.clubAccess).not.toHaveBeenCalled();
    mocks.platformMessage.mockResolvedValue({...published,conversation:{contextKind:"TEAM",teamId:"unrelated",conversationKind:"TEAM_GENERAL",namedThreadSlug:""}});
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({code:"FORBIDDEN"});
    expect(mocks.teamAccess).toHaveBeenCalledWith(expect.objectContaining({teamId:"unrelated",userId:"reader"}));
    mocks.platformMessage.mockResolvedValue({...published,conversation:{contextKind:"ORGANISATION",teamId:null,conversationKind:"ORG_GENERAL",namedThreadSlug:""}});
    mocks.sponsorRestricted.mockResolvedValue(true);
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({code:"FORBIDDEN"});
    mocks.sponsorAccess.mockResolvedValue(true);
    await expect(authorizeCommunicationAttachmentAccess(actor)).resolves.toMatchObject({id:"file"});
  });

  it("does not grant registration permissions access to sponsor record attachments", async () => {
    mocks.attachment.mockResolvedValueOnce({ ...attachment, messageLinks: [{ messageId: "sponsor-msg" }], communicationCenterMessageLinks: [] });
    mocks.permissions.mockResolvedValue({ tenant: ["registrations.view"] });
    mocks.freshPermissions.mockResolvedValue(snapshot(["registrations.view"]));
    mocks.registrationMessage.mockResolvedValue(null);
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.registrationMessage).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "sponsor-msg", tenantId: "club-a", thread: { tenantId: "club-a", targetType: { in: ["REGISTRATION", "WAITING_LIST_ENTRY"] } } },
    }));
    expect(mocks.sponsor).not.toHaveBeenCalled();
  });

  const batch="record-delivery-"+"a".repeat(64)+"-";
  const upload={recordUploadV1:"c".repeat(64)};
  const inbound={inboundMessageId:"record-inbound-"+"b".repeat(64)};
  const parent={messageId:batch+"00"};
  it("rechecks the full sponsor audience before allowing a clean upload",async()=>{
    const scope={tenantId:"club-a",actorUserId:"creator",targetId:"s1",targetType:"SPONSOR_ORGANISATION"};
    const addresses=["a@example.test","b@example.test"];
    const ingestionMetadata=recordUploadScope(scope,addresses,attachment);
    const rows=addresses.map((address,i)=>({id:batch+"0"+i,threadId:"t",thread:{targetId:"s1"},
      createdByUserId:"creator",direction:"OUTBOUND",status:"SENT",toAddresses:[address]}));
    mocks.attachment.mockResolvedValue({...attachment,ingestionMetadata,sourceType:"UPLOAD",createdByUserId:"creator",
      messageLinks:rows.map(r=>({messageId:r.id})),communicationCenterMessageLinks:[]});
    mocks.parents.mockResolvedValue([...rows].reverse());
    mocks.registrationMessage.mockResolvedValue({thread:{targetId:"s1"}});
    const result=await authorizeCommunicationAttachmentAccess(actor);
    expect(result).not.toHaveProperty("ingestionMetadata");
    expect(mocks.permissions).not.toHaveBeenCalled();
    expect(mocks.freshPermissions).toHaveBeenCalledTimes(1);
    expect(mocks.parents.mock.calls[0][0].where).toMatchObject({tenantId:"club-a",thread:{tenantId:"club-a",tenant:{status:"ACTIVE"}}});
    for(const other of [{toAddresses:["foreign@example.test"]},{createdByUserId:"other"},{thread:{targetId:"s2"}},{threadId:"other"}]){
      mocks.parents.mockResolvedValueOnce([rows[0],{...rows[1],...other}]);
      await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({code:"FORBIDDEN"});
    }
  });
  it("checks one visible parent for 25 attempts and keeps an all-draft batch private",async()=>{
    const addresses=Array.from({length:25},(_,i)=>"s"+i+"@example.test");
    const scope={tenantId:"club-a",actorUserId:"creator",targetId:"s1",targetType:"SPONSOR_ORGANISATION"};
    const rows=addresses.map((address,i)=>({id:batch+String(i).padStart(2,"0"),threadId:"t",thread:{targetId:"s1"},
      createdByUserId:"creator",direction:"OUTBOUND",status:"DRAFT",toAddresses:[address]}));
    mocks.attachment.mockResolvedValue({...attachment,sourceType:"UPLOAD",createdByUserId:"creator",
      ingestionMetadata:recordUploadScope(scope,addresses,attachment),messageLinks:rows.map(r=>({messageId:r.id})),communicationCenterMessageLinks:[]});
    mocks.parents.mockResolvedValue(rows);
    mocks.registrationMessage.mockResolvedValue({thread:{targetId:"s1"}});
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({code:"FORBIDDEN"});
    expect(mocks.sponsor).not.toHaveBeenCalled();
    rows[24]!.status="SENT";
    await authorizeCommunicationAttachmentAccess(actor);
    expect(mocks.registrationMessage).toHaveBeenCalledTimes(1);
    expect(mocks.registrationMessage.mock.calls[0][0].where.id).toBe(batch+"24");
    expect(mocks.freshPermissions).toHaveBeenCalledTimes(1);
    mocks.freshPermissions.mockResolvedValueOnce(snapshot(["communication.inbox.view"]));
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({code:"FORBIDDEN"});
  });
  it("requires the same provider document and received parent",async()=>{
    const providerMessageId="00000000-0000-0000-0000-000000000001", providerAttachmentId="00000000-0000-0000-0000-000000000002";
    const ingestionMetadata={...inbound,provider:"resend",providerMessageId,providerAttachmentId};
    const scope={tenantId:"club-a",threadId:"t",messageId:inbound.inboundMessageId};
    const id=recordInboundAttachmentId(scope,providerMessageId,providerAttachmentId);
    const row={id:scope.messageId,threadId:"t",thread:{targetId:"s1"},direction:"INBOUND",status:"RECEIVED",providerMessageId};
    mocks.attachment.mockResolvedValue({...attachment,id,ingestionMetadata,sourceType:"INBOUND",createdByUserId:null,
      messageLinks:[{messageId:row.id}],communicationCenterMessageLinks:[]});
    mocks.parents.mockResolvedValue([row]);
    mocks.registrationMessage.mockResolvedValue({thread:{targetId:"s1"}});
    expect((await authorizeCommunicationAttachmentAccess({...actor,attachmentId:id})).id).toBe(id);
    mocks.parents.mockResolvedValueOnce([{...row,threadId:"other"}]);
    await expect(authorizeCommunicationAttachmentAccess({...actor,attachmentId:id})).rejects.toMatchObject({code:"FORBIDDEN"});
  });
  it.each([
    {ingestionMetadata:upload,messageLinks:[parent],communicationCenterMessageLinks:[{messageId:"unrelated"}]},
    {ingestionMetadata:upload,messageLinks:[parent],platformCommunicationLinks:[{communicationId:"other"}]},
    {ingestionMetadata:upload,messageLinks:[parent,{messageId:"record-delivery-"+"f".repeat(64)+"-01"}]},
    {ingestionMetadata:upload,messageLinks:[{messageId:"waiting-list"}]},
    {ingestionMetadata:inbound,messageLinks:[{messageId:"record-inbound-"+"e".repeat(64)}]},
    {ingestionMetadata:inbound,messageLinks:[{messageId:inbound.inboundMessageId},parent]},
    {ingestionMetadata:{recordUploadV1:null},messageLinks:[parent]},
  ])("never uses an unrelated access path for a scoped file",async data=>{
    mocks.attachment.mockResolvedValueOnce({...attachment,communicationCenterMessageLinks:[],...data});
    mocks.inboxMessage.mockResolvedValue({id:"unrelated"});
    mocks.permissions.mockResolvedValue({tenant:["registrations.view","communication.inbox.view"]});
    mocks.registrationMessage.mockResolvedValue({id:"waiting-list"});
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({code:"FORBIDDEN"});
    expect(mocks.inboxMessage).not.toHaveBeenCalled();
    expect(mocks.registrationMessage).not.toHaveBeenCalled();
    expect(mocks.platformMessage).not.toHaveBeenCalled();
  });

  it("requires both sponsor and inbox access before a sponsor attachment read", async () => {
    mocks.attachment.mockResolvedValueOnce({ ...attachment, messageLinks: [{ messageId: "sponsor-msg" }], communicationCenterMessageLinks: [] });
    mocks.freshPermissions.mockResolvedValueOnce(snapshot(["communication.inbox.view"]));
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.registrationMessage).not.toHaveBeenCalled();
  });

  it("does not restore sponsor attachment access from a platform-only permission", async () => {
    mocks.attachment.mockResolvedValueOnce({ ...attachment, messageLinks: [{ messageId: "sponsor-msg" }], communicationCenterMessageLinks: [] });
    mocks.freshPermissions.mockResolvedValueOnce({ ...snapshot(["sponsoring.view"]), platform: ["communication.inbox.view"] });
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.registrationMessage).not.toHaveBeenCalled();
  });

  it("allows only a tenant-owned sponsor message and current sponsor target", async () => {
    mocks.attachment.mockResolvedValueOnce({ ...attachment, messageLinks: [{ messageId: "sponsor-msg" }], communicationCenterMessageLinks: [] });
    mocks.registrationMessage.mockResolvedValueOnce({ thread: { targetId: "s1" } });
    await expect(authorizeCommunicationAttachmentAccess(actor)).resolves.toMatchObject({ id: "file" });
    expect(mocks.registrationMessage).toHaveBeenCalledWith({
      where: { id: "sponsor-msg", tenantId: "club-a", thread: { tenantId: "club-a", targetType: "SPONSOR_ORGANISATION" },
        OR: [{ status: { not: "DRAFT" } }, { createdByUserId: "reader" }] },
      select: { thread: { select: { targetId: true } } },
    });
    expect(mocks.sponsor).toHaveBeenCalledWith({ where: { tenantId: "club-a", id: "s1" }, select: { id: true } });
  });

  it.each([["READY","PENDING"],["QUARANTINED","CLEAN"],["READY","FAILED"],["READY","QUARANTINED"]])(
    "never grants a sponsor download for %s / %s", async (lifecycleStatus,scanStatus) => {
      mocks.attachment.mockResolvedValueOnce({ ...attachment, lifecycleStatus, scanStatus,
        messageLinks:[{messageId:"sponsor-msg"}], communicationCenterMessageLinks:[] });
      mocks.registrationMessage.mockResolvedValueOnce({thread:{targetId:"s1"}});
      await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({code:"FORBIDDEN"});
      expect(mocks.sponsor).not.toHaveBeenCalled();
    },
  );

  it("preserves independent legacy registration attachment authorization", async () => {
    mocks.attachment.mockResolvedValueOnce({ ...attachment, scanStatus:"PENDING",
      messageLinks:[{messageId:"registration-msg"}], communicationCenterMessageLinks:[] });
    mocks.permissions.mockResolvedValue({ tenant:["registrations.view"] });
    mocks.registrationMessage.mockResolvedValueOnce({id:"registration-msg"});
    await expect(authorizeCommunicationAttachmentAccess(actor)).resolves.toMatchObject({id:"file"});
    expect(mocks.sponsor).not.toHaveBeenCalled();
  });

  it("refuses sponsor attachment when the scoped target no longer exists", async () => {
    mocks.attachment.mockResolvedValueOnce({ ...attachment, messageLinks: [{ messageId: "sponsor-msg" }], communicationCenterMessageLinks: [] });
    mocks.registrationMessage.mockResolvedValueOnce({ thread: { targetId: "s1" } });
    mocks.sponsor.mockResolvedValueOnce(null);
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

