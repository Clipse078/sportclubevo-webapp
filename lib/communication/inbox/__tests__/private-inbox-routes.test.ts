import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  auth: vi.fn(), allow: vi.fn(), detail: vi.fn(), list: vi.fn(), status: vi.fn(), reply: vi.fn(), send: vi.fn(), acceptance: false,
}));
vi.mock("@/auth", () => ({ auth: fake.auth }));
vi.mock("@/lib/env", () => ({ getRuntimeEnvironment: () => ({ isAcceptance: fake.acceptance }) }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: async () => ({ id: "fixture-tenant" }) }));
vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: fake.allow }));
vi.mock("@/lib/communication/inbox/conversation-service", () => ({
  getCommunicationCenterConversationDetail: fake.detail, listCommunicationCenterConversations: fake.list,
  listCommunicationCenterMailboxCounts: vi.fn(),
}));
vi.mock("@/lib/communication/inbox/conversation-detail-client-dto", () => ({
  serializeCommunicationCenterConversationDetailForApi: (conversation: unknown) => ({ conversation }),
}));
vi.mock("@/lib/communication/inbox/reply-service", () => ({
  getCommunicationCenterReplyAttemptStatus: fake.status, replyToCommunicationCenterConversation: fake.reply,
}));
vi.mock("@/lib/communication/direct/direct-message-service", () => ({ sendDirectMessage: fake.send }));

import { GET as detail } from "@/app/api/communication/inbox/conversations/[conversationId]/route";
import { GET as list } from "@/app/api/communication/inbox/conversations/route";
import { POST as reply } from "@/app/api/communication/inbox/conversations/[conversationId]/reply/route";
import { POST as send } from "@/app/api/communication/direct/send/route";
import { CommunicationCenterError } from "@/lib/communication/inbox/errors";

const params = { params: Promise.resolve({ conversationId: "fixture-thread" }) };
const url = "https://fixture.example.test/api/communication/inbox/conversations";
const request = (body: string) => new Request(url, { method: "POST", body });

beforeEach(() => {
  vi.resetAllMocks();
  fake.acceptance = false;
  fake.auth.mockResolvedValue({ user: { id: "reader" } });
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
