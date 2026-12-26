import { NextResponse } from "next/server";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { requireApiActorTenantPermission } from "@/lib/permissions/require-api-actor-tenant-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { commitClubEventComposerDraft } from "@/lib/club-events/composer/club-event-commit-service";
import { resolvePersonIdForUser } from "@/lib/sce/activity-governance/persistence/resolve-person-id";
import { resolvePersonEffectiveActivityGovernance } from "@/lib/sce/activity-governance/persistence/resolve-person-effective-governance";
import type { ClubEventComposerDraftPayload } from "@/lib/club-events/composer/club-event-composer-draft-types";

export async function POST(request: Request) {
  const access = await requireApiActorTenantPermission(PERMISSIONS.EVENTS_MANAGE);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const tenant = await getActiveTenant();
  if (!access.actorUserId || !tenant || tenant.id !== access.session.user.activeTenantId) {
    return NextResponse.json({ error: "Kein gültiger Vereinskontext." }, { status: 403 });
  }

  const personId = await resolvePersonIdForUser(tenant.id, access.actorUserId);
  if (!personId) {
    return NextResponse.json(
      { error: "Keine Personenzuordnung für diesen Benutzer." },
      { status: 403 },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    draftId?: string | null;
    payload?: ClubEventComposerDraftPayload;
  } | null;

  if (!body?.payload) {
    return NextResponse.json({ error: "Veranstaltungsdaten fehlen." }, { status: 400 });
  }

  const permissions = await getRequestEffectivePermissions(access.actorUserId, tenant.id);
  if (!permissions.tenant.includes(PERMISSIONS.EVENTS_MANAGE)) {
    return NextResponse.json({ error: "Keine Berechtigung zum Erstellen." }, { status: 403 });
  }
  const held = new Set(
    Object.values(PERMISSIONS).filter((key) => permissions.tenant.includes(key)),
  );

  const effectiveGovernance = await resolvePersonEffectiveActivityGovernance({
    tenantId: tenant.id,
    personId,
    activityType: "CLUB_EVENT",
    heldPermissions: held,
  });

  if (!effectiveGovernance.mayCreate) {
    return NextResponse.json({ error: "Keine Berechtigung zum Erstellen." }, { status: 403 });
  }

  try {
    const result = await commitClubEventComposerDraft({
      tenantId: tenant.id,
      actorUserId: access.actorUserId,
      actorPersonId: personId,
      timezone: tenant.timezone ?? "Europe/Zurich",
      payload: body.payload,
      draftId: body.draftId,
      effectiveGovernance,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Speichern fehlgeschlagen." },
      { status: 400 },
    );
  }
}
