import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { Prisma, OrgUnitType, OrgUnitStatus } from "@prisma/client";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getOrgUnitById } from "@/lib/org/queries";
import { getTenantFromSession } from "@/lib/tenants/queries";
import { revalidatePath } from "next/cache";
import { levelForParent, maxSubtreeDepth, cascadeLevelUpdate, orgMutationIdentity } from "@/lib/org/hierarchy-mutations";
import { maxOrgUnitDepth } from "@/lib/org/active-unit-tree";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS } from "@/lib/people/membership-category-service";

// Slice 11.2b: tenant resolved from session-carried tenantId via getTenantFromSession().
// Slice 11.5: PUT now handles parentId re-parenting with cycle detection,
// max-depth guard, and cascading level updates.

type RouteContext = { params: Promise<{ id: string }> };

/** Unowned legacy rows require explicit reconciliation; never infer ownership. */
function isCrossTenant(orgUnitTenantId: string | null, resolvedTenantId: string): boolean {
  return orgUnitTenantId !== resolvedTenantId;
}

function isCategoryReference(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && value.length > 0 && value.length <= 128 && value.trim() === value);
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
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      ("name" in body && (typeof body.name !== "string" || !body.name.trim())) ||
      ("description" in body && body.description !== null && typeof body.description !== "string") ||
      ("parentId" in body && body.parentId !== null && typeof body.parentId !== "string") ||
      ("type" in body && !Object.values(OrgUnitType).includes(body.type)) ||
      ("status" in body && !Object.values(OrgUnitStatus).includes(body.status)) ||
      ("sortOrder" in body && (!Number.isInteger(body.sortOrder) || Math.abs(body.sortOrder) > 2147483647))) {
    return NextResponse.json({ error: "Eingaben prüfen." }, { status: 400 });
  }
  const changesDefault = Object.hasOwn(body, "defaultMembershipCategoryId");
  const expectedDefault = Object.hasOwn(body, "expectedDefaultMembershipCategoryId");
  const defaultCategoryId = body.defaultMembershipCategoryId;
  if (changesDefault !== expectedDefault || (changesDefault &&
      (!isCategoryReference(defaultCategoryId) || !isCategoryReference(body.expectedDefaultMembershipCategoryId)))) {
    return NextResponse.json({ error: "Mitgliedschaftstyp prüfen." }, { status: 400 });
  }

  try {
    const response = await prisma.$transaction(async tx => {
      const identity = changesDefault
        ? await orgMutationIdentity(tx, tenant, access.session.user, MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS)
        : await orgMutationIdentity(tx, tenant, access.session.user);
      if (!identity) return NextResponse.json({ error: "Kein Zugriff." }, { status: 403 });
      const existing = await tx.orgUnit.findUnique({
        where: { id, tenantId: tenant.id, OR: [{ parentId: null }, { parent: { tenantId: tenant.id } }] },
        select: { id: true, level: true, tenantId: true, parentId: true, status: true, archivedAt: true, defaultMembershipCategoryId: true },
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

      if (changesDefault) {
        if (existing.defaultMembershipCategoryId !== body.expectedDefaultMembershipCategoryId) {
          return NextResponse.json({ error: "Der Mitgliedschaftstyp wurde geändert. Bitte Ansicht neu laden." }, { status: 409 });
        }
        if (defaultCategoryId !== null) {
          if ((newStatus ?? existing.status) !== "ACTIVE") {
            return NextResponse.json({ error: "Nur aktive Organisationseinheiten können einen Standardtyp erhalten." }, { status: 409 });
          }
          const category = await tx.membershipCategory.findFirst({
            where: { id: defaultCategoryId, tenantId: tenant.id, archivedAt: null },
            select: { id: true },
          });
          if (!category) {
            return NextResponse.json({ error: "Aktiver Mitgliedschaftstyp nicht gefunden." }, { status: 404 });
          }
        }
      }

      // parentId: undefined = body did not include it (no change), null = make root, string = set parent
      const parentIdInBody = body !== null && typeof body === "object" && "parentId" in body;
      const parentIdRaw = parentIdInBody ? body.parentId : undefined;
      const newParentId: string | null | undefined = !parentIdInBody
        ? undefined
        : parentIdRaw === null || parentIdRaw === ""
          ? null
          : String(parentIdRaw).trim() || null;

      let newLevel: number | undefined;
      const parentChanged = newParentId !== undefined && newParentId !== existing.parentId;
      const reactivating = newStatus === "ACTIVE" && (existing.status !== "ACTIVE" || existing.archivedAt !== null);
      if (parentChanged || reactivating) {
        const parentId = newParentId === undefined ? existing.parentId : newParentId;
        const level = await levelForParent(tx, tenant.id, parentId, id);
        if (level === null || level + await maxSubtreeDepth(tx, tenant.id, id) >= maxOrgUnitDepth) {
          return NextResponse.json(
            { error: "Ungültige Überordnung: aktive Hierarchie, Rundbezüge und maximale Tiefe von 3 Ebenen prüfen." },
            { status: 400 }
          );
        }
        newLevel = level;
      }

        const updated = await tx.orgUnit.update({
          where: { id, tenantId: tenant.id, OR: [{ parentId: null }, { parent: { tenantId: tenant.id } }] },
          data: {
            name: body?.name?.trim() || undefined,
            description: "description" in body ? body.description?.trim() || null : undefined,
            type: validTypes.includes(body?.type) ? body.type : undefined,
            status: newStatus,
            // Clear archivedAt when restoring from ARCHIVED; set when archiving via status change.
            ...(newStatus !== undefined && newStatus !== "ARCHIVED"
              ? { archivedAt: null }
              : newStatus === "ARCHIVED"
                ? { archivedAt: new Date() }
                : {}),
            sortOrder: body?.sortOrder !== undefined ? Number(body.sortOrder) : undefined,
            ...(newParentId !== undefined ? { parentId: newParentId } : {}),
            ...(newLevel !== undefined ? { level: newLevel } : {}),
            ...(changesDefault ? { defaultMembershipCategoryId: defaultCategoryId } : {}),
          },
          select: { id: true, key: true, name: true, type: true, status: true, level: true, parentId: true, archivedAt: true, defaultMembershipCategoryId: true },
        });

        // The real ancestry may differ even when an older stored level happens to match.
        if (newLevel !== undefined) {
          await cascadeLevelUpdate(tx, tenant.id, id, newLevel);
        }

        await writeAuditRecord(tx, { ...identity, moduleKey: "org", entityType: "OrgUnit", entityId: id,
          action: parentChanged ? "ORG_UNIT_REPARENTED" : reactivating ? "ORG_UNIT_REACTIVATED" : "ORG_UNIT_UPDATED",
          beforeJson: {
            parentId: existing.parentId,
            level: existing.level,
            status: existing.status,
            ...(changesDefault ? { defaultMembershipCategoryId: existing.defaultMembershipCategoryId } : {}),
          },
          afterJson: {
            parentId: updated.parentId,
            level: updated.level,
            status: updated.status,
            ...(changesDefault ? { defaultMembershipCategoryId: updated.defaultMembershipCategoryId } : {}),
          },
          metadataJson: { fields: ["name", "description", "type", "status", "sortOrder", "parentId", "defaultMembershipCategoryId"].filter(field => field in body) } });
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
  try {
    const response = await prisma.$transaction(async tx => {
      const identity = await orgMutationIdentity(tx, tenant, access.session.user);
      if (!identity) return NextResponse.json({ error: "Kein Zugriff." }, { status: 403 });
      const existing = await tx.orgUnit.findUnique({
        where: { id, tenantId: tenant.id, OR: [{ parentId: null }, { parent: { tenantId: tenant.id } }] },
        select: { id: true, tenantId: true, status: true, _count: { select: { children: true } } },
      });
      if (!existing || isCrossTenant(existing.tenantId, tenant.id)) {
        return NextResponse.json({ error: "Organisationseinheit nicht gefunden." }, { status: 404 });
      }
      if (existing._count.children > 0) {
        return NextResponse.json({ error: "Organisationseinheiten mit Untereinheiten können nicht archiviert werden. Bitte zuerst die Hierarchie prüfen." }, { status: 409 });
      }
      if (existing.status !== "ARCHIVED") {
        await tx.orgUnit.update({ where: { id, tenantId: tenant.id }, data: { status: OrgUnitStatus.ARCHIVED, archivedAt: new Date() } });
        await writeAuditRecord(tx, { ...identity, moduleKey: "org", entityType: "OrgUnit", entityId: id,
          action: "ORG_UNIT_ARCHIVED", beforeJson: { status: existing.status }, afterJson: { status: "ARCHIVED" } });
      }
      return NextResponse.json({ message: "Organisationseinheit wurde archiviert." });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (response.ok) revalidatePath("/dashboard/org-units");
    return response;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2034"].includes(e.code)) {
      return NextResponse.json({ error: "Organisation wurde gleichzeitig geändert. Bitte neu laden." }, { status: 409 });
    }
    return NextResponse.json({ error: "Organisationseinheit konnte nicht archiviert werden." }, { status: 500 });
  }
}
