import { NextResponse } from "next/server";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { staffCommand } from "@/lib/teams/staff";
import { changeStaff } from "@/lib/teams/staff-service";

export async function POST(request: Request, context: {
  params: Promise<{ teamId: string; teamSeasonId: string }>;
}) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const user = access.session.user;
  const { id: actor, activeTenantId: tenantId, activeMembershipId: membershipId } = user;
  if (!actor || !tenantId || !membershipId || user.isImpersonating ||
      (user.actorUserId && user.actorUserId !== actor) || (user.effectiveUserId && user.effectiveUserId !== actor)) {
    return NextResponse.json({ error: "Kein Zugriff." }, { status: 403 });
  }
  const parsed = staffCommand.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Ungültige Angaben." }, { status: 400 });
  const { teamId, teamSeasonId } = await context.params;
  const status = await changeStaff({ tenantId, teamId, teamSeasonId, membershipId }, actor, parsed.data);
  if (status === 200) return NextResponse.json({ ok: true });
  const error = status === 409 ? "Rolle bereits vergeben oder inzwischen geändert. Bitte neu laden."
    : status === 403 ? "Keine Berechtigung für diese Änderung. Eigene Rechte können nicht erweitert werden."
    : "Person oder Team-Saison nicht verfügbar.";
  return NextResponse.json({ error }, { status });
}
