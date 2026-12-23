type ReplyRequestDraft = {
  bodyText: string;
  includePersonalSignature: boolean;
  attachmentIds: readonly string[];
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

export type InboxReplyOutcome = "sent" | "failed" | "rejected" | "unconfirmed";

export function inboxReplyOutcome(
  responseOk: boolean,
  responseStatus: number,
  payload: unknown,
  previouslyUnconfirmed: boolean,
): InboxReplyOutcome {
  if (typeof payload !== "object" || payload === null) return "unconfirmed";
  if (!responseOk) {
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
