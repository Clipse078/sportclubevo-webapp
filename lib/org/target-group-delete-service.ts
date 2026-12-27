/** Legacy explicit org.delete guard for permanent target-group removal.
 * Prefer archive whenever the group is used; preserve all domain references.
 * The preview and confirmation share one scoped policy. No names or linked
 * private-domain metadata are returned or written to the audit.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshTenantDeletionAuthority } from "@/lib/permissions/services/effective-permission-resolver";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { groupEditorReadOnly, savedRuleContainsRestrictedAudience } from "@/lib/communication/zielgruppen/saved-sponsor-scope";

export type TargetGroupDeletionImpact = { version: string };
type ScopedTargetGroup = { tenantId: string; userId: string; targetGroupId: string };
export class TargetGroupDeletionError extends Error {
  constructor(readonly status: 400 | 403 | 404 | 409, message: string) { super(message); }
}
const forbidden = () => new TargetGroupDeletionError(403, "Keine Berechtigung.");
const missing = () => new TargetGroupDeletionError(404, "Zielgruppe nicht gefunden.");
const referenced = () => new TargetGroupDeletionError(409, "Zielgruppe kann nicht endgültig entfernt werden. Bitte archivieren.");
const changed = () => new TargetGroupDeletionError(409, "Zielgruppe wurde geändert. Bitte erneut prüfen.");

export async function hasTargetGroupDeletionAuthority(
  db: Pick<Prisma.TransactionClient, "tenantMembership" | "userRole" | "userPermissionOverride" | "tenant">,
  tenantId: string,
  userId: string,
) {
  return readFreshTenantDeletionAuthority(db, { userId, tenantId, permission: PERMISSIONS.ORG_DELETE });
}

/** No private usage counts or titles. Count only the existence of known
 * relational and canonical JSON references, before any irreversible change.
 * The exact tenant in all group queries also excludes legacy global groups.
 */
async function inspect(db: Prisma.TransactionClient, input: ScopedTargetGroup) {
  if (!await hasTargetGroupDeletionAuthority(db, input.tenantId, input.userId)) throw forbidden();
  const group = await db.targetGroup.findFirst({
    where: { id: input.targetGroupId, tenantId: input.tenantId },
    select: { id: true, tenantId: true, status: true, ruleJson: true, updatedAt: true,
      _count: { select: { registrations: true, waitingListEntries: true, requirementDraftAudienceTargetGroups: true } } },
  });
  if (!group || group.tenantId !== input.tenantId) throw missing();
  if (savedRuleContainsRestrictedAudience(group.ruleJson) || groupEditorReadOnly(group.ruleJson)) throw missing();
  if (group.status !== "ARCHIVED" || Object.values(group._count).some(count => count > 0)) throw referenced();
  // PostgreSQL jsonb array containment matches a component even when it has
  // other selectors. Includes archived messages/templates and nested groups.
  const contains = [{ savedTargetGroupIds: [input.targetGroupId] }];
  const [communication, template, nested] = await Promise.all([
    db.platformCommunication.findFirst({
      where: { tenantId: input.tenantId, audienceSpecJson: { path: ["components"], array_contains: contains } },
      select: { id: true },
    }),
    db.platformCommunicationTemplate.findFirst({
      where: { tenantId: input.tenantId, audienceSpecJson: { path: ["components"], array_contains: contains } },
      select: { id: true },
    }),
    db.targetGroup.findFirst({
      where: { tenantId: input.tenantId, id: { not: input.targetGroupId },
        ruleJson: { path: ["audience", "components"], array_contains: contains } },
      select: { id: true },
    }),
  ]);
  if (communication || template || nested) throw referenced();
  return group;
}

export async function getTargetGroupDeletionImpact(input: ScopedTargetGroup): Promise<TargetGroupDeletionImpact> {
  const group = await inspect(prisma, input);
  if (!await hasTargetGroupDeletionAuthority(prisma, input.tenantId, input.userId)) throw forbidden();
  return { version: group.updatedAt.toISOString() };
}

/** Confirmation must carry the exact preview revision. Reads/audit/change
 * share a serializable transaction; no retry on a concurrent change.
 */
export async function deleteTargetGroupPermanently(input: ScopedTargetGroup & { version: string }): Promise<void> {
  if (!input.version || !Number.isFinite(Date.parse(input.version))) {
    throw new TargetGroupDeletionError(400, "Vorschau erneut prüfen.");
  }
  try {
    await prisma.$transaction(async tx => {
      const group = await inspect(tx, input);
      if (group.updatedAt.toISOString() !== input.version) throw changed();
      const result = await tx.targetGroup.deleteMany({
        where: { id: group.id, tenantId: input.tenantId, status: "ARCHIVED", updatedAt: group.updatedAt },
      });
      if (result.count !== 1) throw changed();
      if (!await hasTargetGroupDeletionAuthority(tx, input.tenantId, input.userId)) throw forbidden();
      await writeAuditRecord(tx, {
        tenantId: input.tenantId, actorUserId: input.userId, moduleKey: "org",
        entityType: "TargetGroup", entityId: group.id, action: "DELETE",
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2003", "P2025", "P2034"].includes(error.code)) throw changed();
    throw error;
  }
}
