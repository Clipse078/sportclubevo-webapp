import { NextResponse } from "next/server";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiActorTenantPermission } from "@/lib/permissions/require-api-actor-tenant-permission";
import { recordClubEventApprovalDecision } from "@/lib/club-events/composer/club-event-approval-service";
import { resolvePersonIdForUser } from "@/lib/sce/activity-governance/persistence/resolve-person-id";

export async function POST(request: Request) {
  const access = await requireApiActorTenantPermission(PERMISSIONS.ACTIVITIES_CLUB_EVENT_APPROVE);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const tenant = await getActiveTenant();
  if (!access.actorUserId || !tenant || tenant.id !== access.session.user.activeTenantId) {
    return NextResponse.json({ error: "Kein gültiger Vereinskontext." }, { status: 403 });
  }

  const personId = await resolvePersonIdForUser(tenant.id, access.actorUserId);
  if (!personId) {
    return NextResponse.json({ error: "Keine Personenzuordnung." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    revisionId?: string;
    decision?: "APPROVE" | "REQUEST_CHANGES" | "REJECT";
    comment?: string;
  } | null;

  if (typeof body?.revisionId !== "string" || !body.revisionId.trim() ||
      !body.decision || !["APPROVE", "REQUEST_CHANGES", "REJECT"].includes(body.decision) ||
      (body.comment !== undefined && typeof body.comment !== "string")) {
    return NextResponse.json({ error: "revisionId und decision sind erforderlich." }, { status: 400 });
  }

  const result = await recordClubEventApprovalDecision({
    tenantId: tenant.id,
    revisionId: body.revisionId,
    approverPersonId: personId,
    decision: body.decision,
    comment: body.comment,
    actorUserId: access.actorUserId,
    timezone: tenant.timezone ?? "Europe/Zurich",
    approverHeldApprovePermission: true,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
