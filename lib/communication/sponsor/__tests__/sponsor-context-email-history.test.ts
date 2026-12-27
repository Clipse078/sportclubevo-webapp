import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { INBOX_VIEW_PERMISSIONS, INBOX_REPLY_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { getSponsorContextEmailThread, listSponsorContextEmailHistory, loadSponsorCommunicationWorkspace } from "@/lib/communication/sponsor/sponsor-context-email-history";

const mocks = vi.hoisted(() => ({
  permissions: vi.fn(), sponsor: vi.fn(),
  findFirst: vi.fn(), findMany: vi.fn(), messageFirst: vi.fn(), messageMany: vi.fn(), nativeFirst: vi.fn(), nativeMany: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    sponsorOrganisation: { findFirst: mocks.sponsor },
    communicationCenterConversation: { findFirst: mocks.findFirst, findMany: mocks.findMany },
    communicationCenterMessage: { findFirst: mocks.messageFirst, findMany: mocks.messageMany },
    communicationMessage: { findFirst: mocks.nativeFirst, findMany: mocks.nativeMany },
  },
}));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  readFreshRecordSources: mocks.permissions,
}));
const snapshot = (tenant: string[], denied = new Set<string>()) => ({tenant,denied,platform:[],legacyDomainAdmin:false});
const actor = { tenantId: "club-a", tenantKey: "a", userId: "staff-a", sponsorOrganisationId: "sponsor-a" };
const scope = {
  tenantId: "club-a", channel: "EMAIL", mailboxId: { not: null },
  mailbox: { is: { tenantId: "club-a" } },
  mailboxOrganization: { not: "TRASHED" },
  contextLinks: {
    some: { tenantId: "club-a", contextKind: "SPONSOR_ORGANISATION", contextId: "sponsor-a" },
    none: { OR: [
      { tenantId: { not: "club-a" } },
      { contextKind: "SPONSOR_ORGANISATION", contextId: { not: "sponsor-a" } },
    ] },
  },
};
describe("shared contextual history: sponsor access adapter", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.permissions.mockResolvedValue(snapshot([P.SPONSORING_VIEW,INBOX_VIEW_PERMISSIONS[0]]));
    mocks.sponsor.mockResolvedValue({ id: "sponsor-a", status:"ACTIVE" });
    mocks.findFirst.mockResolvedValue(null);
    mocks.findMany.mockResolvedValue([]);
    mocks.messageFirst.mockResolvedValue(null);
    mocks.messageMany.mockResolvedValue([]);
    mocks.nativeFirst.mockResolvedValue(null);
    mocks.nativeMany.mockResolvedValue([]);
  });

  it("requires sponsor access in the fresh snapshot before any history query", async () => {
    mocks.permissions.mockResolvedValueOnce(snapshot([INBOX_VIEW_PERMISSIONS[0]]));
    await expect(listSponsorContextEmailHistory(actor)).rejects.toThrow("SPONSOR_AUDIENCE_SELECT_DENIED");
    expect(mocks.permissions).toHaveBeenCalledExactlyOnceWith(expect.anything(),{tenantId:actor.tenantId,tenantKey:actor.tenantKey,userId:actor.userId});
    expect(mocks.sponsor).not.toHaveBeenCalled();
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("does not grant shared inbox access through sponsor rights alone", async () => {
    mocks.permissions.mockResolvedValueOnce(snapshot([P.SPONSORING_VIEW]));
    await expect(listSponsorContextEmailHistory(actor)).rejects.toMatchObject({ code: "TENANT_FORBIDDEN" });
    expect(mocks.sponsor).not.toHaveBeenCalled();
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("rejects another tenant or missing sponsor before history queries", async () => {
    mocks.sponsor.mockResolvedValueOnce(null);
    await expect(listSponsorContextEmailHistory(actor)).rejects.toMatchObject({ code: "TARGET_NOT_FOUND" });
    expect(mocks.sponsor).toHaveBeenCalledWith({ where: { tenantId: "club-a", id: "sponsor-a" }, select: { id: true, status: true } });
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("reads only the shared mailbox explicit sponsor link; no address matching, trash or mixed sponsor threads", async () => {
    const result = await listSponsorContextEmailHistory(actor);
    expect(result).toEqual({ items: [], nextCursor: null });
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: scope, orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }], take: 21,
      select: expect.objectContaining({
        messages: expect.objectContaining({ take: 1, where: expect.objectContaining({ tenantId: "club-a" }), select: expect.objectContaining({ _count: { select: { attachmentLinks: { where: { tenantId: "club-a", attachment: { is: { tenantId: "club-a" } } } } } } }) }),
      }),
    }));
    expect(mocks.findMany.mock.calls[0][0].select).not.toHaveProperty("bodyHtmlSanitized");
  });
  it("rejects an invisible, trashed, other sponsor or foreign cursor before listing", async () => {
    expect(await listSponsorContextEmailHistory({ ...actor, cursor: "hidden" })).toEqual({ items: [], nextCursor: null });
    expect(mocks.findFirst).toHaveBeenCalledWith({
      where: { ...scope, id: "hidden" }, select: { id: true, lastMessageAt: true },
    });
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("does not project latest message metadata if legacy mailbox identity differs", async () => {
    mocks.findMany.mockResolvedValueOnce([{ id: "m", mailboxId: "mailbox-a", messages: [{ mailboxId: "mailbox-b", fromAddress: "other@example.com" }] }]);
    const result = await listSponsorContextEmailHistory(actor);
    expect(result.items[0]).toEqual({ id: "m", latestMessage: null });
  });
  it("bounds history and continues by activity + stable ID", async () => {
    const at = new Date("2026-12-23T12:00:00Z");
    mocks.findMany.mockResolvedValueOnce(Array.from({ length: 21 }, (_, i) => ({ id: String(i), lastMessageAt: at, mailboxId: "mb-a", messages: [] })));
    const first = await listSponsorContextEmailHistory(actor);
    expect(first.items).toHaveLength(20);
    expect(first.nextCursor).toBe("19");
    mocks.findFirst.mockResolvedValueOnce({ id: "19", lastMessageAt: at });
    await listSponsorContextEmailHistory({ ...actor, cursor: first.nextCursor! });
    expect(mocks.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { ...scope, OR: [{ lastMessageAt: { lt: at } }, { lastMessageAt: at, id: { lt: "19" } }] },
    }));
  });

  it("does not read a thread or attachments for an unlinked or other sponsor conversation ID", async () => {
    expect(await getSponsorContextEmailThread({ ...actor, conversationId: "unlinked" })).toBeNull();
    expect(mocks.findFirst).toHaveBeenCalledWith({ where: { ...scope, id: "unlinked" }, select: { id: true, subject: true, status: true, mailboxId: true } });
    expect(mocks.messageMany).not.toHaveBeenCalled();
  });
  it("rejects an earlier-page cursor from a different thread before reading messages", async () => {
    mocks.findFirst.mockResolvedValueOnce({ id: "thread-a", mailboxId: "mailbox-a" });
    expect(await getSponsorContextEmailThread({ ...actor, conversationId: "thread-a", beforeMessageId: "foreign" })).toBeNull();
    expect(mocks.messageFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenantId: "club-a", conversationId: "thread-a", mailboxId: "mailbox-a", direction: { in: ["INBOUND","OUTBOUND"] }, conversation: { is: scope }, id: "foreign" },
    }));
    expect(mocks.messageMany).not.toHaveBeenCalled();
  });
  it("returns the bounded, chronological shared message DTO and only same-tenant attachment links", async () => {
    const date = new Date("2026-12-23T12:00:00Z");
    mocks.findFirst.mockResolvedValueOnce({ id: "thread-a", mailboxId: "mailbox-a", subject: "Example", status: "OPEN" });
    mocks.messageMany.mockResolvedValueOnce(Array.from({ length: 21 }, (_, i) => ({
      id: "m" + i, direction: "INBOUND", status: "RECEIVED", fromAddress: "person@example.com",
      fromDisplayName: null, toAddresses: ["club@example.com"], subject: "Example",
      bodyText: "Fixture", receivedAt: date, sentAt: null, bodyHtmlSanitized: null,
      deliveryError: null, attachmentLinks: [{ attachment: { id: "attach", sanitizedFilename: "contract.pdf", contentType: "application/pdf", sizeBytes: 100, lifecycleStatus: "READY", scanStatus: "CLEAN", storageKey: "private/key" } }],
    })));
    const result = await getSponsorContextEmailThread({ ...actor, conversationId: "thread-a" });
    expect(result?.messages).toHaveLength(20);
    expect(result?.messages[0]?.id).toBe("m19");
    expect(result?.messages.at(-1)?.id).toBe("m0");
    expect(result?.beforeMessageId).toBe("m19");
    expect(result?.messages[0]?.attachments[0]).toMatchObject({ id: "attach", filename: "contract.pdf", downloadAvailable: true });
    expect(JSON.stringify(result)).not.toContain("private/key");
    expect(mocks.messageMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenantId: "club-a", conversationId: "thread-a", mailboxId: "mailbox-a", direction: { in: ["INBOUND","OUTBOUND"] }, conversation: { is: scope } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 21,
      include: { attachmentLinks: { where: { tenantId: "club-a", attachment: { is: { tenantId: "club-a" } } }, orderBy: { sortOrder: "asc" }, include: { attachment: true } } },
    }));
  });
});

describe("record-native sponsor workspace", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.permissions.mockResolvedValue(snapshot([P.SPONSORING_VIEW,INBOX_VIEW_PERMISSIONS[0]]));
    mocks.sponsor.mockResolvedValue({ id: "sponsor-a", status:"ACTIVE" });
    mocks.findMany.mockResolvedValue([]);
    mocks.nativeMany.mockResolvedValue([]);
  });

  it("uses one authorization before both histories for an authorized reader", async () => {
    expect(await loadSponsorCommunicationWorkspace(actor)).toEqual({
      canReviewMessage:false, record: { messages: [], beforeMessageId: null, invalidCursor: false, revision: expect.stringMatching(/^t-[a-f0-9]{64}$/) },
      legacy: { thread: null, history: { items: [], nextCursor: null } },
    });
    expect(mocks.permissions).toHaveBeenCalledTimes(1);
    expect(mocks.sponsor).toHaveBeenCalledTimes(1);
    expect(mocks.nativeMany.mock.calls[0]![0].where.thread).toEqual({ tenantId: "club-a", targetType: "SPONSOR_ORGANISATION", targetId: "sponsor-a" });
    expect(mocks.findMany).toHaveBeenCalledTimes(1);
  });

  it("offers draft review only to an active sponsor manager with reply authority", async () => {
    mocks.permissions.mockResolvedValue(snapshot([P.SPONSORING_MANAGE,INBOX_REPLY_PERMISSIONS[0]]));
    expect(await loadSponsorCommunicationWorkspace(actor)).toMatchObject({canReviewMessage:true});
    mocks.sponsor.mockResolvedValueOnce({id:"sponsor-a",status:"INACTIVE"});
    expect(await loadSponsorCommunicationWorkspace(actor)).toMatchObject({canReviewMessage:false});
    mocks.permissions.mockResolvedValueOnce(snapshot([P.SPONSORING_MANAGE,INBOX_VIEW_PERMISSIONS[0]]));
    expect(await loadSponsorCommunicationWorkspace(actor)).toMatchObject({canReviewMessage:false});
    mocks.permissions.mockResolvedValueOnce(snapshot([P.SPONSORING_MANAGE,P.USERS_MANAGE_MEMBERSHIPS],new Set([P.COMMUNICATION_INBOX_REPLY])));
    expect(await loadSponsorCommunicationWorkspace(actor)).toMatchObject({canReviewMessage:false});
  });
  it("never loads either history for sponsor-only or inbox-only access", async () => {
    mocks.permissions.mockResolvedValueOnce(snapshot([P.SPONSORING_VIEW]));
    await expect(loadSponsorCommunicationWorkspace(actor)).rejects.toMatchObject({code: "TENANT_FORBIDDEN"});
    mocks.permissions.mockResolvedValueOnce(snapshot([INBOX_VIEW_PERMISSIONS[0]]));
    await expect(loadSponsorCommunicationWorkspace(actor)).rejects.toThrow("SPONSOR_AUDIENCE_SELECT_DENIED");
    expect(mocks.nativeMany).not.toHaveBeenCalled();
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("preserves the record timeline when legacy history fails", async () => {
    mocks.findMany.mockRejectedValueOnce(new Error("legacy unavailable"));
    expect(await loadSponsorCommunicationWorkspace(actor)).toEqual({
      canReviewMessage:false, record: { messages: [], beforeMessageId: null, invalidCursor: false, revision: expect.stringMatching(/^t-[a-f0-9]{64}$/) }, legacy: null,
    });
  });

  it("marks native history unavailable separately from genuine empty legacy history", async () => {
    mocks.nativeMany.mockRejectedValueOnce(new Error("native unavailable"));
    expect(await loadSponsorCommunicationWorkspace(actor)).toEqual({
      canReviewMessage:false, record: null, legacy: { thread: null, history: {items: [], nextCursor: null} },
    });
  });
});

