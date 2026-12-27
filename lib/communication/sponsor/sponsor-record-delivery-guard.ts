import "server-only";
import type { Prisma } from "@prisma/client";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { sponsorMessageCapabilities } from "@/lib/permissions/domain-access-policy";
import { resolveSponsorRecordRecipients } from "@/lib/communication/sponsor/sponsor-record-recipient-evidence";

/**
 * Additional fail-closed check within a fresh transaction.
 * Active exact-tenant membership and both domain permissions are required.
 * Sending still requires inbox reply and sponsoring management. The
 * legacy admin fallback must also be an unarchived, correctly scoped role.
 * Fresh complete recipient evidence must cover the identical immutable batch.
 */
export async function resolveSponsorRecordCommunicationAccess(
  db: Pick<Prisma.TransactionClient, "tenantMembership" | "userRole" | "userPermissionOverride">,
  scope: { tenantId: string; tenantKey: string; actorUserId: string },
) {
  const { tenantId, tenantKey, actorUserId } = scope;
  const effective = await readFreshRecordSources(db, { tenantId, tenantKey, userId: actorUserId });
  return effective ? sponsorMessageCapabilities(effective, effective.legacyDomainAdmin) : null;
}

async function hasSponsorRecordAuthority(
  tx: Prisma.TransactionClient,
  scope: { tenantId: string; tenantKey: string; actorUserId: string; targetId: string },
  mode: "VIEW" | "SEND",
): Promise<boolean> {
  const access = await resolveSponsorRecordCommunicationAccess(tx, scope);
  return mode === "SEND" ? access?.canSend === true : access?.canView === true;
}

type RecordScope = Parameters<typeof hasSponsorRecordAuthority>[1];

export function hasSponsorRecordSendAuthority(tx: Prisma.TransactionClient, scope: RecordScope) {
  return hasSponsorRecordAuthority(tx, scope, "SEND");
}

/** Only for checking an already authorized timeline. This grants no write or recipient access. */
export function hasSponsorRecordViewAuthority(tx: Prisma.TransactionClient, scope: RecordScope) {
  return hasSponsorRecordAuthority(tx, scope, "VIEW");
}

export async function canClaimSponsorRecordDelivery(
  tx: Prisma.TransactionClient,
  scope: { tenantId: string; tenantKey: string; actorUserId: string; targetId: string },
  plannedRecipients: readonly string[],
): Promise<boolean> {
  if (!await hasSponsorRecordSendAuthority(tx, scope)) return false;
  const { tenantId, targetId } = scope;
  const evidence = await resolveSponsorRecordRecipients(tx, { tenantId, targetId, selectedEmails: plannedRecipients });
  if (evidence?.targetId !== targetId || evidence.selection.kind !== "SELECTED") return false;
  const actual = evidence.selection.recipients.map(recipient => recipient.email).sort();
  const expected = [...plannedRecipients].sort();
  return actual.length === expected.length && actual.every((recipient, index) => recipient === expected[index]);
}
