import { beforeEach, describe, expect, it, vi } from "vitest";
import { INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { getSponsorContextEmailThread, listSponsorContextEmailHistory } from "@/lib/communication/sponsor/sponsor-context-email-history";

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(), permissions: vi.fn(), sponsor: vi.fn(),
  findFirst: vi.fn(), findMany: vi.fn(), messageFirst: vi.fn(), messageMany: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    sponsorOrganisation: { findFirst: mocks.sponsor },
    communicationCenterConversation: { findFirst: mocks.findFirst, findMany: mocks.findMany },
    communicationCenterMessage: { findFirst: mocks.messageFirst, findMany: mocks.messageMany },
  },
}));
vi.mock("@/lib/sponsoring/sponsor-authorization", () => ({
  requireSponsorAudienceSelect: mocks.authorize,
}));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: mocks.permissions,
}));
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
    mocks.authorize.mockResolvedValue({ canSelectSponsorAudience: true, canManageSponsorData: false });
    mocks.permissions.mockResolvedValue({ tenant: [INBOX_VIEW_PERMISSIONS[0]], platform: [] });
    mocks.sponsor.mockResolvedValue({ id: "sponsor-a" });
    mocks.findFirst.mockResolvedValue(null);
    mocks.findMany.mockResolvedValue([]);
    mocks.messageFirst.mockResolvedValue(null);
    mocks.messageMany.mockResolvedValue([]);
  });

  it("requires sponsor access before any history/permission lookup", async () => {
    mocks.authorize.mockRejectedValueOnce(new Error("SPONSOR_AUDIENCE_SELECT_DENIED"));
    await expect(listSponsorContextEmailHistory(actor)).rejects.toThrow("SPONSOR_AUDIENCE_SELECT_DENIED");
    expect(mocks.permissions).not.toHaveBeenCalled();
    expect(mocks.sponsor).not.toHaveBeenCalled();
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("does not grant shared inbox access through sponsor rights alone", async () => {
    mocks.permissions.mockResolvedValueOnce({ tenant: [], platform: [] });
    await expect(listSponsorContextEmailHistory(actor)).rejects.toMatchObject({ code: "TENANT_FORBIDDEN" });
    expect(mocks.sponsor).not.toHaveBeenCalled();
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("rejects another tenant or missing sponsor before history queries", async () => {
    mocks.sponsor.mockResolvedValueOnce(null);
    await expect(listSponsorContextEmailHistory(actor)).rejects.toMatchObject({ code: "TARGET_NOT_FOUND" });
    expect(mocks.sponsor).toHaveBeenCalledWith({ where: { tenantId: "club-a", id: "sponsor-a" }, select: { id: true } });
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
