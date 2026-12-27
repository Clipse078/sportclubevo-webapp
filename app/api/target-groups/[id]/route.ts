import { zielgruppeActorFromSession } from "@/lib/communication/zielgruppen/mutation-authority";
import { NextRequest, NextResponse } from "next/server";
import { OrgUnitStatus } from "@prisma/client";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getTenantFromSession } from "@/lib/tenants/queries";
import {
  getZielgruppeForManagement,
  updateZielgruppe,
  archiveZielgruppe,
  ZielgruppeManagementError,
} from "@/lib/communication/zielgruppen/management-service";
import type { ZielgruppeEditorDefinition } from "@/lib/communication/zielgruppen/editor-model";

type RouteContext = { params: Promise<{ id: string }> };

async function requireZielgruppenManageApi() {
  return requireApiPermission(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE);
}

async function requireZielgruppenViewApi() {
  const manage = await requireApiPermission(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE);
  if (manage.ok) return manage;
  const view = await requireApiPermission(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_VIEW);
  if (view.ok) return view;
  return requireApiPermission(PERMISSIONS.ORG_VIEW);
}

export async function GET(_req: NextRequest, { params }: RouteContext) {
  const access = await requireZielgruppenViewApi();
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const activeTenantId = access.session.user?.activeTenantId;
  if (!activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  const tenant = await getTenantFromSession(activeTenantId);
  if (!tenant) return NextResponse.json({ error: "Standard-Tenant nicht gefunden." }, { status: 500 });

  const { id } = await params;
  const targetGroup = await getZielgruppeForManagement(tenant.id, id);
  if (!targetGroup) return NextResponse.json({ error: "Zielgruppe nicht gefunden." }, { status: 404 });

  return NextResponse.json({ targetGroup },{headers:{"Cache-Control":"private, no-store"}});
}

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const access = await requireZielgruppenManageApi();
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const activeTenantId = access.session.user?.activeTenantId;
  if (!activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  const tenant = await getTenantFromSession(activeTenantId);
  if (!tenant) return NextResponse.json({ error: "Standard-Tenant nicht gefunden." }, { status: 500 });
  const actor = zielgruppeActorFromSession(access.session.user, tenant.key);
  if (!actor) return NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });

  const { id } = await params;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Eingabe prüfen." }, { status: 400 });

  if ("status" in body && !Object.values(OrgUnitStatus).includes(body.status)) return NextResponse.json({error:"Status prüfen."},{status:400});
  if ("expectedUpdatedAt" in body && typeof body.expectedUpdatedAt !== "string") return NextResponse.json({error:"Version prüfen."},{status:400});
  if (!["name","description","status","definition"].some(field=>field in body)) return NextResponse.json({error:"Keine Änderung angegeben."},{status:400});

  try {
    const updated = await updateZielgruppe({
      tenantId: tenant.id,
      actor,
      targetGroupId: id,
      expectedUpdatedAt:body.expectedUpdatedAt,
      name: "name" in body ? body.name : undefined,
      description: "description" in body ? body.description : undefined,
      status:
        "status" in body && Object.values(OrgUnitStatus).includes(body.status)
          ? (body.status as OrgUnitStatus)
          : undefined,
      definition: body?.definition as ZielgruppeEditorDefinition | undefined,
    });
    return NextResponse.json({
      targetGroup: {
        id: updated.id,
        key: updated.key,
        name: updated.name,
        status: updated.status,
        updatedAt: updated.updatedAt,
      },
    });
  } catch (e) {
    if (e instanceof ZielgruppeManagementError) {
      const statusCode =
        e.code === "CONFLICT" ? 409 : e.code === "FORBIDDEN" ? 403 : e.code === "NOT_FOUND" ? 404 : 400;
      return NextResponse.json({ error: e.message }, { status: statusCode });
    }
    return NextResponse.json({ error: "Zielgruppe konnte nicht aktualisiert werden." }, { status: 500 });
  }
}

/** Soft-delete: archive (preserves historical references). */
export async function DELETE(_req: NextRequest, { params }: RouteContext) {
  const access = await requireZielgruppenManageApi();
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const activeTenantId = access.session.user?.activeTenantId;
  if (!activeTenantId) return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  const tenant = await getTenantFromSession(activeTenantId);
  if (!tenant) return NextResponse.json({ error: "Standard-Tenant nicht gefunden." }, { status: 500 });
  const actor = zielgruppeActorFromSession(access.session.user, tenant.key);
  if (!actor) return NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });

  const { id } = await params;

  try {
    await archiveZielgruppe(tenant.id, id, actor);
    return NextResponse.json({ message: "Zielgruppe archiviert." });
  } catch (e) {
    if (e instanceof ZielgruppeManagementError) {
      return NextResponse.json({ error: e.message }, { status: e.code === "NOT_FOUND" ? 404 : e.code === "FORBIDDEN" ? 403 : e.code === "CONFLICT" ? 409 : 400 });
    }
    return NextResponse.json({ error: "Archivierung fehlgeschlagen." }, { status: 500 });
  }
}
