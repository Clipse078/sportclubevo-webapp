type ReplyRequestDraft = {
  bodyText: string;
  includePersonalSignature: boolean;
  attachmentIds: readonly string[];
  expectedInboundMessageId?: string;
};

export type InboxReplyCheckpoint = { conversationId: string; idempotencyKey: string };

export function inboxReplyCheckpointKey(tenantId: string, userId: string, conversationId: string) {
  return "sce-inbox-reply:v1:" + JSON.stringify([tenantId, userId, conversationId]);
}

export function readInboxReplyCheckpoint(key: string): InboxReplyCheckpoint | null {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
    if (!value || typeof value !== "object" || !("conversationId" in value) || !("idempotencyKey" in value) ||
      typeof value.conversationId !== "string" || !/^[a-zA-Z0-9_-]{1,200}$/.test(value.conversationId) ||
      typeof value.idempotencyKey !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value.idempotencyKey)) return null;
    return { conversationId: value.conversationId, idempotencyKey: value.idempotencyKey };
  } catch {
    return null;
  }
}

export function rememberInboxReplyCheckpoint(key: string, { conversationId, idempotencyKey }: InboxReplyCheckpoint) {
  try {
    // A reload can check delivery without retaining the reply, address, signature, or attachments.
    window.sessionStorage.setItem(key, JSON.stringify({ conversationId, idempotencyKey }));
  } catch {
    // The current in-memory reply still works when browser storage is unavailable.
  }
}

export function clearInboxReplyCheckpoint(key: string, idempotencyKey: string) {
  if (readInboxReplyCheckpoint(key)?.idempotencyKey !== idempotencyKey) return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Best-effort when browser storage is unavailable.
  }
}

export type InboxReplyAttempt = InboxReplyCheckpoint & {
  requestBody: string;
  recipientAddress: string | null;
};

export function createInboxReplyAttempt(
  conversationId: string,
  idempotencyKey: string,
  draft: ReplyRequestDraft,
  recipientAddress: string | null = null,
): InboxReplyAttempt {
  return {
    conversationId,
    idempotencyKey,
    recipientAddress,
    requestBody: JSON.stringify({ ...draft, idempotencyKey }),
  };
}

export type InboxReplyOutcome = "sent" | "failed" | "rejected" | "target-changed" | "audience-changed" | "unconfirmed" | "not-recorded";

export function inboxReplyOutcome(
  responseOk: boolean,
  responseStatus: number,
  payload: unknown,
  previouslyUnconfirmed: boolean,
): InboxReplyOutcome {
  if (typeof payload !== "object" || payload === null) return "unconfirmed";
  if (!responseOk) {
    if (!previouslyUnconfirmed && responseStatus === 400 && "code" in payload) {
      if (payload.code === "REPLY_TARGET_CHANGED") return "target-changed";
      if (payload.code === "REPLY_AUDIENCE_CHANGED") return "audience-changed";
    }
    return !previouslyUnconfirmed && [400, 401, 403].includes(responseStatus) &&
      "error" in payload && typeof payload.error === "string"
      ? "rejected"
      : "unconfirmed";
  }
  if ("status" in payload && payload.status === "NOT_RECORDED") return "not-recorded";
  if (!("messageId" in payload) || typeof payload.messageId !== "string" ||
      !payload.messageId || !("status" in payload)) return "unconfirmed";
  if (payload.status === "SENT") return "sent";
  if (payload.status === "FAILED") {
    return "deliveryError" in payload && payload.deliveryError === "REPLY_TARGET_CHANGED" ? "target-changed" : "failed";
  }
  return "unconfirmed";
}
