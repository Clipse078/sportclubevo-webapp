import { prisma } from "@/lib/db/prisma";

export type EventListFilter = "ALL" | "MATCH" | "TOURNAMENT" | "TRAINING" | "OTHER";

function eventTenantScope(tenantId: string) {
  return { tenantId, OR: [{ teamId: null }, { team: { tenantId } }] };
}

/** Keep the overview in parallel with the season picker. The result size
 * depends on the number of seasons and event types, never the roster size.
 * Unassigned events cannot contribute to a selected season. */
export async function getEventSeasonCounts(tenantId: string) {
  return prisma.event.groupBy({
    by: ["seasonId", "type"],
    where: { ...eventTenantScope(tenantId), seasonId: { not: null } },
    _count: { _all: true },
  });
}

export async function getEventsListData(
  tenantId: string,
  filter: EventListFilter = "ALL",
) {
  const where = {
    ...eventTenantScope(tenantId),
    ...(filter === "ALL" ? {} : { type: filter }),
  };

  const events = await prisma.event.findMany({
    where,
    orderBy: [
      { startAt: "asc" },
      { sortOrder: "asc" },
      { createdAt: "desc" },
    ],
    select: {
      id: true,
      title: true,
      description: true,
      location: true,
      startAt: true,
      endAt: true,
      type: true,
      source: true,
      status: true,
      websiteVisible: true,
      infoboardVisible: true,
      homepageVisible: true,
      wochenplanVisible: true,
      trainingsplanVisible: true,
      teamPageVisible: true,
      opponentName: true,
      organizerName: true,
      competitionLabel: true,
      homeAway: true,
      resultLabel: true,
      season: {
        select: {
          id: true,
          key: true,
          name: true,
        },
      },
      team: {
        select: {
          id: true,
          name: true,
          slug: true,
          category: true,
          ageGroup: true,
        },
      },
    },
  });

  return events;
}
