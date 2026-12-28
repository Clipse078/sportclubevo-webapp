import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireOwnAccountMembership } from "@/lib/auth/require-own-account-membership";
import { isOwnAccountMembershipActive } from "@/lib/auth/active-tenant-membership";
import { getAuthorizedPersonIdsForUser } from "@/lib/participation/authorization";
import { getMyUpcomingParticipationRequests } from "@/lib/participation/queries";
import { selfServiceParticipationRosterWhere } from "@/lib/participation/self-service-roster-scope";
import { isLiveSelfServiceEventRef, loadLiveSelfServiceEventRefs, type CurrentParticipationTeam } from "@/lib/participation/self-service-live-events";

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

  // A grant/roster or individual resource can change during projection.
  // Withhold rows whose resource or exact subject/team pair is no longer authorized.
  // This recheck does not establish legal guardianship: the existing domain
  // authority service and its separate verified-guardian release gate remain.
  // At most one identity-only query per resource kind, regardless of event count.
  // These IDs are from the server's initial authorised projection, not the
  // client. Recheck guardian authority, roster and account after the lookup.
  // Never fall back to stale rows if that resource check is unavailable.
  let liveEvents: Awaited<ReturnType<typeof loadLiveSelfServiceEventRefs>>;
  try {
    liveEvents = await loadLiveSelfServiceEventRefs(tenantId, requests);
  } catch {
    return NextResponse.json({ error: "Teilnahmen konnten nicht aktualisiert werden." }, { status: 503, headers });
  }
  const currentPeople = requests.length ? await getAuthorizedPersonIdsForUser(tenantId, userId) : [];
  const currentSubjectIds = new Set(currentPeople);
  const subjectRows = requests.filter(row => currentSubjectIds.has(row.personId));
  const teams = [...new Set(subjectRows.map(row => row.teamSeasonId))];
  const currentRoster = currentPeople.length && teams.length ? await prisma.playerSquadMember.findMany({
    where: {
      ...selfServiceParticipationRosterWhere(tenantId),
      personId: { in: currentPeople },
      teamSeasonId: { in: teams },
    },
    select: { personId: true, teamSeasonId: true, teamSeason: { select: { teamId: true, seasonId: true } } },
  }) : [];
  const allowed = new Map<string, Map<string, CurrentParticipationTeam>>();
  for (const row of currentRoster) {
    const teams = allowed.get(row.personId) ?? new Map<string, CurrentParticipationTeam>();
    teams.set(row.teamSeasonId, { teamSeasonId: row.teamSeasonId, ...row.teamSeason });
    allowed.set(row.personId, teams);
  }
  if (!(await isOwnAccountMembershipActive(prisma, scope))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  }

  return NextResponse.json({
    requests: subjectRows.filter(row => {
      const team = allowed.get(row.personId)?.get(row.teamSeasonId);
      return team != null && isLiveSelfServiceEventRef(row, team, liveEvents);
    }),
  }, { headers });
}
