import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { readFreshRecordPermissions } from "@/lib/permissions/services/effective-permission-resolver";
import { knownTenantSport, ownSportProfileActor, SPORT_CATEGORIES } from "@/lib/tenant-runtime/sport-profile";
import { getActiveTenant } from "@/lib/tenants/active-tenant";

const schema = z.object({
  expectedSportCategory: z.string().nullable(),
  sportCategory: z.enum(SPORT_CATEGORIES).nullable(),
}).strict();

export async function PATCH(request: Request) {
  const access = await requireApiPermission(PERMISSIONS.USERS_MANAGE_MEMBERSHIPS);
  if (!access.ok) return privateInboxJson({ error: access.error }, access.status);
  const actor = ownSportProfileActor(access.session.user);
  if (!actor) return privateInboxJson({ error: "Eine eigene Vereinssitzung ist erforderlich." }, 403);
  const { tenantId, userId } = actor;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || parsed.data.expectedSportCategory === parsed.data.sportCategory) {
    return privateInboxJson({ error: "Wähle eine neue Sportart oder eine sportneutrale Darstellung." }, 400);
  }

  const tenant = await getActiveTenant();
  if (tenant?.id !== tenantId) return privateInboxJson({ error: "Kein aktiver Verein." }, 403);
  const stale = () => privateInboxJson({ error: "Das Vereinsprofil wurde geändert. Bitte neu laden." }, 409);
  const { expectedSportCategory, sportCategory } = parsed.data;
  try {
    const result = await prisma.$transaction(async tx => {
      const rights = await readFreshRecordPermissions(tx, { tenantId, tenantKey: tenant.key, userId });
      if (!rights?.tenant.includes(PERMISSIONS.USERS_MANAGE_MEMBERSHIPS)) return "denied";
      const update = await tx.tenant.updateMany({
        where: { id: tenantId, key: tenant.key, status: "ACTIVE", sportCategory: expectedSportCategory },
        data: { sportCategory },
      });
      if (update.count !== 1) return "stale";
      await writeAuditRecord(tx, {
        tenantId, actorUserId: userId, effectiveUserId: userId,
        moduleKey: "tenants", entityType: "Tenant", entityId: tenantId,
        action: "SPORT_PROFILE_UPDATE",
        beforeJson: {
          sportCategory: expectedSportCategory === null ? null : knownTenantSport(expectedSportCategory) ?? "LEGACY",
        },
        afterJson: { sportCategory },
      });
      return "ok";
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (result === "denied") return privateInboxJson({ error: "Kein Zugriff auf das Vereinsprofil." }, 403);
    if (result === "stale") return stale();
    revalidatePath("/dashboard/admin/branding");
    revalidatePath("/dashboard/infoboard");
    return privateInboxJson({ sportCategory });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return stale();
    return privateInboxJson({ error: "Sportprofil konnte nicht gespeichert werden." }, 500);
  }
}
