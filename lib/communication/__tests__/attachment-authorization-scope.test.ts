import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  membership: vi.fn(),
  attachment: vi.fn(),
  inboxMessage: vi.fn(),
  registrationMessage: vi.fn(),
  platformMessage: vi.fn(),
  snapshot: vi.fn(),
  permissions: vi.fn(),
  requestPermissions: vi.fn(),
  sponsorAuth: vi.fn(),
  sponsor: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    tenantMembership: { findFirst: mocks.membership },
    communicationAttachment: { findFirst: mocks.attachment },
    communicationCenterMessage: { findFirst: mocks.inboxMessage },
    communicationMessage: { findFirst: mocks.registrationMessage },
    sponsorOrganisation: { findFirst: mocks.sponsor },
    platformCommunication: { findFirst: mocks.platformMessage },
    platformCommunicationRecipientSnapshot: { findFirst: mocks.snapshot },
  },
}));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({ getRequestEffectivePermissions: mocks.requestPermissions }));
vi.mock("@/lib/sponsoring/sponsor-authorization", () => ({ resolveSponsorAudienceAuthorization: mocks.sponsorAuth }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  createEffectivePermissionResolver: () => ({ getEffectivePermissions: mocks.permissions }),
}));
vi.mock("@/lib/teams/team-document-auth", () => ({
  isPlatformSuperAdmin: async () => false,
  isTenantClubAdmin: async () => false,
}));
vi.mock("@/lib/communication/attachment-service", () => ({
  CommunicationAttachmentServiceError: class extends Error {
    constructor(readonly code: string, message: string) {
      super(message);
    }
  },
}));

import { authorizeCommunicationAttachmentAccess } from "@/lib/communication/attachment-authorization";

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
    mocks.membership.mockResolvedValue({ id: "active-membership" });
    mocks.attachment.mockResolvedValue(attachment);
    mocks.permissions.mockResolvedValue({ tenant: ["communication.inbox.view"] });
    mocks.requestPermissions.mockResolvedValue({ tenant: ["communication.inbox.view"], platform: [] });
    mocks.sponsorAuth.mockResolvedValue({ canViewSponsorData: true });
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
    mocks.permissions.mockResolvedValueOnce({ tenant: [] });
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
      conversation: { contextKind: "ORGANISATION", teamId: null },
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

  it("does not grant registration permissions access to sponsor record attachments", async () => {
    mocks.attachment.mockResolvedValueOnce({ ...attachment, messageLinks: [{ messageId: "sponsor-msg" }], communicationCenterMessageLinks: [] });
    mocks.permissions.mockResolvedValue({ tenant: ["registrations.view"] });
    mocks.requestPermissions.mockResolvedValue({ tenant: [], platform: [] });
    mocks.registrationMessage.mockResolvedValue(null);
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.registrationMessage).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "sponsor-msg", tenantId: "club-a", thread: { tenantId: "club-a", targetType: { in: ["REGISTRATION", "WAITING_LIST_ENTRY"] } } },
    }));
    expect(mocks.sponsorAuth).not.toHaveBeenCalled();
  });

  it("requires both sponsor and inbox access before a sponsor attachment read", async () => {
    mocks.attachment.mockResolvedValueOnce({ ...attachment, messageLinks: [{ messageId: "sponsor-msg" }], communicationCenterMessageLinks: [] });
    mocks.sponsorAuth.mockResolvedValueOnce({ canViewSponsorData: false });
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
    expect(mocks.sponsorAuth).not.toHaveBeenCalled();
  });

  it("refuses sponsor attachment when the scoped target no longer exists", async () => {
    mocks.attachment.mockResolvedValueOnce({ ...attachment, messageLinks: [{ messageId: "sponsor-msg" }], communicationCenterMessageLinks: [] });
    mocks.registrationMessage.mockResolvedValueOnce({ thread: { targetId: "s1" } });
    mocks.sponsor.mockResolvedValueOnce(null);
    await expect(authorizeCommunicationAttachmentAccess(actor)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

