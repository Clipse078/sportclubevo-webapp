import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  auth: vi.fn(), allow: vi.fn(), workspace: vi.fn(), detail: vi.fn(), list: vi.fn(), counts: vi.fn(), status: vi.fn(), reply: vi.fn(), send: vi.fn(), recipientSearch: vi.fn(), acceptance: false,
  assign: vi.fn(), setStatus: vi.fn(), read: vi.fn(), unread: vi.fn(), star: vi.fn(), archive: vi.fn(), bulkOrg: vi.fn(), bulkUser: vi.fn(), prefsLoad: vi.fn(), prefsSave: vi.fn(), prefsReset: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: fake.auth }));
vi.mock("@/lib/env", () => ({ getRuntimeEnvironment: () => ({ isAcceptance: fake.acceptance }) }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: async () => ({ id: "fixture-tenant", key: "fixture-key" }) }));
vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: fake.allow }));
vi.mock("@/lib/communication/request-workspace-access", () => ({ getRequestCommunicationWorkspaceAccess: fake.workspace }));
vi.mock("@/lib/communication/inbox/conversation-service", () => ({
  getCommunicationCenterConversationDetail: fake.detail, listCommunicationCenterConversations: fake.list,
  listCommunicationCenterMailboxCounts: fake.counts,
  assignCommunicationCenterConversation: fake.assign, setCommunicationCenterConversationStatus: fake.setStatus,
  markCommunicationCenterConversationRead: fake.read,
}));
vi.mock("@/lib/communication/inbox/user-conversation-state-service", () => ({
  markCommunicationCenterConversationUnread: fake.unread, setCommunicationCenterConversationStarred: fake.star,
  bulkApplyCommunicationCenterUserStateAction: fake.bulkUser,
}));
vi.mock("@/lib/communication/inbox/mailbox-organization-service", () => ({
  archiveCommunicationCenterConversation: fake.archive, restoreCommunicationCenterConversationToInbox: vi.fn(),
  trashCommunicationCenterConversation: vi.fn(), restoreCommunicationCenterConversationFromTrash: vi.fn(),
  bulkApplyCommunicationCenterOrganizationAction: fake.bulkOrg,
}));
vi.mock("@/lib/communication/inbox/inbox-workspace-preference-service", () => ({
  loadCommunicationInboxWorkspacePreference: fake.prefsLoad, saveCommunicationInboxWorkspacePreference: fake.prefsSave,
  resetCommunicationInboxWorkspacePreference: fake.prefsReset,
}));
vi.mock("@/lib/communication/inbox/conversation-detail-client-dto", () => ({
  serializeCommunicationCenterConversationDetailForApi: (conversation: unknown) => ({ conversation }),
}));
vi.mock("@/lib/communication/inbox/reply-service", () => ({
  getCommunicationCenterReplyAttemptStatus: fake.status, replyToCommunicationCenterConversation: fake.reply,
}));
vi.mock("@/lib/communication/direct/direct-message-service", () => ({ sendDirectMessage: fake.send }));
vi.mock("@/lib/communication/direct/direct-recipient-search", () => ({ searchDirectMessageRecipients: fake.recipientSearch }));

import { GET as detail } from "@/app/api/communication/inbox/conversations/[conversationId]/route";
import { GET as list } from "@/app/api/communication/inbox/conversations/route";
import { POST as reply } from "@/app/api/communication/inbox/conversations/[conversationId]/reply/route";
import { POST as assign } from "@/app/api/communication/inbox/conversations/[conversationId]/assign/route";
import { POST as setStatus } from "@/app/api/communication/inbox/conversations/[conversationId]/status/route";
import { POST as markRead } from "@/app/api/communication/inbox/conversations/[conversationId]/read/route";
import { POST as star } from "@/app/api/communication/inbox/conversations/[conversationId]/star/route";
import { POST as organize } from "@/app/api/communication/inbox/conversations/[conversationId]/organization/route";
import { POST as bulk } from "@/app/api/communication/inbox/conversations/bulk/route";
import { GET as prefs, PUT as savePrefs, DELETE as resetPrefs } from "@/app/api/communication/inbox/workspace-preferences/route";
import { inboxOperationCapabilities } from "@/lib/communication/inbox/authorization";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { POST as send } from "@/app/api/communication/direct/send/route";
import { GET as recipients } from "@/app/api/communication/direct/recipients/route";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";

function inboxSnapshot(tenant: string[], denied = new Set<string>()) {
  return { access: { inbox: true }, tenantPermissions: tenant, inboxOperations: inboxOperationCapabilities({ tenant, denied }) };
}

const params = { params: Promise.resolve({ conversationId: "fixture-thread" }) };
const url = "https://fixture.example.test/api/communication/inbox/conversations";
const request = (body: string) => new Request(url, { method: "POST", body });

beforeEach(() => {
  vi.resetAllMocks();
  fake.acceptance = false;
  fake.auth.mockResolvedValue({ user: { id: "reader" } });
  fake.allow.mockResolvedValue({ user: { id: "reader" } });
  fake.workspace.mockResolvedValue(inboxSnapshot([P.COMMUNICATION_INBOX_VIEW,P.COMMUNICATION_INBOX_REPLY,P.COMMUNICATION_INBOX_MANAGE]));
  fake.prefsSave.mockResolvedValue({ok:true,preference:{layout:"STANDARD"}});
  fake.counts.mockResolvedValue({INBOX:0});
  fake.bulkUser.mockResolvedValue({updated:1});
  fake.bulkOrg.mockResolvedValue({updated:1});
  fake.detail.mockResolvedValue({ id: "fixture-thread" });
  fake.list.mockResolvedValue({ conversations: [] });
  fake.status.mockResolvedValue({ status: "NOT_RECORDED" });
});

it("blocks the old direct-message POST on STAGE before dispatch", async () => {
  fake.acceptance = true;
  const response = await send(request('{"bodyText":"Fiktiver Text","recipientPersonIds":["fixture-person"]}'));
  expect(response.status).toBe(403);
  expect(fake.allow).toHaveBeenCalledOnce();
  expect(fake.send).not.toHaveBeenCalled();
});

it("keeps list, conversation detail and reply status private and scoped to the current session", async () => {
  const responses = await Promise.all([
    detail(new Request(url), params), list(new NextRequest(url)),
    reply(request(JSON.stringify({ operation: "STATUS", idempotencyKey: "known-key", tenantId: "other" })), params),
  ]);
  for (const response of responses) {
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  }
  expect(fake.detail).toHaveBeenCalledWith({ tenantId: "fixture-tenant", conversationId: "fixture-thread", userId: "reader" });
  expect(fake.status).toHaveBeenCalledWith({
    tenantId: "fixture-tenant", conversationId: "fixture-thread", actorUserId: "reader", idempotencyKey: "known-key",
  });
  expect(fake.reply).not.toHaveBeenCalled();
});

it("returns identical private responses for missing and inaccessible conversations", async () => {
  fake.detail.mockRejectedValueOnce(new CommunicationCenterError("FORBIDDEN", "Private detail"))
    .mockRejectedValueOnce(new CommunicationCenterError("NOT_FOUND", "Another reason"));
  const denied = await detail(new Request(url), params);
  const missing = await detail(new Request(url), params);
  expect(denied.status).toBe(404);
  expect(missing.status).toBe(404);
  expect(denied.headers.get("cache-control")).toBe("private, no-store");
  expect(await denied.json()).toEqual(await missing.json());
});

it("rejects invalid reply bodies, keeps the permission gate, and maps the STAGE send block", async () => {
  for (const body of ["{", "[]", '{"idempotencyKey":42}', '{"idempotencyKey":"id","bodyText":{}}']) {
    expect((await reply(request(body), params)).status).toBe(400);
  }
  expect(fake.reply).not.toHaveBeenCalled();
  fake.allow.mockRejectedValueOnce(new Error("denied-by-authoritative-gate"));
  await expect(reply(request('{"idempotencyKey":"id","bodyText":"Fixture"}'), params))
    .rejects.toThrow("denied-by-authoritative-gate");
  expect(fake.reply).not.toHaveBeenCalled();
  fake.reply.mockRejectedValueOnce(new CommunicationCenterError("OUTBOUND_DISABLED", "Versand auf STAGE gesperrt."));
  const response = await reply(request('{"idempotencyKey":"id","bodyText":"Fixture"}'), params);
  expect(response.status).toBe(403);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

it("does not expose or log unexpected private provider text from detail errors", async () => {
  const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
  fake.detail.mockRejectedValueOnce(new Error("synthetic private narrative"));
  try {
    const response = await detail(new Request(url), params);
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({error:"Die Konversation konnte nicht geladen werden.",code:"INTERNAL"});
    expect(diagnostic).toHaveBeenCalledExactlyOnceWith("[communication/inbox/conversation-detail] unexpected error");
  } finally { diagnostic.mockRestore(); }
});

const body = (value: unknown) => new NextRequest(url, { method: "POST", body: JSON.stringify(value) });
const bulkBody = (action: string) => body({action,conversationIds:["fixture-thread"]});

it.each([null, { access: { inbox: false }, tenantPermissions: [] }, { access: { inbox: true }, tenantPermissions: [] }])(
  "denies disconnected, non-member and platform-only snapshots before all private data access (%j)", async workspace => {
    fake.workspace.mockResolvedValue(workspace);
    const responses = await Promise.all([
      detail(new Request(url), params), list(new NextRequest(url+"?counts=1")),
      reply(request('{"operation":"STATUS","idempotencyKey":"known-key"}'), params),
      assign(body({assignedToUserId:"u2"}), params), setStatus(body({status:"RESOLVED"}), params),
      markRead(body({markAs:"read"}), params), star(body({starred:true}), params),
      organize(body({action:"ARCHIVE"}), params), bulk(bulkBody("MARK_READ")), bulk(bulkBody("ARCHIVE")),
      prefs(), savePrefs(body({layout:"STANDARD"})), resetPrefs(),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    for (const service of [fake.detail,fake.counts,fake.status,fake.reply,fake.assign,fake.setStatus,
      fake.read,fake.star,fake.archive,fake.bulkUser,fake.bulkOrg,fake.prefsLoad,fake.prefsSave,fake.prefsReset]) {
      expect(service).not.toHaveBeenCalled();
    }
    expect(fake.workspace).toHaveBeenCalledWith("reader","fixture-tenant","fixture-key");
});

it("retains reader personal operations but rejects manage and reply direct requests", async () => {
  fake.workspace.mockResolvedValue(inboxSnapshot([P.COMMUNICATION_INBOX_VIEW]));
  const permitted = await Promise.all([markRead(body({markAs:"read"}),params),star(body({starred:true}),params),
    bulk(bulkBody("MARK_READ")),prefs(),savePrefs(body({layout:"STANDARD"})),resetPrefs()]);
  for (const response of permitted) {
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  }
  const denied = await Promise.all([assign(body({assignedToUserId:"u2"}),params),setStatus(body({status:"RESOLVED"}),params),
    organize(body({action:"ARCHIVE"}),params),bulk(bulkBody("ARCHIVE")),reply(request('{"idempotencyKey":"id","bodyText":"Fixture"}'),params)]);
  expect(denied.map(r=>r.status)).toEqual([403,403,403,403,403]);
  for (const service of [fake.assign,fake.setStatus,fake.archive,fake.bulkOrg,fake.reply]) expect(service).not.toHaveBeenCalled();
  expect(fake.read).toHaveBeenCalledWith({tenantId:"fixture-tenant",conversationId:"fixture-thread",userId:"reader"});
  expect(fake.prefsSave).toHaveBeenCalledWith("fixture-tenant","reader",expect.objectContaining({layout:"STANDARD"}));
});

it("validates malformed requests and foreign tenant preferences before writes", async () => {
  for (const input of [assign(body(null),params),assign(body({}),params),assign(body({assignedToUserId:{}}),params),setStatus(body(null),params),
    organize(body([]),params),bulk(body(null)),savePrefs(body([]))]) {
    expect((await input).status).toBe(400);
  }
  expect((await savePrefs(body({layout:"STANDARD",tenantId:"other"}))).status).toBe(403);
  for (const service of [fake.assign,fake.setStatus,fake.archive,fake.bulkOrg,fake.prefsSave]) expect(service).not.toHaveBeenCalled();
});

it("explicit direct-message denial blocks old search and dispatch endpoints even with a route grant", async () => {
  fake.workspace.mockResolvedValue({directMessageScope:"NONE"});
  const searchResponse=await recipients(new NextRequest(url+"?q=fixture"));
  const sendResponse=await send(request('{"bodyText":"Fiktiver Text","recipientPersonIds":["fixture-person"]}'));
  for (const response of [searchResponse, sendResponse]) {
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  }
  expect(fake.send).not.toHaveBeenCalled();
  expect(fake.recipientSearch).not.toHaveBeenCalled();
});


it("an explicit reply or manage denial defeats independent legacy route grants", async () => {
  fake.workspace.mockResolvedValue(inboxSnapshot([P.USERS_MANAGE_MEMBERSHIPS],
    new Set([P.COMMUNICATION_INBOX_REPLY, P.COMMUNICATION_INBOX_MANAGE])));
  const blocked = await Promise.all([
    reply(request('{"idempotencyKey":"key","bodyText":"Fixture"}'), params),
    reply(request('{"operation":"STATUS","idempotencyKey":"key"}'), params),
    bulk(bulkBody("ARCHIVE")), assign(body({assignedToUserId:"reader"}), params),
  ]);
  expect(blocked.map(response => response.status)).toEqual([403,403,403,403]);
  expect(fake.status).not.toHaveBeenCalled();
  expect(fake.reply).not.toHaveBeenCalled();
  expect(fake.bulkOrg).not.toHaveBeenCalled();
  expect(fake.assign).not.toHaveBeenCalled();
  expect((await markRead(body({markAs:"read"}), params)).status).toBe(200);
});

it("turns a reply-status service revocation into a private forbidden response", async () => {
  fake.status.mockRejectedValueOnce(new CommunicationCenterError("FORBIDDEN","Private fixture"));
  const response = await reply(request('{"operation":"STATUS","idempotencyKey":"key"}'), params);
  expect(response.status).toBe(403);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ error:"Nicht autorisiert." });
});


it("requires explicit unassignment and maps transaction conflicts privately", async () => {
  expect((await assign(body({assignedToUserId:null}),params)).status).toBe(200);
  expect(fake.assign).toHaveBeenCalledWith(expect.objectContaining({assignedToUserId:null}));
  fake.assign.mockRejectedValueOnce(new CommunicationCenterError("CONFLICT","Fixture"));
  const conflict = await assign(body({assignedToUserId:"u2"}),params);
  expect(conflict.status).toBe(409);
  expect(conflict.headers.get("cache-control")).toBe("private, no-store");
  fake.setStatus.mockRejectedValueOnce(new CommunicationCenterError("FORBIDDEN","Fixture"));
  expect((await setStatus(body({status:"RESOLVED"}),params)).status).toBe(403);
});
