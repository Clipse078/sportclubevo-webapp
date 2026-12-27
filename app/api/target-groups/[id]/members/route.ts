import { parseTargetGroupRuleJson } from "@/lib/communication/zielgruppen/rule-document";
import { savedRuleContainsRestrictedAudience, hasRestrictedSavedAudience } from "@/lib/communication/zielgruppen/saved-sponsor-scope";
/**
 * Phase C — TargetGroup Members API
 *
 * GET /api/target-groups/:id/members
 *
 * Returns the full resolved member list for a TargetGroup including display names,
 * emails, member types, and attribution (which rule clause included them).
 *
 * Auth: ORG_VIEW or ORG_MANAGE
 * Tenant: scoped to the session tenant
 * Isolation: cross-tenant target group access returns 404
 */

import { NextResponse } from "next/server";
import { requireApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { resolveTargetGroup } from "@/lib/org/target-group-resolver";
import { prisma } from "@/lib/db/prisma";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: RouteContext) {
  const access = await requireApiTenantPermissionContext([
    PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE,
  ]);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const { tenantId, actorUserId } = access.context;

  const { id } = await params;

  // Verify existence and tenant isolation
  const group = await prisma.targetGroup.findFirst({
    where: { id, tenantId, status: "ACTIVE" },
    select: { id: true, name: true, ruleJson:true, updatedAt:true },
  });
  if (!group || savedRuleContainsRestrictedAudience(group.ruleJson) || await hasRestrictedSavedAudience(tenantId,parseTargetGroupRuleJson(group.ruleJson).audience)) {
    return NextResponse.json({ error: "Zielgruppe nicht gefunden." }, { status: 404 });
  }

  const result = await resolveTargetGroup(id, tenantId);
  if (!result) return NextResponse.json({ error: "Zielgruppe kann mit diesem Kontext nicht aufgelöst werden." }, { status: 422 });

  const latest = await requireApiTenantPermissionContext([PERMISSIONS.ORG_VIEW,PERMISSIONS.ORG_MANAGE]);
  if (!latest.ok || latest.context.tenantId!==tenantId || latest.context.actorUserId!==actorUserId) return NextResponse.json({error:"Forbidden"},{status:403});
  const canViewContact = latest.context.permissionKeys.includes(PERMISSIONS.PEOPLE_CONTACT_VIEW) || latest.context.permissionKeys.includes(PERMISSIONS.PEOPLE_CONTACT_MANAGE);
  return NextResponse.json({
    targetGroupId: result.targetGroupId,
    targetGroupName: group.name,
    memberCount: result.memberCount,
    members: result.members.map(m => ({ ...m, email: canViewContact ? m.email : null })),
    resolvedAt: result.resolvedAt,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
