/**
 * GET/PUT /api/admin/users/[userId]/permission-overrides
 *
 * Tenant-wide individual ALLOW/DENY permission exceptions for a member.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import {
  readOverrideReview,
  OverrideReviewConflict,
  type PermissionOverrideInput,
  syncUserPermissionOverrides,
  UserPermissionOverrideError,
} from "@/lib/admin/people-access/user-permission-overrides";

import { isSerializationFailure } from "@/lib/consent/transaction-retry";

type RouteContext = { params: Promise<{ userId: string }> };

export async function GET(_req: NextRequest, { params }: RouteContext) {
  const access = await requireApiPermission(PERMISSIONS.USERS_MANAGE);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenantId = access.session.user?.activeTenantId;
  if (!tenantId) {
    return NextResponse.json({ error: "Kein Mandanten-Kontext in der Sitzung." }, { status: 403 });
  }

  const { userId } = await params;
  const review = await readOverrideReview(tenantId, userId);
  if (!review) return NextResponse.json({ error: "Benutzer nicht gefunden." }, { status: 404 });
  return NextResponse.json(review, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  const access = await requireApiPermission(PERMISSIONS.USERS_MANAGE);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenantId = access.session.user?.activeTenantId;
  const actorUserId = access.session.user?.effectiveUserId ?? access.session.user?.id;
  if (!tenantId || !actorUserId) {
    return NextResponse.json({ error: "Kein Mandanten-Kontext in der Sitzung." }, { status: 403 });
  }

  const { userId } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Anfrage-Inhalt." }, { status: 400 });
  }

  // A partial list cannot safely express a replacement or an intentional reset.
  const invalid = () => NextResponse.json({ error: "Bitte die vollständige Auswahl neu laden." }, { status: 400 });
  if (!body || typeof body !== "object") return invalid();
  const { revision, overrides } = body as Record<string, unknown>;
  if (typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision) || !Array.isArray(overrides)) return invalid();
  const keys = new Set<string>();
  const rows: PermissionOverrideInput[] = [];
  for (const row of overrides) {
    if (!row || typeof row !== "object" || typeof row.permissionKey !== "string" ||
        !row.permissionKey || row.permissionKey.trim() !== row.permissionKey || keys.has(row.permissionKey) ||
        (row.effect !== "ALLOW" && row.effect !== "DENY")) return invalid();
    keys.add(row.permissionKey);
    rows.push({ permissionKey: row.permissionKey, effect: row.effect });
  }

  try {
    const saved = await syncUserPermissionOverrides({
      tenantId, userId, actorUserId, overrides: rows, revision,
    });
    return NextResponse.json({ success: true, revision: saved.revision });
  } catch (error) {
    if (error instanceof OverrideReviewConflict || isSerializationFailure(error)) {
      return NextResponse.json({ error: "Die Rechte haben sich geändert. Bitte neu laden und erneut prüfen." }, { status: 409 });
    }
    if (error instanceof UserPermissionOverrideError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json({ error: "Die Änderung konnte nicht gespeichert werden." }, { status: 500 });
  }
}
