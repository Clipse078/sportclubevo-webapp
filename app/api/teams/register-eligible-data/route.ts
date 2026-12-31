/**
 * app/api/teams/register-eligible-data/route.ts
 *
 * GET /api/teams/register-eligible-data
 *
 * Returns data needed for the Team registration wizard:
 *   - seasons: all seasons with lifecycle status
 *   - orgUnits: eligible (active, tenant-scoped) org units
 *   - existingTeams: existing active teams in the tenant (for "reuse" flow)
 *   - unmappedFederationTeams: unmapped TeamExternalMapping rows (for Verband step)
 *   - eligibleCompetitions: non-archived competitions for the tenant (for Competition step)
 *
 * Requires: teams.manage permission
 */

import { NextResponse } from "next/server";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readTeamRegistrationEligibility, teamRegistrationScopeKey } from "@/lib/teams/team-registration-eligibility";

export async function GET(request: Request) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  // An optional-data fetch from an existing SSR form is bound to the exact
  // original actor/membership/tenant, including after a tenant switch in another tab.
  // Missing header is the existing full-data API contract, still permission-gated.
  const expected = request.headers.get("x-sce-team-registration-context");
  if(expected !== null && expected !== teamRegistrationScopeKey(access.session.user)) {
    return NextResponse.json({error:"Verwaltungskontext geändert. Bitte neu laden."},{status:409,headers:{"Cache-Control":"private, no-store"}});
  }
  const result = await readTeamRegistrationEligibility(access.session.user);
  if (!result.ok) return NextResponse.json({error:result.error},{status:result.status});
  return NextResponse.json(result.data, { headers: { "Cache-Control": "private, no-store" } });
}
