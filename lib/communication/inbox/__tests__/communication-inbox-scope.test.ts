import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assignCommunicationCenterConversation,
  setCommunicationCenterConversationStatus,
  getCommunicationCenterConversationDetail,
  listCommunicationCenterConversations,
  listCommunicationCenterMailboxCounts,
  markCommunicationCenterConversationRead,
} from "@/lib/communication/inbox/conversation-service";
import {
  archiveCommunicationCenterConversation, restoreCommunicationCenterConversationToInbox,
  trashCommunicationCenterConversation, restoreCommunicationCenterConversationFromTrash,
  bulkApplyCommunicationCenterOrganizationAction,
} from "@/lib/communication/inbox/mailbox-organization-service";
import {
  bulkApplyCommunicationCenterUserStateAction,
  markCommunicationCenterConversationUnread,
  setCommunicationCenterConversationStarred,
} from "@/lib/communication/inbox/user-conversation-state-service";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findFirst: vi.fn(),
  count: vi.fn(),
  upsert: vi.fn(),
  update: vi.fn(),
  transaction: vi.fn(),
  audit: vi.fn(),
  membership: vi.fn(), liveOperations: vi.fn(), durableAudit: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    communicationCenterConversation: {
      findMany: mocks.findMany,
      findFirst: mocks.findFirst,
      count: mocks.count,
      update: mocks.update,
    },
    communicationCenterConversationReadState: { upsert: mocks.upsert },
    tenantMembership: { findFirst: mocks.membership },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/lib/communication/inbox/inbox-audit", () => ({
  recordCommunicationCenterAudit: mocks.audit,
}));

vi.mock("@/lib/communication/inbox/reply-permission", () => ({ readLiveInboxOperations: mocks.liveOperations }));
vi.mock("@/lib/audit/log-action", () => ({
  requestAuditIdentity: async (input: {actorUserId:string;tenantId:string}) => ({actorUserId:input.actorUserId,tenantId:input.tenantId}),
  writeAuditRecord: mocks.durableAudit,
}));
const actor = { tenantId: "club-a", userId: "staff-a" };
const visible = {
  tenantId: "club-a",
  OR: [
    { channel: "EMAIL" },
    { channel: "SCE", participants: { some: { tenantId: "club-a", userId: "staff-a" } } },
  ],
};
const older = new Date("2026-12-21T12:00:00Z");
const newer = new Date("2026-12-22T12:00:00Z");
const row = (id: string, lastMessageAt: Date) => ({
  id, lastMessageAt, subject: "Fixture",
  messages: [], readStates: [], assignedToUser: null,
  matchedPerson: null, matchedSponsorContact: null,
});

describe("shared communication inbox scope", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.findMany.mockResolvedValue([]);
    mocks.findFirst.mockResolvedValue(null);
    mocks.transaction.mockImplementation(async (fn) => fn({ communicationCenterConversation: { update: mocks.update, findFirst: mocks.findFirst } }));
    mocks.liveOperations.mockResolvedValue({canManage:true,canView:true});
  });

  it("continues by activity time and then ID, not ID alone", async () => {
    mocks.findMany.mockResolvedValueOnce([
      row("a", newer),
      row("z", older),
    ]);
    const first = await listCommunicationCenterConversations({ ...actor, filter: "ALL", limit: 1 });
    expect(first.items.map((item) => item.id)).toEqual(["a"]);
    expect(first.nextCursor).toBe("a");
    mocks.findFirst.mockResolvedValueOnce({ id: "a", lastMessageAt: newer });
    mocks.findMany.mockResolvedValueOnce([row("z", older)]);
    const next = await listCommunicationCenterConversations({
      ...actor, filter: "ALL", cursor: first.nextCursor!, limit: 1,
    });
    expect(mocks.findFirst).toHaveBeenCalledWith({
      where: { ...visible, id: "a" },
      select: { id: true, lastMessageAt: true },
    });
    expect(mocks.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: {
        ...visible, mailboxOrganization: "INBOX",
        AND: [{ OR: [
          { lastMessageAt: { lt: newer } },
          { lastMessageAt: newer, id: { lt: "a" } },
        ] }],
      },
      orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
      take: 2,
    }));
    expect(next.items.map((item) => item.id)).toEqual(["z"]);
    expect(next.nextCursor).toBeNull();
  });

  it("preserves both unread and starred filters with the equal-time ID tie breaker", async () => {
    mocks.findFirst.mockResolvedValueOnce({ id: "same-time-b", lastMessageAt: newer });
    await listCommunicationCenterConversations({
      ...actor, mailbox: "STARRED", filter: "UNREAD", search: " fixture ", cursor: "same-time-b",
    });
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        ...visible,
        mailboxOrganization: { not: "TRASHED" },
        searchText: { contains: "fixture", mode: "insensitive" },
        AND: [
          { readStates: { some: { userId: actor.userId, starredAt: { not: null } } } },
          { readStates: { none: { userId: actor.userId, readAt: { not: null } } } },
          { OR: [{ lastMessageAt: { lt: newer } }, { lastMessageAt: newer, id: { lt: "same-time-b" } }] },
        ],
      },
    }));
  });

  it.each(["foreign-tenant", "private-other-user", "missing"])(
    "fails closed for an invisible anchor (%s)", async (cursor) => {
      const result = await listCommunicationCenterConversations({ ...actor, filter: "ALL", cursor });
      expect(mocks.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: { ...visible, id: cursor },
      }));
      expect(mocks.findMany).not.toHaveBeenCalled();
      expect(result).toEqual({ items: [], nextCursor: null });
    },
  );

  it("counts exactly the same authorization scope in every mailbox", async () => {
    mocks.count.mockResolvedValueOnce(8).mockResolvedValueOnce(4)
      .mockResolvedValueOnce(2).mockResolvedValueOnce(3);
    expect(await listCommunicationCenterMailboxCounts(actor)).toEqual({
      INBOX: 8, ARCHIVE: 4, TRASH: 2, STARRED: 3,
    });
    expect(mocks.count.mock.calls.map(([args]) => args.where)).toEqual([
      { ...visible, mailboxOrganization: "INBOX" },
      { ...visible, mailboxOrganization: "ARCHIVED" },
      { ...visible, mailboxOrganization: "TRASHED" },
      {
        ...visible, mailboxOrganization: { not: "TRASHED" },
        readStates: { some: { userId: actor.userId, starredAt: { not: null } } },
      },
    ]);
  });

  it("uses the same boundary for detail and every personal-state mutation", async () => {
    const target = { ...actor, conversationId: "private" };
    for (const run of [
      () => getCommunicationCenterConversationDetail(target),
      () => markCommunicationCenterConversationRead(target),
      () => markCommunicationCenterConversationUnread(target),
      () => setCommunicationCenterConversationStarred({ ...target, starred: true }),
    ]) {
      await expect(run()).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(mocks.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
        where: { ...visible, id: "private" },
      }));
    }
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("does not mutate invisible records in a batch personal-state selection", async () => {
    expect(await bulkApplyCommunicationCenterUserStateAction({
      ...actor, conversationIds: ["foreign", "private", "private"], action: "MARK_READ",
    })).toEqual({ updatedCount: 0, requestedCount: 2 });
    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { ...visible, id: { in: ["foreign", "private"] } },
      select: { id: true },
    });
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("rejects hidden conversations for every individual shared-state mutation", async () => {
    const target = { tenantId: actor.tenantId, actorUserId: actor.userId, conversationId: "hidden" };
    for (const run of [
      () => assignCommunicationCenterConversation({ ...target, assignedToUserId: null }),
      () => setCommunicationCenterConversationStatus({ ...target, status: "RESOLVED" }),
      () => archiveCommunicationCenterConversation(target),
      () => restoreCommunicationCenterConversationToInbox(target),
      () => trashCommunicationCenterConversation(target),
      () => restoreCommunicationCenterConversationFromTrash(target),
    ]) {
      await expect(run()).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(mocks.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
        where: { ...visible, id: "hidden" },
      }));
    }
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("requires active assignee membership and an already visible record before assignment", async () => {
    const target = { tenantId: actor.tenantId, actorUserId: actor.userId,
      conversationId: "private", assignedToUserId: "staff-b" };
    mocks.findFirst.mockResolvedValueOnce({ id: target.conversationId, mailboxOrganization: "INBOX" });
    mocks.liveOperations.mockResolvedValueOnce({canManage:true,canView:true}).mockResolvedValueOnce(null);
    await expect(assignCommunicationCenterConversation(target)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.liveOperations).toHaveBeenLastCalledWith(actor.tenantId, "staff-b", expect.anything());
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), {isolationLevel:"Serializable"});
    expect(mocks.update).not.toHaveBeenCalled();
    mocks.findFirst.mockResolvedValueOnce({ id: target.conversationId, mailboxOrganization: "INBOX" }).mockResolvedValueOnce(null);
    await expect(assignCommunicationCenterConversation(target)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.findFirst).toHaveBeenLastCalledWith({
      where: { tenantId: actor.tenantId, id: target.conversationId,
        OR: [{ channel: "EMAIL" }, { channel: "SCE", participants: { some: { tenantId: actor.tenantId, userId: "staff-b" } } }] },
      select: { id: true },
    });
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
    mocks.findFirst.mockResolvedValueOnce({ id: target.conversationId, mailboxOrganization: "INBOX" }).mockResolvedValueOnce({ id: target.conversationId });
    await assignCommunicationCenterConversation(target);
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.durableAudit).toHaveBeenCalledTimes(1);
    expect(mocks.durableAudit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      tenantId: actor.tenantId, actorUserId:actor.userId, entityId:target.conversationId,
      afterJson:{assignedToUserId:"staff-b"},
    }));
  });

  it("rejects an effective read-only actor before obtaining conversation details",async()=>{
    mocks.liveOperations.mockResolvedValueOnce({canView:true,canManage:false});
    const target={tenantId:actor.tenantId,actorUserId:actor.userId,conversationId:"private",assignedToUserId:"staff-b"};
    await expect(assignCommunicationCenterConversation(target)).rejects.toMatchObject({code:"FORBIDDEN"});
    expect(mocks.findFirst).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.durableAudit).not.toHaveBeenCalled();
  });

  it("maps serializable conflict and does not automatically repeat the mutation",async()=>{
    mocks.transaction.mockRejectedValueOnce({code:"P2034"});
    await expect(assignCommunicationCenterConversation({tenantId:actor.tenantId,actorUserId:actor.userId,conversationId:"private",assignedToUserId:null})).rejects.toMatchObject({code:"CONFLICT"});
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.durableAudit).not.toHaveBeenCalled();
  });

  it("counts and audits only visible records actually archived, not already archived or trashed rows", async () => {
    mocks.findMany.mockResolvedValueOnce([
      { id: "open", mailboxOrganization: "INBOX" },
      { id: "archived", mailboxOrganization: "ARCHIVED" },
      { id: "trashed", mailboxOrganization: "TRASHED" },
    ]);
    expect(await bulkApplyCommunicationCenterOrganizationAction({
      tenantId: actor.tenantId, actorUserId: actor.userId,
      conversationIds: ["open", "archived", "trashed", "private"], action: "ARCHIVE",
    })).toEqual({ updatedCount: 1, requestedCount: 4 });
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { ...visible, id: { in: ["open", "archived", "trashed", "private"] } },
    }));
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { ...visible, id: "open", mailboxOrganization: "INBOX" },
    }));
    expect(mocks.audit).toHaveBeenCalledTimes(1);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ targetId: "open" }));
  });
});
