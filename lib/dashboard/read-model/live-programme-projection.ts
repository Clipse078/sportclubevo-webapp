import type { PersonalContext } from "@/lib/dashboard/personal-context/types";
import type { PersonalProgrammeItem } from "@/lib/personal-agenda/personal-programme-types";
import {
  enrichPersonalProgrammeItemsTenantBranding,
  loadTenantProgrammeBranding,
} from "@/lib/personal-agenda/tenant-programme-branding";
import { filterMeetingProgrammeItemsForLiveActor } from "@/lib/personal-agenda/meeting-projection-access";
import { filterTrainingProgrammeItemsForLiveActor } from "@/lib/personal-agenda/live-training-programme-access";
import { filterMatchProgrammeItemsForLiveActor } from "@/lib/programme-engine/person-match-relevance";
import { filterTournamentProgrammeItemsForLiveActor } from "@/lib/programme-engine/person-tournament-relevance";
import { getActorContext } from "@/lib/visibility/get-actor-context";

/** Revalidate independent stored resource types together, never allowing one
 * source's successful read to authorize another. Keep original row order,
 * preserve identity (not just ids), and reject the whole read on any failure.
 * The caller still checks fresh relationships and participation scope after
 * hydration, before publishing any projection. */
export async function loadLiveDashboardProgrammeProjection(
  items: PersonalProgrammeItem[],
  context: PersonalContext,
  permissionKeys: readonly string[],
): Promise<{ items: PersonalProgrammeItem[]; matchChanged: boolean }> {
  const matches = items.filter(item => item.sourceType === "MATCH");
  const meetings = items.filter(item => item.sourceType === "MEETING");
  const training = items.filter(item => item.sourceType === "TRAINING");
  const tournaments = items.filter(item => item.sourceType === "TOURNAMENT");

  const [meetingRows, trainingRows, matchRows, tournamentRows] = await Promise.all([
    meetings.length ? (async () => {
      const [branding, actor] = await Promise.all([
        loadTenantProgrammeBranding(context.tenantId),
        getActorContext({
          id: context.userId, roleKeys: [], permissionKeys: [...permissionKeys],
        }, context.tenantId),
      ]);
      const visible = await filterMeetingProgrammeItemsForLiveActor(meetings, actor);
      return { visible, enriched: enrichPersonalProgrammeItemsTenantBranding(visible, branding) };
    })() : Promise.resolve({ visible: [], enriched: [] }),
    training.length ? filterTrainingProgrammeItemsForLiveActor(training, context, permissionKeys) : Promise.resolve([]),
    matches.length ? filterMatchProgrammeItemsForLiveActor(matches, context, permissionKeys) : Promise.resolve([]),
    tournaments.length ? filterTournamentProgrammeItemsForLiveActor(tournaments, context, permissionKeys) : Promise.resolve([]),
  ]);

  const visible = new Map<PersonalProgrammeItem, PersonalProgrammeItem>();
  for (const row of [...trainingRows, ...matchRows, ...tournamentRows]) visible.set(row, row);
  meetingRows.visible.forEach((row, index) => visible.set(row, meetingRows.enriched[index]));

  return {
    items: items.flatMap(row => {
      if (row.sourceType === "MEETING" || row.sourceType === "TRAINING" ||
          row.sourceType === "MATCH" || row.sourceType === "TOURNAMENT") {
        const allowed = visible.get(row);
        return allowed ? [allowed] : [];
      }
      // Existing event kinds still go through applyLiveAuthorizationToProjection.
      return [row];
    }),
    matchChanged: matchRows.length < matches.length,
  };
}
