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
import { prisma } from "@/lib/db/prisma";
import { seasonEditor } from "@/lib/teams/team-season-write";
import { getTenantFromSession } from "@/lib/tenants/queries";
import { getEligibleOrgUnitsForTeamSeason } from "@/lib/teams/team-season-service";
import {
  getRegistrationEligibleSeasons,
  getExistingTeamsForTenant,
  getUnmappedFederationTeams,
} from "@/lib/teams/team-registration-service";
import { getEligibleCompetitions } from "@/lib/competitions/queries";

export async function GET() {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const editor = seasonEditor(access.session.user);
  if (!editor) return NextResponse.json({ error: "Eigene aktive Mitgliedschaft erforderlich." }, {status: 403});
  const tenant = await getTenantFromSession(editor.tenantId);
  if (!tenant) {
    return NextResponse.json(
      { error: "Mandant nicht gefunden." },
      { status: 400 },
    );
  }

  if (tenant.id !== editor.tenantId || tenant.status !== "ACTIVE") return NextResponse.json({ error: "Aktiver Mandant erforderlich." }, {status: 403});

  const [seasons, orgUnits, existingTeams, unmappedFederationTeams, eligibleCompetitions, membershipDefaults, sport] =
    await Promise.all([
      getRegistrationEligibleSeasons(),
      getEligibleOrgUnitsForTeamSeason(tenant.id),
      getExistingTeamsForTenant(tenant.id),
      getUnmappedFederationTeams(tenant.id),
      getEligibleCompetitions(tenant.id),
      prisma.orgUnit.findMany({ where: {tenantId: tenant.id, status: "ACTIVE"}, select: {id: true, defaultMembershipCategory: {select: {name: true, tenantId: true, archivedAt: true}}} }),
      prisma.tenant.findUnique({where: {id: tenant.id}, select: {sportCategory: true}}),
    ]);

  const categories = new Map(membershipDefaults.map(unit => [unit.id, unit.defaultMembershipCategory]));
  return NextResponse.json({
    seasons,
    orgUnits: orgUnits.map(unit => { const category = categories.get(unit.id); return {...unit, defaultMembershipName: category?.tenantId === tenant.id && !category.archivedAt ? category.name : null}; }),
    sportLabel: sport?.sportCategory ?? null,
    existingTeams,
    unmappedFederationTeams,
    eligibleCompetitions,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
