import { prisma } from "@/lib/db/prisma";
import type { MatchSquadPlayerPresentation, MatchSquadViewModel } from "./types";

export async function withPlanningNotes(squad: MatchSquadViewModel, tenantId: string) {
  const ids = [...squad.selected, ...squad.remaining].map(player => player.personId);
  if (!ids.length || !squad.teamSeasonId || !squad.teamId || !tenantId) return squad;
  const rows = await prisma.playerSquadMember.findMany({
    where: {
      teamSeasonId: squad.teamSeasonId,
      teamSeason: { teamId: squad.teamId, status: "ACTIVE", team: { tenantId, isActive: true } },
      person: { tenantId, isActive: true, isPlayer: true },
      status: { in: ["ACTIVE", "ABSENT", "INJURED"] },
      personId: { in: ids }, showInMatchPlan: true,
    },
    select: { personId: true, remarks: true },
  });
  const notes = new Map(rows.map(row => [row.personId, row.remarks?.trim()]));
  function attach(player: MatchSquadPlayerPresentation) {
    const planningNote = notes.get(player.personId);
    return planningNote ? { ...player, planningNote } : player;
  }
  return { ...squad, selected: squad.selected.map(attach), remaining: squad.remaining.map(attach) };
}
