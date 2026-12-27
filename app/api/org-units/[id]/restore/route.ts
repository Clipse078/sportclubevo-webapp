import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@prisma/client";
import { levelForParent, maxSubtreeDepth, cascadeLevelUpdate, orgMutationIdentity } from "@/lib/org/hierarchy-mutations";
import { maxOrgUnitDepth } from "@/lib/org/active-unit-tree";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getTenantFromSession } from "@/lib/tenants/queries";
import { revalidatePath } from "next/cache";

// Org Builder Foundation v1: dedicated restore endpoint.
// Restoring an archived unit:
//   - Sets status back to ACTIVE
//   - Clears archivedAt
//   - Does NOT restore children (each child must be restored individually)
// Tenant guard enforced via session tenantId.

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_req: NextRequest, { params }: RouteContext) {
  const access = await requireApiPermission(PERMISSIONS.ORG_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const activeTenantId = access.session.user?.activeTenantId;
  if (!activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  const tenant = await getTenantFromSession(activeTenantId);
  if (!tenant) return NextResponse.json({ error: "Standard-Tenant nicht gefunden." }, { status: 500 });

  const { id } = await params;
  try {
    const response = await prisma.$transaction(async tx => {
      const identity = await orgMutationIdentity(tx, tenant, access.session.user);
      if (!identity) return NextResponse.json({ error: "Kein Zugriff." }, { status: 403 });
      const existing = await tx.orgUnit.findUnique({
        where: { id, tenantId: tenant.id, OR: [{ parentId: null }, { parent: { tenantId: tenant.id } }] },
        select: { id: true, status: true, parentId: true },
      });
      if (!existing) return NextResponse.json({ error: "Organisationseinheit nicht gefunden." }, { status: 404 });
      if (existing.status !== "ARCHIVED") {
        return NextResponse.json({ error: "Nur archivierte Einheiten können wiederhergestellt werden." }, { status: 409 });
      }
      const level = await levelForParent(tx, tenant.id, existing.parentId, id);
      if (level === null || level + await maxSubtreeDepth(tx, tenant.id, id) >= maxOrgUnitDepth) {
        return NextResponse.json({ error: "Bitte zuerst die übergeordnete aktive Hierarchie prüfen." }, { status: 409 });
      }
      const restored = await tx.orgUnit.update({
        where: { id, tenantId: tenant.id, status: "ARCHIVED" },
        data: { status: "ACTIVE", archivedAt: null, level },
        select: { id: true, key: true, name: true, type: true, status: true, archivedAt: true },
      });
      // Levels only: child status is never implicitly restored.
      await cascadeLevelUpdate(tx, tenant.id, id, level);
      await writeAuditRecord(tx, { ...identity, moduleKey: "org", entityType: "OrgUnit", entityId: id,
        action: "ORG_UNIT_RESTORED", beforeJson: { status: "ARCHIVED" }, afterJson: { status: "ACTIVE", level } });
      return NextResponse.json({ orgUnit: restored, message: `${restored.name} wurde wiederhergestellt.` });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (response.ok) {
      revalidatePath("/dashboard/org-units");
      revalidatePath("/dashboard/org-units/" + id);
    }
    return response;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2034"].includes(e.code)) {
      return NextResponse.json({ error: "Organisation wurde gleichzeitig geändert. Bitte neu laden." }, { status: 409 });
    }
    return NextResponse.json({ error: "Wiederherstellung fehlgeschlagen." }, { status: 500 });
  }
}
