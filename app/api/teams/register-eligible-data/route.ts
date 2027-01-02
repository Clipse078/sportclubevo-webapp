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
import { readTeamRegistrationEligibleData } from "@/lib/teams/team-registration-eligible-data";

export async function GET() {
  const result = await readTeamRegistrationEligibleData();
  const headers = { "Cache-Control": "private, no-store" };
  return result.ok
    ? NextResponse.json(result.data, { headers })
    : NextResponse.json({ error: result.error }, { status: result.status, headers });
}
