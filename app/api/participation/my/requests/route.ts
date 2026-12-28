import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireOwnAccountMembership } from "@/lib/auth/require-own-account-membership";
import { isOwnAccountMembershipActive } from "@/lib/auth/active-tenant-membership";
import { getAuthorizedPersonIdsForUser } from "@/lib/participation/authorization";
import { getMyUpcomingParticipationRequests } from "@/lib/participation/queries";
import { selfServiceParticipationRosterWhere } from "@/lib/participation/self-service-roster-scope";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export async function GET() {
  const own = await requireOwnAccountMembership();
  if (!own.ok) {
    return NextResponse.json({ error: own.error }, { status: own.status, headers });
  }
  const { scope } = own;
  const { tenantId, userId } = scope;
  const personIds = await getAuthorizedPersonIdsForUser(tenantId, userId);
  const requests = await getMyUpcomingParticipationRequests(tenantId, personIds);

  // A grant/roster may change while the event projection is being read.
  // Withhold rows whose exact subject/team pair is no longer authorized.
  // This recheck does not establish legal guardianship: the existing domain
  // authority service and its separate verified-guardian release gate remain.
  const currentPeople = requests.length ? await getAuthorizedPersonIdsForUser(tenantId, userId) : [];
  const teams = [...new Set(requests.map(row => row.teamSeasonId))];
  const currentRoster = currentPeople.length && teams.length ? await prisma.playerSquadMember.findMany({
    where: {
      ...selfServiceParticipationRosterWhere(tenantId),
      personId: { in: currentPeople },
      teamSeasonId: { in: teams },
    },
    select: { personId: true, teamSeasonId: true },
  }) : [];
  const allowed = new Map<string, Set<string>>();
  for (const row of currentRoster) {
    const teams = allowed.get(row.personId) ?? new Set<string>();
    teams.add(row.teamSeasonId);
    allowed.set(row.personId, teams);
  }
  if (!(await isOwnAccountMembershipActive(prisma, scope))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  }

  return NextResponse.json({
    requests: requests.filter(row => allowed.get(row.personId)?.has(row.teamSeasonId)),
  }, { headers });
}
