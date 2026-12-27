/**
 * Phase B — Membership History API
 *
 * GET /api/org-units/:id/memberships/history
 *
 * Returns all membership records for an org unit (all statuses), with optional
 * filtering by season and status. Used by the Membership History tab.
 *
 * Auth: ORG_VIEW or ORG_MANAGE
 * Tenant: scoped to the session tenant
 * Query params:
 *   ?seasonId=<id>  — filter by season
 *   ?status=<ACTIVE|INACTIVE|PENDING>  — filter by status
 */

import { NextRequest, NextResponse } from "next/server";
import { requireApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getOrgUnitMembershipHistory } from "@/lib/org/queries";
import { prisma } from "@/lib/db/prisma";

type RouteContext = { params: Promise<{ id: string }> };

async function requireOrgUnitForTenant(orgUnitId: string, resolvedTenantId: string) {
  const orgUnit = await prisma.orgUnit.findUnique({
    where: { id: orgUnitId, tenantId: resolvedTenantId, OR: [{ parentId: null }, { parent: { tenantId: resolvedTenantId } }] },
    select: { id: true, tenantId: true },
  });
  if (!orgUnit) return null;
  if (orgUnit.tenantId !== resolvedTenantId) return null;
  return orgUnit;
}

export async function GET(req: NextRequest, { params }: RouteContext) {
  const access = await requireApiTenantPermissionContext([PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE]);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const { tenantId, tenantPermissionKeys } = access.context;

  const { id } = await params;
  const orgUnit = await requireOrgUnitForTenant(id, tenantId);
  if (!orgUnit) return NextResponse.json({ error: "Organisationseinheit nicht gefunden." }, { status: 404 });

  const url = new URL(req.url);
  const seasonId = url.searchParams.get("seasonId") ?? undefined;
  const status = url.searchParams.get("status") ?? undefined;

  const memberships = await getOrgUnitMembershipHistory(id, tenantId, { seasonId, status, includeDetails: tenantPermissionKeys.includes(PERMISSIONS.ORG_MANAGE) });
  return NextResponse.json({ memberships }, { headers: { "Cache-Control": "private, no-store" } });
}
