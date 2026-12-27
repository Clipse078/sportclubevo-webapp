import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { OrgUnitType, Prisma } from "@prisma/client";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getOrgUnits } from "@/lib/org/queries";
import { getTenantFromSession } from "@/lib/tenants/queries";
import { levelForParent, orgMutationIdentity } from "@/lib/org/hierarchy-mutations";
import { writeAuditRecord } from "@/lib/audit/audit-record";

// Slice 11.2b: tenant resolved from session-carried tenantId via getTenantFromSession().
// No default-tenant fallback: an authenticated active tenant is required.
// Phase 1 Core: GET accepts ORG_VIEW in addition to ORG_MANAGE so the
// AllowlistPanel can fetch org units for any user with read access.

export async function GET() {
  const access = await requireApiAnyPermission([PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE]);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const activeTenantId = access.session.user?.activeTenantId;
  if (!activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  const tenant = await getTenantFromSession(activeTenantId);
  if (!tenant) return NextResponse.json({ error: "Standard-Tenant nicht gefunden." }, { status: 500 });

  const orgUnits = await getOrgUnits(tenant.id);
  return NextResponse.json({ orgUnits });
}

export async function POST(req: NextRequest) {
  const access = await requireApiPermission(PERMISSIONS.ORG_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const activeTenantId = access.session.user?.activeTenantId;
  if (!activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  const tenant = await getTenantFromSession(activeTenantId);
  if (!tenant) return NextResponse.json({ error: "Standard-Tenant nicht gefunden." }, { status: 500 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      typeof body.name !== "string" || !body.name.trim() ||
      (body.key != null && typeof body.key !== "string") ||
      (body.parentId != null && typeof body.parentId !== "string") ||
      (body.description != null && typeof body.description !== "string") ||
      (body.sortOrder != null && (!Number.isInteger(body.sortOrder) || Math.abs(body.sortOrder) > 2147483647)) ||
      (body.type != null && !Object.values(OrgUnitType).includes(body.type))) {
    return NextResponse.json({ error: "Eingaben prüfen." }, { status: 400 });
  }
  const name = body.name.trim();
  const rawKey = body.key?.trim() ?? "";
  const key = rawKey || name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!key) return NextResponse.json({ error: "Bitte einen eindeutigen Schlüssel angeben." }, { status: 400 });
  const type: OrgUnitType = body.type ?? OrgUnitType.DEPARTMENT;
  const parentId: string | null = body.parentId?.trim() || null;
  try {
    return await prisma.$transaction(async tx => {
      const identity = await orgMutationIdentity(tx, tenant, access.session.user);
      if (!identity) return NextResponse.json({ error: "Kein Zugriff." }, { status: 403 });
      if (await tx.orgUnit.findFirst({ where: { tenantId: tenant.id, key }, select: { id: true } })) {
        return NextResponse.json({ error: "Schlüssel ist bereits vergeben." }, { status: 409 });
      }
      const level = await levelForParent(tx, tenant.id, parentId);
      if (level === null) return NextResponse.json({ error: "Übergeordnete Einheit ist nicht aktiv oder die maximale Tiefe von 3 Ebenen ist erreicht." }, { status: 400 });
      const orgUnit = await tx.orgUnit.create({
        data: { tenantId: tenant.id, key, name, type, level,
          description: body.description?.trim() || null, parentId, sortOrder: body.sortOrder ?? 0 },
        select: { id: true, key: true, name: true, type: true, level: true },
      });
      await writeAuditRecord(tx, { ...identity, moduleKey: "org", entityType: "OrgUnit", entityId: orgUnit.id,
        action: "ORG_UNIT_CREATED", afterJson: { parentId, level, type, status: "ACTIVE" } });
      return NextResponse.json({ orgUnit }, { status: 201 });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(e.code)) {
      return NextResponse.json({ error: "Organisation wurde gleichzeitig geändert oder der Schlüssel ist vergeben. Bitte neu laden." }, { status: 409 });
    }
    return NextResponse.json({ error: "Organisationseinheit konnte nicht erstellt werden." }, { status: 500 });
  }
}
