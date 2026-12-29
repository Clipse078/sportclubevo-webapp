import type { Prisma } from "@prisma/client";

/** Bind the authenticated actor before any change that can emit a Verlauf entry.
 * Always execute inside the same transaction as the write, including batch writes.
 */
export function bindDevelopmentActor(
  tx: Pick<Prisma.TransactionClient, "$queryRaw">,
  actorUserId: string,
) {
  if (!actorUserId?.trim()) throw new Error("Missing development audit actor");
  return tx.$queryRaw`SELECT set_config('sce.actor', ${actorUserId}, true)`;
}
