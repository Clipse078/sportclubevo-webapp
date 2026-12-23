import "server-only";
import type { Prisma } from "@prisma/client";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import { INBOX_REPLY_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { resolveSponsorRecordRecipients } from "@/lib/communication/sponsor/sponsor-record-recipient-evidence";

/**
 * Additional fail-closed check at the serializable mutation boundary, after
 * ordinary server review. Active exact-tenant membership, inbox reply AND
 * sponsoring management must still hold; no grant is created here. The
 * legacy admin fallback must also be an unarchived, correctly scoped role.
 * Fresh complete recipient evidence must cover the identical immutable batch.
 */
export async function hasSponsorRecordSendAuthority(
  tx: Prisma.TransactionClient,
  scope: { tenantId: string; tenantKey: string; actorUserId: string; targetId: string },
): Promise<boolean> {
  const { tenantId, tenantKey, actorUserId } = scope;
  const effective = await readFreshRecordPermissions(tx, { tenantId, tenantKey, userId: actorUserId });
  if (!effective || !INBOX_REPLY_PERMISSIONS.some(permission =>
      effective.tenant.includes(permission) || effective.platform.includes(permission))) return false;
  if (!effective.tenant.includes(PERMISSIONS.SPONSORING_MANAGE)) {
    const admin = await tx.userRole.count({
      where: {
        userId: actorUserId, orgUnitId: null, scopeMode: null,
        OR: [
          { tenantId: null, role: { key: "super_admin", scope: "PLATFORM", tenantId: null, isArchived: false } },
          { tenantId, role: { key: getTenantClubAdminRoleKey(tenantKey), scope: "TENANT", tenantId, isArchived: false } },
        ],
      },
    });
    if (!admin) return false;
  }
  return true;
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
