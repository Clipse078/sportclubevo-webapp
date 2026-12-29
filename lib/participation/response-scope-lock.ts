import { Prisma } from "@prisma/client";
import type { OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import type { ParticipationResponseInput } from "./types";
import { ParticipationUnauthorizedError } from "./errors";

/**
 * Stabilize the existing authority rows until commit. These locks do not grant
 * permission. Re-run the canonical policies on the same connection after any
 * competing writer has finished. No unrelated roster or child is selected.
 */
export async function lockResponseScope(
  tx: Prisma.TransactionClient,
  scope: OwnAccountMembershipScope,
  actorPersonId: string,
  input: ParticipationResponseInput,
) {
  const guardian = input.responseSource === "PARENT";
  const relationship = guardian ? Prisma.sql`
    JOIN "GuardianRelationship" g ON g."tenantId" = club.id
      AND g."guardianPersonId" = actor.id AND g."childPersonId" = subject.id` : Prisma.empty;
  const event = input.event.eventKind === "TRAINING" ? Prisma.sql`
    JOIN "TrainingSession" session ON session.id = ${input.event.trainingSessionId}
      AND session."tenantId" = club.id AND session."teamSeasonId" = allocation.id
    JOIN "TrainingSeries" series ON series.id = session."trainingSeriesId"
      AND series."tenantId" = club.id AND series."teamSeasonId" = allocation.id`
    : Prisma.sql`
    JOIN "Event" e ON e.id = ${input.event.eventId} AND e."tenantId" = club.id AND e."teamId" = team.id`;
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT membership.id
    FROM "TenantMembership" membership
    JOIN "Tenant" club ON club.id = membership."tenantId"
    JOIN "User" account ON account.id = membership."userId"
    JOIN "Person" actor ON actor."userId" = account.id AND actor."tenantId" = club.id
    JOIN "Person" subject ON subject."tenantId" = club.id AND subject.id = ${input.personId}
    JOIN "PlayerSquadMember" roster ON roster."personId" = subject.id
    JOIN "TeamSeason" allocation ON allocation.id = roster."teamSeasonId"
    JOIN "Team" team ON team.id = allocation."teamId" AND team."tenantId" = club.id
    JOIN "Season" season ON season.id = allocation."seasonId"
    ${relationship}
    ${event}
    WHERE membership.id = ${scope.membershipId} AND club.id = ${scope.tenantId}
      AND account.id = ${scope.userId} AND actor.id = ${actorPersonId}
      AND allocation.id = ${input.teamSeasonId}
    FOR SHARE`;
  if (rows.length !== 1 || rows[0].id !== scope.membershipId) throw new ParticipationUnauthorizedError();
  if (guardian) {
    // A missing optional policy still uses the canonical tenant default.
    await tx.$queryRaw`SELECT id FROM "TenantCommunicationSafeguardingPolicy"
      WHERE "tenantId" = ${scope.tenantId} FOR SHARE`;
  }
}
