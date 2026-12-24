import { CommunicationCenterError } from "@/lib/communication/inbox/errors";

/** A tenant-wide unique key cannot authorize reading another message's result. */
export function assertReplyIdempotencyOwner(
  existing: { conversationId: string; createdByUserId: string | null; direction: string },
  input: { conversationId: string; actorUserId: string },
): void {
  if (
    existing.conversationId !== input.conversationId ||
    existing.createdByUserId !== input.actorUserId ||
    existing.direction !== "OUTBOUND"
  ) {
    throw new CommunicationCenterError("INVALID_INPUT", "Dieser Wiederholungsschlüssel ist nicht verfügbar.");
  }
}
