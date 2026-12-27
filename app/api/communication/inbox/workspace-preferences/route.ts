import type { NextResponse } from "next/server";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import type { NextRequest } from "next/server";
import { requireInboxTenantRoute } from "@/lib/communication/inbox/tenant-route-access";
import { INBOX_VIEW_PERMISSIONS } from "@/lib/communication/inbox/route-access";
import {
  loadCommunicationInboxWorkspacePreference,
  resetCommunicationInboxWorkspacePreference,
  saveCommunicationInboxWorkspacePreference,
} from "@/lib/communication/inbox/inbox-workspace-preference-service";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const actor = await requireInboxTenantRoute(INBOX_VIEW_PERMISSIONS);
  if (!actor.ok) return actor.response;

  const preference = await loadCommunicationInboxWorkspacePreference(
    actor.tenant.id,
    actor.userId,
  );
  return privateInboxJson({ preference });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const actor = await requireInboxTenantRoute(INBOX_VIEW_PERMISSIONS);
  if (!actor.ok) return actor.response;

  const payload: unknown = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return privateInboxJson({ error: "Ungültige Anfrage." }, 400);
  }
  const body = payload as Record<string, unknown>;
  if (body.tenantId && body.tenantId !== actor.tenant.id) {
    return privateInboxJson({ error: "Forbidden" }, 403);
  }

  const result = await saveCommunicationInboxWorkspacePreference(
    actor.tenant.id,
    actor.userId,
    {
      layout: body.layout,
      density: body.density,
      listSplitPercent: body.listSplitPercent,
    },
  );

  if (!result.ok) {
    return privateInboxJson({ error: result.code, message: result.message }, 400);
  }

  return privateInboxJson({ preference: result.preference });
}

export async function DELETE(): Promise<NextResponse> {
  const actor = await requireInboxTenantRoute(INBOX_VIEW_PERMISSIONS);
  if (!actor.ok) return actor.response;

  const preference = await resetCommunicationInboxWorkspacePreference(
    actor.tenant.id,
    actor.userId,
  );
  return privateInboxJson({ preference });
}
