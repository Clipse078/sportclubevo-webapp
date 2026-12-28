import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { trainingSeriesPublishedVisibilityWhere } from "@/lib/training/training-published-visibility";
import { canActorReadEventType, type PersonalEventProjectionActor } from "./event-projection-access";
import type { PersonalProgrammeItem } from "./personal-programme-types";
import type { PersonalContext } from "@/lib/dashboard/personal-context/types";
import { getPersonallyRelevantTeamSeasonIds, resolvePersonalTeamIdForTeamSeason } from "@/lib/dashboard/personal-context/relevance";

type PublishedTrainingRef = {
  id: string;
  teamSeasonId: string;
  trainingSeriesId: string;
  teamSeason: { teamId: string; team: { orgUnitId: string | null } };
  trainingSeries: { teamSeasonId: string };
};

/** Current identity-only read for the member-facing personal programme.
 * Cancellation and postponement remain visible; removed occurrences and
 * unapproved/archived series do not. Independent planning is a separate path.
 */
export async function loadPublishedPersonalTrainingRefs(
  actor: PersonalEventProjectionActor,
  sessionIds: readonly string[],
  teamSeasonIds: readonly string[],
): Promise<Map<string, PublishedTrainingRef>> {
  if (!sessionIds.length || !teamSeasonIds.length || !canActorReadEventType(actor, "TRAINING")) return new Map();
  const rows = await prisma.trainingSession.findMany({
    where: {
      tenantId: actor.tenantId, id: { in: [...new Set(sessionIds)] },
      status: { not: "RECURRENCE_REMOVED" },
      teamSeasonId: { in: [...new Set(teamSeasonIds)] },
      teamSeason: {
        status: "ACTIVE", ...currentTeamSeasonWhere(),
        team: { tenantId: actor.tenantId, isActive: true, tenant: { status: "ACTIVE" } },
      },
      trainingSeries: {
        tenantId: actor.tenantId, teamSeasonId: { in: [...new Set(teamSeasonIds)] },
        ...trainingSeriesPublishedVisibilityWhere(),
      },
    },
    select: {
      id: true, teamSeasonId: true, trainingSeriesId: true,
      teamSeason: { select: { teamId: true, team: { select: { orgUnitId: true } } } },
      trainingSeries: { select: { teamSeasonId: true } },
    },
  });
  return new Map(rows.filter(row => row.trainingSeries.teamSeasonId === row.teamSeasonId)
    .map(row => [row.id, row]));
}

const PREFIX = "training-session:";

/** Stored titles, labels and links cannot authorize a resource. Require
 * the current exact team-season and the stored presentation's original team.
 */
export async function filterTrainingProgrammeItemsForLiveActor(
  items: PersonalProgrammeItem[],
  context: PersonalContext,
  permissionKeys: readonly string[],
): Promise<PersonalProgrammeItem[]> {
  const candidates = items.filter(item => item.sourceType === "TRAINING");
  if (!candidates.length) return items;
  const refs = await loadPublishedPersonalTrainingRefs(
    { tenantId: context.tenantId, userId: context.userId, permissionKeys: [...permissionKeys] },
    candidates.flatMap(item => item.id.startsWith(PREFIX) ? [item.id.slice(PREFIX.length)] : []),
    getPersonallyRelevantTeamSeasonIds(context),
  );
  return items.filter(item => {
    if (item.sourceType !== "TRAINING") return true;
    if (!item.id.startsWith(PREFIX) || !item.programmeScopeTeamId) return false;
    const current = refs.get(item.id.slice(PREFIX.length));
    return current != null && current.teamSeason.teamId === item.programmeScopeTeamId &&
      resolvePersonalTeamIdForTeamSeason(context, current.teamSeasonId) === current.teamSeason.teamId;
  });
}
