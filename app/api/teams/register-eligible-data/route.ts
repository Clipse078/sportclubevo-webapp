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
import { readTeamRegistrationEligibility } from "@/lib/teams/team-registration-eligibility";

export async function GET() {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const result = await readTeamRegistrationEligibility(access.session.user);
  if (!result.ok) return NextResponse.json({error:result.error},{status:result.status});
  return NextResponse.json(result.data, { headers: { "Cache-Control": "private, no-store" } });
}
