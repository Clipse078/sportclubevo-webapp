import "server-only";
import { isRecordDeliveryAttemptId, MAX_RECORD_DELIVERY_RECIPIENTS } from "./record-delivery-plan";

type Reservation = {
  created: boolean;
  attempts: readonly { id: string; status: string }[];
};

type Outcome = { kind: "ACCEPTED" | "STATUS_ONLY" | "REJECTED" };
type BatchCounts = { total: number; accepted: number; unclaimed: number; unresolved: number };

/** No addresses, message content, routing tokens, provider details or errors leave this boundary.
 * SENT records provider acceptance only. It does not prove delivery to an inbox. */
export function summarizeRecordBatch(batch: Reservation): BatchCounts {
  const counts = { total: batch.attempts.length, accepted: 0, unclaimed: 0, unresolved: 0 };
  for (const attempt of batch.attempts) {
    if (attempt.status === "SENT" || attempt.status === "DELIVERED") counts.accepted++;
    else if (attempt.status === "DRAFT") counts.unclaimed++;
    else counts.unresolved++;
  }
  return counts;
}

/** Only the transaction that created the batch may initiate this loop.
 * A replay, including a concurrency loser or a partial batch, is read-only.
 * Stop on the first ambiguous outcome. The caller can inspect status separately. */
export async function dispatchNewRecordBatch(
  batch: Reservation,
  dispatch: (attemptId: string) => Promise<Outcome>,
) {
  if (!batch.created) return { kind: "STATUS_ONLY" as const, ...summarizeRecordBatch(batch) };
  const ids = batch.attempts.map(attempt => attempt.id);
  if (!ids.length || ids.length > MAX_RECORD_DELIVERY_RECIPIENTS ||
      batch.attempts.some(({ status }) => status !== "DRAFT") ||
      ids.some((id, index) => !isRecordDeliveryAttemptId(id) ||
        id !== ids[0]!.slice(0, -2) + String(index).padStart(2, "0"))) {
    return { kind: "REJECTED" as const };
  }

  let accepted = 0;
  for (const id of ids) {
    try {
      const result = await dispatch(id);
      if (result.kind !== "ACCEPTED") break;
      accepted++;
    } catch {
      // A transaction or transport may already have committed.
      break;
    }
  }
  const complete = accepted === ids.length;
  return {
    kind: complete ? "ACCEPTED" as const : "CHECK_STATUS" as const,
    total: ids.length, accepted, unresolved: complete ? 0 : 1,
    unclaimed: complete ? 0 : ids.length - accepted - 1,
  };
}
