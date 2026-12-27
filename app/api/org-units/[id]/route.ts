import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { Prisma, OrgUnitType, OrgUnitStatus } from "@prisma/client";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getOrgUnitById } from "@/lib/org/queries";
import { getTenantFromSession } from "@/lib/tenants/queries";
import { revalidatePath } from "next/cache";

// Slice 11.2b: tenant resolved from session-carried tenantId via getTenantFromSession().
// Slice 11.5: PUT now handles parentId re-parenting with cycle detection,
// max-depth guard, and cascading level updates.

type RouteContext = { params: Promise<{ id: string }> };

/** Unowned legacy rows require explicit reconciliation; never infer ownership. */
function isCrossTenant(orgUnitTenantId: string | null, resolvedTenantId: string): boolean {
  return orgUnitTenantId !== resolvedTenantId;
}

/**
 * Walk up the ancestor chain of `candidateParentId`. Returns true if `unitId`
 * appears in that chain, which would create a cycle.
 */
async function wouldCreateCycle(tx: Prisma.TransactionClient, tenantId: string, unitId: string, candidateParentId: string): Promise<boolean> {
  let current: string | null = candidateParentId;
  const visited = new Set([unitId]);
  while (current !== null) {
    if (visited.has(current) || visited.size > 3) return true;
    visited.add(current);
    const found: { parentId: string | null } | null = await tx.orgUnit.findUnique({
      where: { id: current, tenantId },
      select: { parentId: true },
    });
    if (!found) return true;
    current = found.parentId;
  }
  return false;
}

/** Inspect the subtree without reading names or changing foreign rows. Corrupt
 * links and over-depth/cyclic records require reviewed reconciliation. */
async function maxSubtreeDepth(tx: Prisma.TransactionClient, tenantId: string, unitId: string, depth = 0, visited = new Set<string>()): Promise<number> {
  if (depth > 2 || visited.has(unitId)) return Infinity;
  visited.add(unitId);
  const children = await tx.orgUnit.findMany({
    where: { parentId: unitId },
    select: { id: true, tenantId: true },
  });
  if (children.some(child => child.tenantId !== tenantId)) return Infinity;
  if (children.length === 0) return 0;
  const depths = await Promise.all(children.map(c => maxSubtreeDepth(tx, tenantId, c.id, depth + 1, visited)));
  return 1 + Math.max(...depths);
}

/** Same transaction and ownership boundary as the subtree validation. */
async function cascadeLevelUpdate(tx: Prisma.TransactionClient, tenantId: string, parentId: string, parentLevel: number): Promise<void> {
  const children = await tx.orgUnit.findMany({
    where: { parentId, tenantId },
    select: { id: true },
  });
  for (const child of children) {
    await tx.orgUnit.update({
      where: { id: child.id, tenantId },
      data: { level: parentLevel + 1 },
    });
    await cascadeLevelUpdate(tx, tenantId, child.id, parentLevel + 1);
  }
}

export async function GET(_req: NextRequest, { params }: RouteContext) {
  const access = await requireApiPermission(PERMISSIONS.ORG_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const activeTenantId = access.session.user?.activeTenantId;
  if (!activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  const tenant = await getTenantFromSession(activeTenantId);
  if (!tenant) return NextResponse.json({ error: "Standard-Tenant nicht gefunden." }, { status: 500 });

  const { id } = await params;
  const orgUnit = await getOrgUnitById(id, tenant.id, true);
  if (!orgUnit) return NextResponse.json({ error: "Organisationseinheit nicht gefunden." }, { status: 404 });
  if (isCrossTenant(orgUnit.tenantId, tenant.id)) {
    return NextResponse.json({ error: "Organisationseinheit nicht gefunden." }, { status: 404 });
  }
  return NextResponse.json({ orgUnit });
}

export async function PUT(req: NextRequest, { params }: RouteContext) {
  const access = await requireApiPermission(PERMISSIONS.ORG_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const activeTenantId = access.session.user?.activeTenantId;
  if (!activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  const tenant = await getTenantFromSession(activeTenantId);
  if (!tenant) return NextResponse.json({ error: "Standard-Tenant nicht gefunden." }, { status: 500 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  try {
    const response = await prisma.$transaction(async tx => {
      const existing = await tx.orgUnit.findUnique({
        where: { id, tenantId: tenant.id, OR: [{ parentId: null }, { parent: { tenantId: tenant.id } }] },
        select: { id: true, level: true, tenantId: true, parentId: true },
      });
      if (!existing) return NextResponse.json({ error: "Organisationseinheit nicht gefunden." }, { status: 404 });
      if (isCrossTenant(existing.tenantId, tenant.id)) {
        return NextResponse.json({ error: "Organisationseinheit nicht gefunden." }, { status: 404 });
      }

      const validTypes = Object.values(OrgUnitType);
      const validStatuses = Object.values(OrgUnitStatus);

      // Restore guard: when status changes away from ARCHIVED, clear archivedAt.
      const newStatus: OrgUnitStatus | undefined = validStatuses.includes(body?.status)
        ? body.status
        : undefined;

      // parentId: undefined = body did not include it (no change), null = make root, string = set parent
      const parentIdInBody = body !== null && typeof body === "object" && "parentId" in body;
      const parentIdRaw = parentIdInBody ? body.parentId : undefined;
      const newParentId: string | null | undefined = !parentIdInBody
        ? undefined
        : parentIdRaw === null || parentIdRaw === ""
          ? null
          : String(parentIdRaw).trim() || null;

      let newLevel: number | undefined;

      if (newParentId !== undefined && newParentId !== existing.parentId) {
        if (newParentId === id) {
          return NextResponse.json(
            { error: "Eine Einheit kann nicht ihre eigene übergeordnete Einheit sein." },
            { status: 400 }
          );
        }

        if (newParentId !== null) {
          // Validate new parent: must exist and belong to the same tenant.
          const newParent = await tx.orgUnit.findUnique({
            where: { id: newParentId, tenantId: tenant.id },
            select: { id: true, level: true, tenantId: true },
          });
          if (!newParent) {
            return NextResponse.json(
              { error: "Übergeordnete Einheit nicht gefunden." },
              { status: 404 }
            );
          }
          if (isCrossTenant(newParent.tenantId, tenant.id)) {
            return NextResponse.json(
              { error: "Übergeordnete Einheit nicht gefunden." },
              { status: 404 }
            );
          }

          // Cycle detection: new parent must not be a descendant of the unit being updated.
          const cycle = await wouldCreateCycle(tx, tenant.id, id, newParentId);
          if (cycle) {
            return NextResponse.json(
              { error: "Ungültige Überordnung: die gewählte Einheit ist eine Untereinheit dieser Einheit." },
              { status: 400 }
            );
          }

          newLevel = newParent.level + 1;

          // Max depth guard: resulting level must not exceed 2 (0-indexed, so depth 3 total).
          if (newLevel > 2) {
            return NextResponse.json(
              { error: "Maximale Verschachtelungstiefe von 3 Ebenen erreicht." },
              { status: 400 }
            );
          }

          // Subtree depth guard: deepest descendant must also not exceed level 2.
          const subtreeDepth = await maxSubtreeDepth(tx, tenant.id, id);
          if (newLevel + subtreeDepth > 2) {
            return NextResponse.json(
              { error: "Diese Einheit hat Untereinheiten; die gewählte Überordnung würde die maximale Tiefe von 3 Ebenen überschreiten." },
              { status: 400 }
            );
          }
        } else {
          // Becoming a root unit (no parent).
          newLevel = 0;
          const subtreeDepth = await maxSubtreeDepth(tx, tenant.id, id);
          if (subtreeDepth > 2) {
            return NextResponse.json(
              { error: "Diese Einheit hat zu tiefe Untereinheiten, um als Haupteinheit gesetzt zu werden." },
              { status: 400 }
            );
          }
        }
      }

        const updated = await tx.orgUnit.update({
          where: { id, tenantId: tenant.id, OR: [{ parentId: null }, { parent: { tenantId: tenant.id } }] },
          data: {
            name: body?.name?.trim() || undefined,
            description: body?.description?.trim() || null,
            type: validTypes.includes(body?.type) ? body.type : undefined,
            status: newStatus,
            // Clear archivedAt when restoring from ARCHIVED; set when archiving via status change.
            ...(newStatus !== undefined && newStatus !== "ARCHIVED"
              ? { archivedAt: null }
              : newStatus === "ARCHIVED"
                ? { archivedAt: new Date() }
                : {}),
            sortOrder: body?.sortOrder !== undefined ? Number(body.sortOrder) : undefined,
            ...(newParentId !== undefined ? { parentId: newParentId, level: newLevel } : {}),
          },
          select: { id: true, key: true, name: true, type: true, status: true, level: true, parentId: true, archivedAt: true },
        });

        // Cascade level update to all descendants when the level changed.
        if (newLevel !== undefined && newLevel !== existing.level) {
          await cascadeLevelUpdate(tx, tenant.id, id, newLevel);
        }

        return NextResponse.json({ orgUnit: updated });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (response.ok) {
      revalidatePath("/dashboard/org-units");
      revalidatePath("/dashboard/org-units/" + id);
    }
    return response;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2034") {
      return NextResponse.json({ error: "Die Organisation wurde gleichzeitig geändert. Bitte Ansicht neu laden." }, { status: 409 });
    }
    return NextResponse.json({ error: "Organisationseinheit konnte nicht aktualisiert werden." }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: RouteContext) {
  const access = await requireApiPermission(PERMISSIONS.ORG_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const activeTenantId = access.session.user?.activeTenantId;
  if (!activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  const tenant = await getTenantFromSession(activeTenantId);
  if (!tenant) return NextResponse.json({ error: "Standard-Tenant nicht gefunden." }, { status: 500 });

  const { id } = await params;
  const existing = await prisma.orgUnit.findUnique({
    where: { id, tenantId: tenant.id, OR: [{ parentId: null }, { parent: { tenantId: tenant.id } }] },
    select: { id: true, tenantId: true, _count: { select: { children: true } } },
  });
  if (!existing) return NextResponse.json({ error: "Organisationseinheit nicht gefunden." }, { status: 404 });
  if (isCrossTenant(existing.tenantId, tenant.id)) {
    return NextResponse.json({ error: "Organisationseinheit nicht gefunden." }, { status: 404 });
  }
  if (existing._count.children > 0) {
    return NextResponse.json({ error: "Organisationseinheiten mit Untereinheiten können nicht gelöscht werden. Bitte Untereinheiten zuerst entfernen oder archivieren." }, { status: 409 });
  }

  await prisma.orgUnit.update({
    where: { id, tenantId: tenant.id, OR: [{ parentId: null }, { parent: { tenantId: tenant.id } }] },
    data: { status: OrgUnitStatus.ARCHIVED, archivedAt: new Date() },
  });
  revalidatePath("/dashboard/org-units");
  return NextResponse.json({ message: "Organisationseinheit wurde archiviert." });
}
