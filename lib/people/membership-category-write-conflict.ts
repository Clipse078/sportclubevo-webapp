/**
 * Prisma's PostgreSQL driver adapter may surface a serializable transaction
 * conflict directly (rather than the Prisma P2034 wrapper), including at
 * transaction commit time. Recognise the structured adapter cause only;
 * unknown database failures must remain errors rather than pretend conflicts.
 */
export function isMembershipAdapterWriteConflict(error: unknown): boolean {
  if (!(error instanceof Error) || error.name !== "DriverAdapterError") return false;
  const cause = error.cause;
  if (typeof cause !== "object" || cause === null) return false;
  const details = cause as { kind?: unknown; originalCode?: unknown };
  return details.kind === "TransactionWriteConflict" &&
    (details.originalCode === "40001" || details.originalCode === "40P01");
}
