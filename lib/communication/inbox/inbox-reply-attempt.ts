type ReplyRequestDraft = {
  bodyText: string;
  includePersonalSignature: boolean;
  attachmentIds: readonly string[];
  expectedInboundMessageId?: string;
};

export type InboxReplyAttempt = {
  conversationId: string;
  requestBody: string;
};

export function createInboxReplyAttempt(
  conversationId: string,
  idempotencyKey: string,
  draft: ReplyRequestDraft,
): InboxReplyAttempt {
  return {
    conversationId,
    requestBody: JSON.stringify({ ...draft, idempotencyKey }),
  };
}

export type InboxReplyOutcome = "sent" | "failed" | "rejected" | "target-changed" | "unconfirmed";

export function inboxReplyOutcome(
  responseOk: boolean,
  responseStatus: number,
  payload: unknown,
  previouslyUnconfirmed: boolean,
): InboxReplyOutcome {
  if (typeof payload !== "object" || payload === null) return "unconfirmed";
  if (!responseOk) {
    if (!previouslyUnconfirmed && responseStatus === 400 && "code" in payload &&
        payload.code === "REPLY_TARGET_CHANGED") return "target-changed";
    return !previouslyUnconfirmed && [400, 401, 403].includes(responseStatus) &&
      "error" in payload && typeof payload.error === "string"
      ? "rejected"
      : "unconfirmed";
  }
  if (!("messageId" in payload) || typeof payload.messageId !== "string" ||
      !payload.messageId || !("status" in payload)) return "unconfirmed";
  if (payload.status === "SENT") return "sent";
  if (payload.status === "FAILED") return "failed";
  return "unconfirmed";
}
