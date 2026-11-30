/**
 * Disposable Postgres fixture for SFV Spieldetails browser regression (real routes).
 * Prints JSON: { tenantId, teamId, eventId, email, password, resultateMonthParam }
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { EventSource, EventStatus, EventType, PermissionModule } from "@prisma/client";

import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { assertSafeTestDatabase } from "@/lib/test/safe-test-database";
import { MATCHCENTER_DEFAULT_TIMEZONE } from "@/lib/matchcenter/month-range";
import { monthParamFromDate } from "@/lib/matchcenter/spielplan-schedule-scope";

const RUN = `spieldetails-br-${Date.now()}`;
const EMAIL = `spieldetails-browser-${RUN}@fixture.local`;
const PASSWORD = process.env.SCE_SPIELDETAILS_BROWSER_PASSWORD?.trim() || "SpieldetailsBrowserE2eFixture";
const PROVIDER = "SFV";
const EXTERNAL_SEASON_ID = 2027;
const PROVIDER_HOME_TEAM_ID = 88101;
const PROVIDER_AWAY_TEAM_ID = 88102;
const EXTERNAL_MATCH_ID = 88199001;

const PERMISSION_DEFS: Array<{ key: string; module: PermissionModule }> = [
  { key: PERMISSIONS.EVENTS_VIEW, module: PermissionModule.EVENTS },
  { key: PERMISSIONS.TEAMS_VIEW, module: PermissionModule.TEAMS },
];

async function ensurePermissions() {
  for (const { key, module } of PERMISSION_DEFS) {
    await prisma.permission.upsert({
      where: { key },
      create: {
        key,
        name: key,
        module,
        scope: "TENANT",
        grantableByAdmin: true,
      },
      update: {},
    });
  }
}

async function main() {
  assertSafeTestDatabase();
  await ensurePermissions();

  const matchStart = new Date("2026-11-15T13:00:00.000Z");
  let season = await prisma.season.findFirst({
    where: {
      isActive: true,
      startDate: { lte: matchStart },
      endDate: { gte: matchStart },
    },
    orderBy: { startDate: "desc" },
  });
  if (!season) {
    await prisma.season.updateMany({ data: { isActive: false } });
    season = await prisma.season.create({
      data: {
        key: `season-${RUN}`,
        name: "2026/2027 (browser)",
        startDate: new Date("2026-07-01T00:00:00.000Z"),
        endDate: new Date("2027-06-30T00:00:00.000Z"),
        isActive: true,
      },
    });
  }

  const tenant = await prisma.tenant.create({
    data: {
      key: `key-${RUN}`,
      name: "Spieldetails Browser Club",
      timezone: "Europe/Zurich",
      locale: "de-CH",
    },
  });

  const designatedTeam = await prisma.team.create({
    data: {
      tenantId: tenant.id,
      name: "1. Mannschaft",
      slug: `spieldetails-home-${RUN}`,
      category: "AKTIVE",
      isActive: true,
    },
  });

  const awayTeam = await prisma.team.create({
    data: {
      tenantId: tenant.id,
      name: "FC Gastverein Mit Ausgesprochen Langem Vereinsnamen",
      slug: `spieldetails-away-${RUN}`,
      category: "AKTIVE",
      isActive: true,
    },
  });

  const teamSeason = await prisma.teamSeason.create({
    data: {
      teamId: designatedTeam.id,
      seasonId: season.id,
      displayName: designatedTeam.name,
      status: "ACTIVE",
    },
  });

  await prisma.teamExternalMapping.create({
    data: {
      tenantId: tenant.id,
      teamId: designatedTeam.id,
      provider: PROVIDER,
      externalTeamId: PROVIDER_HOME_TEAM_ID,
      externalSeasonId: EXTERNAL_SEASON_ID,
      providerIsActive: true,
      lastSyncedAt: new Date(),
    },
  });

  await prisma.teamExternalMapping.create({
    data: {
      tenantId: tenant.id,
      teamId: awayTeam.id,
      provider: PROVIDER,
      externalTeamId: PROVIDER_AWAY_TEAM_ID,
      externalSeasonId: EXTERNAL_SEASON_ID,
      providerIsActive: true,
      lastSyncedAt: new Date(),
    },
  });

  await prisma.tenantSfvConfig.create({
    data: {
      tenantId: tenant.id,
      clubId: 483,
      defaultSeasonId: EXTERNAL_SEASON_ID,
      enabled: true,
      spieldetailsTeamId: designatedTeam.id,
    },
  });

  const resultateMonthParam = monthParamFromDate(matchStart, MATCHCENTER_DEFAULT_TIMEZONE);

  const event = await prisma.event.create({
    data: {
      tenantId: tenant.id,
      seasonId: season.id,
      teamId: designatedTeam.id,
      teamSeasonId: teamSeason.id,
      type: EventType.MATCH,
      source: EventSource.SFV,
      status: EventStatus.COMPLETED,
      title: "Heimspiel Spieldetails Browser",
      startAt: matchStart,
      endAt: new Date(matchStart.getTime() + 2 * 60 * 60 * 1000),
      homeAway: "HOME",
      opponentName: awayTeam.name,
    },
  });

  await prisma.matchExternalMapping.create({
    data: {
      tenantId: tenant.id,
      eventId: event.id,
      provider: PROVIDER,
      externalMatchId: EXTERNAL_MATCH_ID,
      externalSeasonId: EXTERNAL_SEASON_ID,
      providerHomeTeamId: PROVIDER_HOME_TEAM_ID,
      providerAwayTeamId: PROVIDER_AWAY_TEAM_ID,
      homeTeamId: designatedTeam.id,
      awayTeamId: awayTeam.id,
      providerHomeTeamName: designatedTeam.name,
      providerAwayTeamName: awayTeam.name,
      scoreHome: 2,
      scoreAway: 1,
      providerMatchStateName: "Played",
      lastSyncedAt: new Date(),
    },
  });

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const user = await prisma.user.create({
    data: {
      email: EMAIL,
      firstName: "Spieldetails",
      lastName: "Browser",
      passwordHash,
      isActive: true,
    },
  });

  await prisma.tenantMembership.create({
    data: { tenantId: tenant.id, userId: user.id, isActive: true },
  });

  const role = await prisma.role.create({
    data: {
      tenantId: tenant.id,
      scope: "TENANT",
      key: `role_${RUN}`,
      name: "Spieldetails browser",
    },
  });

  for (const key of [PERMISSIONS.EVENTS_VIEW, PERMISSIONS.TEAMS_VIEW]) {
    const perm = await prisma.permission.findUnique({ where: { key } });
    if (!perm) throw new Error(`missing ${key}`);
    await prisma.rolePermission.create({
      data: { roleId: role.id, permissionId: perm.id },
    });
  }

  await prisma.userRole.create({
    data: { tenantId: tenant.id, userId: user.id, roleId: role.id },
  });

  const secondTeam = await prisma.team.create({
    data: {
      tenantId: tenant.id,
      name: "2. Mannschaft",
      slug: `spieldetails-second-${RUN}`,
      category: "AKTIVE",
      isActive: true,
    },
  });

  const secondTeamSeason = await prisma.teamSeason.create({
    data: {
      teamId: secondTeam.id,
      seasonId: season.id,
      displayName: secondTeam.name,
      status: "ACTIVE",
    },
  });

  const secondEvent = await prisma.event.create({
    data: {
      tenantId: tenant.id,
      seasonId: season.id,
      teamId: secondTeam.id,
      teamSeasonId: secondTeamSeason.id,
      type: EventType.MATCH,
      source: EventSource.SFV,
      status: EventStatus.COMPLETED,
      title: "Zweite Mannschaft Resultat",
      startAt: matchStart,
      endAt: new Date(matchStart.getTime() + 2 * 60 * 60 * 1000),
      homeAway: "HOME",
      opponentName: "FC Reserve Gegner",
    },
  });

  await prisma.matchExternalMapping.create({
    data: {
      tenantId: tenant.id,
      eventId: secondEvent.id,
      provider: PROVIDER,
      externalMatchId: EXTERNAL_MATCH_ID + 1,
      externalSeasonId: EXTERNAL_SEASON_ID,
      providerHomeTeamId: 88103,
      providerAwayTeamId: 88104,
      scoreHome: 1,
      scoreAway: 1,
      providerMatchStateName: "Played",
      lastSyncedAt: new Date(),
    },
  });

  const juniorTeam = await prisma.team.create({
    data: {
      tenantId: tenant.id,
      name: "Junioren F1",
      slug: `spieldetails-junior-${RUN}`,
      category: "JUNIOREN",
      isActive: true,
    },
  });

  const juniorTeamSeason = await prisma.teamSeason.create({
    data: {
      teamId: juniorTeam.id,
      seasonId: season.id,
      displayName: juniorTeam.name,
      status: "ACTIVE",
    },
  });

  const juniorEvent = await prisma.event.create({
    data: {
      tenantId: tenant.id,
      seasonId: season.id,
      teamId: juniorTeam.id,
      teamSeasonId: juniorTeamSeason.id,
      type: EventType.MATCH,
      source: EventSource.SFV,
      status: EventStatus.COMPLETED,
      title: "Junioren Auswärtsspiel",
      startAt: matchStart,
      endAt: new Date(matchStart.getTime() + 2 * 60 * 60 * 1000),
      homeAway: "AWAY",
      opponentName: "FC Junior Gegner",
    },
  });

  await prisma.matchExternalMapping.create({
    data: {
      tenantId: tenant.id,
      eventId: juniorEvent.id,
      provider: PROVIDER,
      externalMatchId: EXTERNAL_MATCH_ID + 2,
      externalSeasonId: EXTERNAL_SEASON_ID,
      providerHomeTeamId: PROVIDER_AWAY_TEAM_ID,
      providerAwayTeamId: 88103,
      scoreHome: 0,
      scoreAway: 3,
      providerMatchStateName: "Played",
      lastSyncedAt: new Date(),
    },
  });

  const fixture = {
    tenantId: tenant.id,
    teamId: designatedTeam.id,
    eventId: event.id,
    designatedEventId: event.id,
    secondTeamId: secondTeam.id,
    secondTeamEventId: secondEvent.id,
    juniorTeamId: juniorTeam.id,
    juniorEventId: juniorEvent.id,
    email: EMAIL,
    password: PASSWORD,
    resultateMonthParam,
    matchStartAt: matchStart.toISOString(),
    spieldetailsPagePath: `/dashboard/matchcenter/${event.id}/spieldetails?from=matchcenter-resultate&month=${resultateMonthParam}`,
    activityEventPath: `/dashboard/activity/event/${event.id}`,
  };

  process.stdout.write(`${JSON.stringify(fixture)}\n`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });