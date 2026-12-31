import type { Prisma, PrismaClient } from "@prisma/client";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { mayReadOwnTeamBudget, type OwnTeamBudgetActor } from "./own-team-budget";

type Db = Prisma.TransactionClient | PrismaClient;
const LIMIT = 50;
export type OwnTeamBudgetOption = { id: string; teamId: string; name: string; seasonName: string };
/** Current membership, explicit grant, exact current ACTIVE trainer allocation on the
 * user's own person. A legacy team membership, an old season, or a stale session cannot qualify. */
export async function ownTeamBudgetScope(db: Db, actor: OwnTeamBudgetActor): Promise<{ options: OwnTeamBudgetOption[]; timezone: string } | null> {
  const member = await db.tenantMembership.findFirst({
    where: { id: actor.membershipId, tenantId: actor.tenantId, userId: actor.userId, isActive: true,
      user: { isActive: true }, tenant: { status: "ACTIVE" } },
    select: { tenant: { select: { key: true, timezone: true } } },
  });
  if (!member) return null;
  const fresh = await readFreshRecordSources(db, { tenantId: actor.tenantId, tenantKey: member.tenant.key, userId: actor.userId });
  if (!fresh || !mayReadOwnTeamBudget(fresh.tenant, fresh.denied)) return null;
  const rows = await db.trainerTeamMember.findMany({
    where: { status: "ACTIVE", person: { tenantId: actor.tenantId, userId: actor.userId, isActive: true,
      user: { isActive: true, tenantMemberships: { some: { id: actor.membershipId, tenantId: actor.tenantId, isActive: true } } } },
      teamSeason: { status: "ACTIVE", season: { isActive: true }, team: { tenantId: actor.tenantId, isActive: true } } },
    select: { teamSeason: { select: { id: true, teamId: true, displayName: true, season: { select: { name: true } } } } },
    orderBy: { teamSeasonId: "asc" }, take: LIMIT + 1,
  });
  if (rows.length > LIMIT) return null;
  const options = [...new Map(rows.map(({ teamSeason: season }) => [season.id, { id: season.id, teamId: season.teamId, name: season.displayName, seasonName: season.season.name }])).values()];
  return { options, timezone: member.tenant.timezone || "Europe/Zurich" };
}
export async function hasOwnTeamBudgetScope(db: Db, actor: OwnTeamBudgetActor, teamSeasonId: string) {
  if (!teamSeasonId || teamSeasonId.length > 128) return false;
  return (await ownTeamBudgetScope(db, actor))?.options.some(option => option.id === teamSeasonId) === true;
}
