import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { CommunicationServiceError } from "@/lib/communication/errors";

/** Person discussions are staff-only, not visible to ordinary members or parents.
 * Permission overrides, inactive users and memberships must be checked at use time. */
export async function canUserAccessPersonInternalComments(tenantId: string, userId: string): Promise<boolean> {
  const membership = await prisma.tenantMembership.findFirst({
    where: { tenantId, userId, isActive: true, tenant: { status: "ACTIVE" }, user: { isActive: true } },
    select: { id: true },
  });
  if (!membership) return false;
  const { tenant } = await createEffectivePermissionResolver(prisma).getEffectivePermissions({ userId, tenantId });
  if (!tenant.includes(PERMISSIONS.PEOPLE_VIEW)) return false;
  if (tenant.includes(PERMISSIONS.PEOPLE_MANAGE)) return true;
  // A team-scoped role alone must never unlock every person's history.
  const staff = await prisma.userRole.findFirst({
    where: {
      userId, tenantId, orgUnitId: null,
      role: { tenantId, scope: "TENANT", isArchived: false,
        rolePermissions: { some: { permission: { scope: "TENANT", key: PERMISSIONS.PEOPLE_VIEW } } },
      },
    },
    select: { id: true },
  });
  return !!staff;
}

export async function requirePersonInternalCommentTarget(tenantId: string, targetId: string) {
  const person = await prisma.person.findFirst({ where: { id: targetId, tenantId }, select: { id: true } });
  if (!person) throw new CommunicationServiceError("TARGET_NOT_FOUND", "Person nicht gefunden.");
  return person;
}

export async function assertPersonMentionIds(tenantId: string, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (unique.length > 20) throw new CommunicationServiceError("INVALID_INPUT", "Maximal 20 Erwähnungen pro Kommentar.");
  const checks = await Promise.all(unique.map(id => canUserAccessPersonInternalComments(tenantId, id)));
  if (checks.some(allowed => !allowed)) throw new CommunicationServiceError("MENTION_FORBIDDEN", "Erwähnte Benutzer haben keinen Zugriff auf interne Personenkommentare.");
  return unique;
}
