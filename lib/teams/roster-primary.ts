import "server-only";
import { Prisma } from "@prisma/client";

type Db = Pick<Prisma.TransactionClient, "$queryRaw" | "$executeRaw">;
type SeasonScope = { tenantId: string; seasonId: string };

export type RosterPrimary = {
  personId: string;
  teamSeasonId: string;
  teamId: string;
  name: string;
  available: boolean;
};

export async function supportsRosterPrimary(db: Db) {
  const [schema] = await db.$queryRaw<{ available: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = '"PlayerSquadMember"'::regclass
        AND conname = 'PlayerSquadMember_primary_team_season_fkey'
    ) AS available`;
  return schema?.available === true;
}

export async function readRosterPrimaries(db: Db, scope: SeasonScope, personIds: string[]) {
  if (personIds.length === 0) return [];
  return db.$queryRaw<RosterPrimary[]>`
    SELECT member."personId", member."teamSeasonId", season."teamId", season."displayName" AS name,
      (team."isActive" AND season."status" = 'ACTIVE'
        AND tenant."status" = 'ACTIVE' AND person."isActive" AND person."isPlayer"
        AND member."status" IN ('ACTIVE', 'ABSENT', 'INJURED')) AS available
    FROM "PlayerSquadMember" member
    JOIN "Person" person ON person.id = member."personId" AND person."tenantId" = ${scope.tenantId}
    JOIN "TeamSeason" season ON season.id = member."teamSeasonId" AND season."seasonId" = ${scope.seasonId}
    JOIN "Team" team ON team.id = season."teamId" AND team."tenantId" = ${scope.tenantId}
    JOIN "Tenant" tenant ON tenant.id = team."tenantId"
    WHERE member."rosterPrimarySeasonId" = ${scope.seasonId}
      AND member."personId" IN (${Prisma.join(personIds)})`;
}

/** Run inside the serializable roster transaction so a failed designation rolls back the old marker. */
export async function assignRosterPrimary(db: Prisma.TransactionClient, scope: SeasonScope & { teamSeasonId: string; personId: string }) {
  await db.$executeRaw`
    UPDATE "PlayerSquadMember" member
    SET "rosterPrimarySeasonId" = NULL, "updatedAt" = clock_timestamp()
    FROM "Person" person, "TeamSeason" season, "Team" team
    WHERE person.id = member."personId" AND person."tenantId" = ${scope.tenantId}
      AND season.id = member."teamSeasonId" AND season."seasonId" = ${scope.seasonId}
      AND team.id = season."teamId" AND team."tenantId" = ${scope.tenantId}
      AND member."personId" = ${scope.personId} AND member."rosterPrimarySeasonId" = ${scope.seasonId}
      AND member."teamSeasonId" <> ${scope.teamSeasonId}`;

  const updated = await db.$executeRaw`
    UPDATE "PlayerSquadMember" member
    SET "rosterPrimarySeasonId" = ${scope.seasonId}, "updatedAt" = clock_timestamp()
    FROM "Person" person, "TeamSeason" season, "Team" team, "Season" period, "Tenant" tenant
    WHERE person.id = member."personId" AND person."tenantId" = ${scope.tenantId}
      AND person."isActive" AND person."isPlayer"
      AND season.id = member."teamSeasonId" AND season."seasonId" = ${scope.seasonId} AND season."status" = 'ACTIVE'
      AND period.id = season."seasonId" AND period."isActive"
      AND team.id = season."teamId" AND team."tenantId" = ${scope.tenantId} AND team."isActive"
      AND tenant.id = team."tenantId" AND tenant."status" = 'ACTIVE'
      AND member."personId" = ${scope.personId} AND member."teamSeasonId" = ${scope.teamSeasonId}
      AND member."status" IN ('ACTIVE', 'ABSENT', 'INJURED')`;
  if (updated !== 1) throw new Error("Primary team assignment changed");
}

/** Future-season planning may designate a new primary only. Never clear or
 * replace another affiliation or use the current-season transfer operation. */
export async function assignPlannedRosterPrimary(db: Db, scope: SeasonScope & {
  fromSeasonId: string; teamSeasonId: string; personId: string; status?: "ACTIVE" | "INJURED" | "ABSENT";
}) {
  const status = scope.status ?? "ACTIVE";
  if (!["ACTIVE", "INJURED", "ABSENT"].includes(status)) throw new Error("Invalid planned status");
  const updated = await db.$executeRaw`
    UPDATE "PlayerSquadMember" member
    SET "rosterPrimarySeasonId" = ${scope.seasonId}, "updatedAt" = clock_timestamp()
    FROM "Person" person, "TeamSeason" season, "Team" team, "Season" period, "Season" source, "Tenant" tenant
    WHERE person.id = member."personId" AND person."tenantId" = ${scope.tenantId}
      AND person."isActive" AND person."isPlayer"
      AND season.id = member."teamSeasonId" AND season."seasonId" = ${scope.seasonId} AND season."status" = 'ACTIVE'
      AND period.id = season."seasonId" AND NOT period."isActive"
      AND source.id = ${scope.fromSeasonId} AND source."isActive" AND period."startDate" > source."startDate"
      AND team.id = season."teamId" AND team."tenantId" = ${scope.tenantId} AND team."isActive"
      AND tenant.id = team."tenantId" AND tenant."status" = 'ACTIVE'
      AND member."personId" = ${scope.personId} AND member."teamSeasonId" = ${scope.teamSeasonId}
      AND member."rosterPrimarySeasonId" IS NULL
      AND member."status"::text = ${status}
      AND NOT member."isWebsiteVisible"
      AND NOT EXISTS (
        SELECT 1 FROM "PlayerSquadMember" other
        JOIN "TeamSeason" placement ON placement.id = other."teamSeasonId"
        JOIN "Team" placed ON placed.id = placement."teamId" AND placed."tenantId" = ${scope.tenantId}
        WHERE other."personId" = member."personId" AND placement."seasonId" = ${scope.seasonId}
        AND other.id <> member.id AND (other."rosterPrimarySeasonId" = ${scope.seasonId}
          OR other."status" IN ('ACTIVE', 'ABSENT', 'INJURED'))
      )`;
  if (updated !== 1) throw new Error("Future roster changed");
}
