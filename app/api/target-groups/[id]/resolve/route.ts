/**
 * Phase C — TargetGroup Resolution Engine API
 *
 * POST /api/target-groups/:id/resolve
 *
 * Resolves a TargetGroup's ruleJson to a deterministic set of member IDs.
 * Returns userIds, personIds, memberCount, and performance metadata.
 *
 * Auth: ORG_VIEW or ORG_MANAGE
 * Tenant: scoped to the session tenant
 * Isolation: cross-tenant target group access returns 404
 */

import { NextResponse } from "next/server";
import { requireApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { resolveTargetGroup } from "@/lib/org/target-group-resolver";
import { parseTargetGroupRuleJson } from "@/lib/communication/zielgruppen/rule-document";
import { prisma } from "@/lib/db/prisma";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: RouteContext) {
  const access = await requireApiTenantPermissionContext([
    PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE,
  ]);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const { tenantId, permissionKeys } = access.context;
  const canViewContact = permissionKeys.includes(PERMISSIONS.PEOPLE_CONTACT_VIEW) ||
    permissionKeys.includes(PERMISSIONS.PEOPLE_CONTACT_MANAGE);

  const { id } = await params;

  // Verify existence and tenant isolation before resolution
  const group = await prisma.targetGroup.findFirst({
    where: { id, tenantId, status: "ACTIVE" },
    select: { id: true, ruleJson: true },
  });
  if (!group) return NextResponse.json({ error: "Zielgruppe nicht gefunden." }, { status: 404 });

  if (group.ruleJson !== null && parseTargetGroupRuleJson(group.ruleJson).schemaVersion === null) {
    return NextResponse.json({ error: "Ungültige Zieldefinition." }, { status: 422 });
  }

  const result = await resolveTargetGroup(id, tenantId);
  if (!result) return NextResponse.json({ error: "Zielgruppe kann mit diesem Kontext nicht aufgelöst werden." }, { status: 422 });

  return NextResponse.json({ result: { ...result, members: result.members.map(m => ({ ...m, email: canViewContact ? m.email : null })) } }, { headers: { "Cache-Control": "private, no-store" } });
}
