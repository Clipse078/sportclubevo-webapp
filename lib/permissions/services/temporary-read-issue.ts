import { createHash, randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { adminRecoveryKeys, tenantAdminAssignment } from "@/lib/roles/tenant-admin-recovery";
import { features } from "../access-matrix";
import { PERMISSIONS as P } from "../permissions";
import { readFreshRecordPermissions } from "./effective-permission-resolver";

type Context = { actorId: string; tenantId: string; tenantKey: string; impersonating: boolean };
type Request = { userId: string; key: string; expiresAt: Date; confirmation: string | null };

// Internal service only. Supply the actual authenticated context from the
// server, never from a form. No hosted action until persistence is approved.
export async function issueTemporaryRead(db: PrismaClient, context: Context, request: Request) {
  const { tenantId, tenantKey, actorId } = context;
  const { userId, key, expiresAt, confirmation } = request;
  const denied = { status: "unavailable" } as const;
  if (context.impersonating !== false || !userId || actorId === userId ||
      !features.some(f => f.read === key) || !(expiresAt instanceof Date) ||
      !Number.isFinite(expiresAt.getTime())) return denied;

  return db.$transaction(async tx => {
    const club = { tenantId, tenantKey };
    const actor = await readFreshRecordPermissions(tx, { ...club, userId: actorId });
    if (!actor?.tenant.includes(key)) return denied;
    const admin = tenantAdminAssignment(tenantId, tenantKey);
    const authority = await tx.userRole.findFirst({
      where: { userId: actorId, orgUnitId: null, scopeMode: null, OR: [
        ...(adminRecoveryKeys.every(k => actor.tenant.includes(k)) ? [admin] : []),
        ...(actor.platform.includes(P.USERS_MANAGE) ? [{ tenantId: null, role: {
          key: "super_admin", tenantId: null, scope: "PLATFORM" as const, isSystem: true,
          isTemplate: false, isArchived: false,
        } }] : []),
      ] }, select: { id: true },
    });
    if (!authority) return denied;
    const target = await readFreshRecordPermissions(tx, { ...club, userId });
    if (!target || target.platform.length || [key, P.ROLES_ASSIGN, P.ROLES_MANAGE,
      P.USERS_MANAGE_MEMBERSHIPS].some(k => target.tenant.includes(k))) return denied;
    const protectedAccount = await tx.userRole.findFirst({
      where: { userId, OR: [{ tenantId: null }, { tenantId, role: { key: admin.role.key } }] },
      select: { id: true },
    });
    if (protectedAccount) return denied;
    const members = await tx.tenantMembership.findMany({
      where: { tenantId, userId: { in: [userId, actorId] }, isActive: true },
      select: { id: true, userId: true, updatedAt: true }, orderBy: { id: "asc" },
    });
    const member = members.find(m => m.userId === userId);
    if (!member || members.length !== 2) return denied;
    const permission = await tx.permission.findFirst({
      where: { key, scope: "TENANT", grantableByAdmin: true }, select: { id: true },
    });
    if (!permission || await tx.userPermissionOverride.findFirst({
      where: { tenantId, userId, permissionId: permission.id }, select: { id: true },
    })) return denied;
    const [check] = await tx.$queryRaw<{ allowed: boolean }[]>`
      SELECT ${expiresAt.toISOString()}::timestamptz > statement_timestamp()
        AND ${expiresAt.toISOString()}::timestamptz <= statement_timestamp() + interval '168 hours'
        AND NOT EXISTS (
        SELECT 1 FROM "TemporaryMemberGrant" WHERE "membershipId" = ${member.id}
          AND "membershipRevision" = ${member.updatedAt} AND "permissionId" = ${permission.id}
          AND "revokedAt" IS NULL AND "expiresAt" > statement_timestamp()
      ) AS allowed`;
    if (!check?.allowed) return denied;
    const revision = createHash("sha256").update(JSON.stringify([
      tenantId, tenantKey, actorId, authority.id, userId, members, permission.id, key, expiresAt,
    ])).digest("hex");
    if (confirmation === null) return { status: "preview" as const, revision, key, expiresAt: expiresAt.toISOString() };
    if (confirmation !== revision) return denied;

    const id = randomUUID();
    const count = await tx.$executeRaw`
      INSERT INTO "TemporaryMemberGrant" ("id","membershipId","membershipRevision","permissionId","expiresAt")
      VALUES (${id}, ${member.id}, ${member.updatedAt}, ${permission.id}, ${expiresAt.toISOString()}::timestamptz)`;
    const [visible] = await tx.$queryRaw<{ ok: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM "CurrentTemporaryMemberGrant"
        WHERE "membershipId" = ${member.id} AND "tenantId" = ${tenantId}
          AND "userId" = ${userId} AND key = ${key} AND "expiresAt" = ${expiresAt.toISOString()}::timestamptz) AS ok`;
    if (count !== 1 || !visible?.ok) throw new Error("Temporary grant verification failed");
    await writeAuditRecord(tx, {
      tenantId, actorUserId: actorId, moduleKey: "users", entityType: "TemporaryMemberGrant",
      entityId: id, action: "TEMPORARY_READ_ISSUED", metadataJson: { membershipId: member.id },
      afterJson: { key, expiresAt: expiresAt.toISOString() },
    });
    return { status: "issued" as const, id };
  }, { isolationLevel: "Serializable" });
}
