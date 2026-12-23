import { beforeEach, describe, expect, it, vi } from "vitest";
import { INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { listSponsorContextEmailHistory } from "@/lib/communication/sponsor/sponsor-context-email-history";

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(), permissions: vi.fn(), sponsor: vi.fn(),
  findFirst: vi.fn(), findMany: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    sponsorOrganisation: { findFirst: mocks.sponsor },
    communicationCenterConversation: { findFirst: mocks.findFirst, findMany: mocks.findMany },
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
        messages: expect.objectContaining({ take: 1, where: expect.objectContaining({ tenantId: "club-a" }) }),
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
});
