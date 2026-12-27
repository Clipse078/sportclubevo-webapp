import "server-only";
import type { Prisma } from "@prisma/client";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { tenantAdminAssignment } from "@/lib/roles/tenant-admin-recovery";
import { usablePlatformSuperAdminWhere } from "@/lib/security/platform-superadmin";
import { INBOX_REPLY_PERMISSIONS, INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { resolveSponsorRecordRecipients } from "@/lib/communication/sponsor/sponsor-record-recipient-evidence";

/**
 * Additional fail-closed check within a fresh transaction.
 * Active exact-tenant membership and both domain permissions are required.
 * Sending still requires inbox reply and sponsoring management. The
 * legacy admin fallback must also be an unarchived, correctly scoped role.
 * Fresh complete recipient evidence must cover the identical immutable batch.
 */
async function hasSponsorRecordAuthority(
  tx: Prisma.TransactionClient,
  scope: { tenantId: string; tenantKey: string; actorUserId: string; targetId: string },
  mode: "VIEW" | "SEND",
): Promise<boolean> {
  const { tenantId, tenantKey, actorUserId } = scope;
  const effective = await readFreshRecordSources(tx, { tenantId, tenantKey, userId: actorUserId });
  const permissions = mode === "SEND" ? INBOX_REPLY_PERMISSIONS : INBOX_VIEW_PERMISSIONS;
  if (!effective || !permissions.some(permission =>
      effective.tenant.includes(permission) || effective.platform.includes(permission))) return false;
  if (!effective.tenant.includes(PERMISSIONS.SPONSORING_MANAGE) &&
      !(mode === "VIEW" && effective.tenant.includes(PERMISSIONS.SPONSORING_VIEW))) {
    // A legacy system-role fallback supports existing holders only. It must
    // never recreate an explicitly revoked sponsoring permission.
    if (effective.denied.has(PERMISSIONS.SPONSORING_MANAGE) ||
      (mode === "VIEW" && effective.denied.has(PERMISSIONS.SPONSORING_VIEW))) return false;
    const admin = await tx.userRole.count({
      where: {
        userId: actorUserId, orgUnitId: null, scopeMode: null, user: { isActive: true },
        OR: [
          usablePlatformSuperAdminWhere,
          tenantAdminAssignment(tenantId, tenantKey),
        ],
      },
    });
    if (!admin) return false;
  }
  return true;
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
