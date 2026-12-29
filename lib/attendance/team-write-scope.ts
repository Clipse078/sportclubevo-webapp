import { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { CURRENT_ROSTER_PLAYER_STATUSES } from "@/lib/teams/player-squad-structural-filter";
import {
  AttendanceEventNotFoundError, AttendanceTenantMismatchError, AttendanceValidationError,
} from "./errors";
import type { AttendanceEventRef } from "./types";

/** Server identity and the access path already verified by the route. */
export type AttendanceActor = Readonly<{
  userId: string;
  actorUserId: string;
  membershipId: string;
  teamId: string;
  manager: boolean;
}>;

export async function lockAttendanceScope(
  tx: Prisma.TransactionClient, tenantId: string, actor: AttendanceActor,
  teamSeasonId: string, event: AttendanceEventRef, people: string[],
) {
  // Stabilize the exact membership and seasonal allocation. A replacement
  // membership or a different capability must not take over a pending save.
  const staff = actor.manager ? Prisma.empty : Prisma.sql`
    JOIN "Person" staff ON staff."tenantId" = club.id AND staff."userId" = account.id AND staff."isActive"
    JOIN "TeamStaffAssignment" assignment ON assignment."personId" = staff.id
      AND assignment."teamSeasonId" = allocation.id AND assignment."recordAttendance"`;
  const [owner] = await tx.$queryRaw<{ key: string; seasonId: string }[]>`
    SELECT club.key, allocation."seasonId"
    FROM "TenantMembership" membership
    JOIN "Tenant" club ON club.id = membership."tenantId" AND club.status = 'ACTIVE'
    JOIN "User" account ON account.id = membership."userId" AND account."isActive"
    JOIN "Team" team ON team."tenantId" = club.id AND team."isActive"
    JOIN "TeamSeason" allocation ON allocation."teamId" = team.id AND allocation.status = 'ACTIVE'
    JOIN "Season" season ON season.id = allocation."seasonId" AND season."isActive"
    ${staff}
    WHERE club.id = ${tenantId} AND membership.id = ${actor.membershipId} AND membership."isActive"
      AND account.id = ${actor.userId} AND team.id = ${actor.teamId} AND allocation.id = ${teamSeasonId}
    FOR SHARE`;
  if (!owner) throw new AttendanceTenantMismatchError("Kein Zugriff.");
  const rights = await readFreshRecordSources(tx, { tenantId, tenantKey: owner.key, userId: actor.userId });
  const required = actor.manager ? PERMISSIONS.TEAMS_MANAGE : PERMISSIONS.TEAMS_VIEW;
  if (!rights?.tenant.includes(required) || rights.denied.has(required)) {
    throw new AttendanceTenantMismatchError("Kein Zugriff.");
  }

  // Current staff planning events do not require a public publication flag.
  const match = event.eventKind === "MATCH";
  const source = event.eventKind === "TRAINING" ? Prisma.sql`
    SELECT session.id FROM "TrainingSession" session
    JOIN "TrainingSeries" series ON series.id = session."trainingSeriesId"
      AND series."tenantId" = ${tenantId} AND series."teamSeasonId" = ${teamSeasonId}
    WHERE session.id = ${event.trainingSessionId} AND session."tenantId" = ${tenantId}
      AND session."teamSeasonId" = ${teamSeasonId} FOR SHARE`
    : Prisma.sql`
    SELECT e.id FROM "Event" e
    WHERE e.id = ${event.eventId} AND e."tenantId" = ${tenantId} AND e."teamId" = ${actor.teamId}
      AND ${match
        ? Prisma.sql`e.type = 'MATCH' AND e."seasonId" = ${owner.seasonId}
          AND (e."teamSeasonId" IS NULL OR e."teamSeasonId" = ${teamSeasonId})`
        : Prisma.sql`e.type = 'TOURNAMENT' AND e."teamSeasonId" = ${teamSeasonId}`}
    FOR SHARE`;
  if (event.eventKind === "CLUB_EVENT" || !(await tx.$queryRaw<{ id: string }[]>(source)).length) {
    throw new AttendanceEventNotFoundError("Teamtermin nicht gefunden.");
  }

  const eligible = await tx.$queryRaw<{ id: string }[]>`
    SELECT player.id FROM "PlayerSquadMember" roster
    JOIN "Person" player ON player.id = roster."personId" AND player."tenantId" = ${tenantId}
    WHERE roster."teamSeasonId" = ${teamSeasonId} AND roster."status"::text IN (${Prisma.join([...CURRENT_ROSTER_PLAYER_STATUSES])})
      AND player."isActive" AND player."isPlayer" AND player.id IN (${Prisma.join(people)})
    ORDER BY player.id FOR SHARE`;
  if (eligible.length !== people.length) {
    throw new AttendanceValidationError("Mindestens eine Person gehört nicht zum aktuellen Kader.");
  }
}
