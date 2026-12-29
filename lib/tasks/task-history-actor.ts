import { bindDevelopmentActor } from "@/lib/club-development/history-actor";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { TaskServiceContext } from "./types";
import type { VisibleTaskRow } from "./task-access";

/** Called only after task visibility and action-specific authorization.
 * Relation history triggers run during the write. A later audit insert
 * cannot establish their actor. Limit the setting to this transaction.
 */
export async function withTaskHistoryActor<T>(
  ctx: TaskServiceContext,
  task: Pick<VisibleTaskRow, "tenantId" | "contextType">,
  write: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if (task.tenantId !== ctx.tenantId || !ctx.userId?.trim()) {
    throw new Error("Missing task audit context");
  }
  return prisma.$transaction(async (tx) => {
    if (task.contextType === "TARGET") {
      await bindDevelopmentActor(tx, ctx.userId);
    }
    return write(tx);
  });
}
