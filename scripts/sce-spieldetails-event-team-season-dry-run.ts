/**
 * Read-only dry run: COMPLETED first-team MATCH events with null teamSeasonId.
 * Reports unambiguous TeamSeason resolution candidates — does not write.
 *
 * Usage: DRY_RUN=1 npx tsx scripts/sce-spieldetails-event-team-season-dry-run.ts
 */
import "dotenv/config";

import { prisma } from "@/lib/db/prisma";
import { resolveTeamSeasonIdForTeamAndSeason } from "@/lib/planning/resolve-team-season-id";

const DRY_RUN = process.env.DRY_RUN !== "0";
const TENANT_KEY = process.env.SCE_TENANT_KEY?.trim() || "fc-allschwil";
const LIMIT = Number(process.env.SCE_SPIELDETAILS_BACKFILL_LIMIT ?? "200");

async function main(): Promise<void> {
  const tenant = await prisma.tenant.findUnique({
    where: { key: TENANT_KEY },
    select: { id: true, key: true },
  });
  if (!tenant) {
    console.log(JSON.stringify({ error: "TENANT_NOT_FOUND", tenantKey: TENANT_KEY }, null, 2));
    process.exit(2);
  }

  const designated = await prisma.tenantSfvConfig.findUnique({
    where: { tenantId: tenant.id },
    select: { spieldetailsTeamId: true },
  });

  const events = await prisma.event.findMany({
    where: {
      tenantId: tenant.id,
      type: "MATCH",
      status: "COMPLETED",
      teamSeasonId: null,
      teamId: designated?.spieldetailsTeamId ?? undefined,
    },
    select: {
      id: true,
      title: true,
      teamId: true,
      seasonId: true,
      startAt: true,
      matchExternalMapping: { select: { externalMatchId: true, provider: true } },
    },
    orderBy: { startAt: "desc" },
    take: LIMIT,
  });

  const candidates: Array<{
    eventId: string;
    title: string;
    resolvedTeamSeasonId: string | null;
    ambiguous: boolean;
    hasSfvMapping: boolean;
  }> = [];

  for (const event of events) {
    const resolved = await resolveTeamSeasonIdForTeamAndSeason(tenant.id, event.teamId, event.seasonId);
    let ambiguous = false;
    if (!resolved && event.teamId && event.seasonId) {
      const count = await prisma.teamSeason.count({
        where: { teamId: event.teamId, seasonId: event.seasonId, team: { tenantId: tenant.id } },
      });
      ambiguous = count > 1;
    }

    candidates.push({
      eventId: event.id,
      title: event.title,
      resolvedTeamSeasonId: resolved,
      ambiguous,
      hasSfvMapping:
        event.matchExternalMapping?.provider === "SFV" &&
        (event.matchExternalMapping?.externalMatchId ?? 0) > 0,
    });
  }

  const summary = {
    dryRun: DRY_RUN,
    tenantKey: tenant.key,
    designatedTeamId: designated?.spieldetailsTeamId ?? null,
    scanned: events.length,
    resolvable: candidates.filter((row) => row.resolvedTeamSeasonId && !row.ambiguous).length,
    ambiguous: candidates.filter((row) => row.ambiguous).length,
    unresolved: candidates.filter((row) => !row.resolvedTeamSeasonId && !row.ambiguous).length,
    sample: candidates.slice(0, 25),
  };

  console.log(JSON.stringify(summary, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });