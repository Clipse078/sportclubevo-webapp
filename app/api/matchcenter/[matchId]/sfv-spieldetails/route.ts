/**
 * GET /api/matchcenter/[matchId]/sfv-spieldetails
 *
 * Read-only, tenant-scoped SFV match-day details for completed first-team fixtures.
 * Resolves externalMatchId from MatchExternalMapping — never accepts provider IDs from clients.
 */

import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import {
  loadSfvSpieldetailsForMatch,
  mapSfvSpieldetailsAccessErrorToHttpStatus,
  SfvSpieldetailsAccessError,
} from "@/lib/matchcenter/sfv-spieldetails-service";

type Params = { params: Promise<{ matchId: string }> };

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: Params) {
  const auth = await requireApiAnyPermission([PERMISSIONS.EVENTS_VIEW, PERMISSIONS.EVENTS_MANAGE]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const tenantId = auth.session.user.activeTenantId;
  if (!tenantId) {
    return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  }

  const { matchId } = await params;

  try {
    const payload = await loadSfvSpieldetailsForMatch(tenantId, matchId);
    return NextResponse.json({ payload }, { status: 200 });
  } catch (error) {
    if (error instanceof SfvSpieldetailsAccessError) {
      return NextResponse.json(
        { error: error.message, code: error.reason },
        { status: mapSfvSpieldetailsAccessErrorToHttpStatus(error.reason) },
      );
    }
    console.error("[sfv-spieldetails]", error);
    return NextResponse.json(
      { error: "Spieldetails konnten nicht geladen werden.", code: "INTERNAL" },
      { status: 500 },
    );
  }
}