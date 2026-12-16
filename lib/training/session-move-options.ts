import { prisma } from "@/lib/db/prisma";
import { localInterval } from "./activity-availability";
import { trainingSource, trainingSuggestions } from "./training-availability";

/** Shared by the training editor and the weekly planner after management access checks. */
export async function sessionMoveOptions(tenantId: string, sessionId: string, range: 2 | 7) {
  const [source, pending] = await Promise.all([
    trainingSource(tenantId, sessionId),
    prisma.trainingMoveRequest.findFirst({
      where: { tenantId, sessionId, status: "PENDING" },
      select: { targetStart: true, targetEnd: true },
    }),
  ]);
  const { start, end, timezone } = source;
  const original = localInterval(start, end, timezone);
  if (pending) {
    return {
      original, timezone, slots: [], resources: [], people: 0,
      pending: localInterval(pending.targetStart, pending.targetEnd, timezone),
    };
  }
  return { ...await trainingSuggestions(tenantId, source, range), original, timezone };
}
