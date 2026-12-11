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

const DETERMINISTIC = process.env.SCE_SPIELDETAILS_BROWSER_DETERMINISTIC !== "0";
const RUN = DETERMINISTIC ? "deterministic-e2e" : `spieldetails-br-${Date.now()}`;
const FIXED_TENANT_KEY = "spieldetails-browser-e2e-deterministic";
const EMAIL = DETERMINISTIC
  ? "spieldetails-browser-e2e@fixture.local"
  : `spieldetails-browser-${RUN}@fixture.local`;
const PASSWORD = process.env.SCE_SPIELDETAILS_BROWSER_PASSWORD?.trim() || "SpieldetailsBrowserE2eFixture";
/** Stable external match id for deterministic SFV mapping (browser probes). */
const DESIGNATED_EXTERNAL_MATCH_ID = 88199001;
const PROVIDER = "SFV";
const EXTERNAL_SEASON_ID = 2027;
const PROVIDER_HOME_TEAM_ID = 88101;
const PROVIDER_AWAY_TEAM_ID = 88102;
const EXTERNAL_MATCH_ID = DESIGNATED_EXTERNAL_MATCH_ID;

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
  let user = await prisma.user.findUnique({ where: { email: EMAIL } });
  if (user && (!user.isActive || !(await bcrypt.compare(PASSWORD, user.passwordHash)))) {
    throw new Error("The fixture account is inactive or has different credentials. Use a fresh disposable test database.");
  }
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

  let tenant = DETERMINISTIC
    ? await prisma.tenant.findUnique({ where: { key: FIXED_TENANT_KEY } })
    : null;
  if (DETERMINISTIC && tenant) {
    await prisma.event.deleteMany({ where: { tenantId: tenant.id } });
  }

  if (!tenant) {
    tenant = await prisma.tenant.create({
      data: {
        key: DETERMINISTIC ? FIXED_TENANT_KEY : `key-${RUN}`,
        name: "Spieldetails Browser Club",
        timezone: "Europe/Zurich",
        locale: "de-CH",
      },
    });
  }

  let designatedTeam = DETERMINISTIC
    ? await prisma.team.findFirst({
        where: { tenantId: tenant.id, slug: "spieldetails-home-deterministic-e2e" },
      })
    : null;
  let awayTeam = DETERMINISTIC
    ? await prisma.team.findFirst({
        where: { tenantId: tenant.id, slug: "spieldetails-away-deterministic-e2e" },
      })
    : null;

  if (!designatedTeam) {
    designatedTeam = await prisma.team.create({
      data: {
        tenantId: tenant.id,
        name: "1. Mannschaft",
        slug: DETERMINISTIC ? "spieldetails-home-deterministic-e2e" : `spieldetails-home-${RUN}`,
        category: "AKTIVE",
        isActive: true,
      },
    });
  }

  if (!awayTeam) {
    awayTeam = await prisma.team.create({
      data: {
        tenantId: tenant.id,
        name: "FC Gastverein Mit Ausgesprochen Langem Vereinsnamen",
        slug: DETERMINISTIC ? "spieldetails-away-deterministic-e2e" : `spieldetails-away-${RUN}`,
        category: "AKTIVE",
        isActive: true,
      },
    });
  }

  const teamSeason =
    (await prisma.teamSeason.findFirst({
      where: { teamId: designatedTeam.id, seasonId: season.id },
    })) ??
    (await prisma.teamSeason.create({
      data: {
        teamId: designatedTeam.id,
        seasonId: season.id,
        displayName: designatedTeam.name,
        status: "ACTIVE",
      },
    }));

  const teamMappingUnique = (externalTeamId: number, teamId: string) => ({
    where: {
      tenantId_provider_externalTeamId_externalSeasonId: {
        tenantId: tenant.id,
        provider: PROVIDER,
        externalTeamId,
        externalSeasonId: EXTERNAL_SEASON_ID,
      },
    },
    create: {
      tenantId: tenant.id,
      teamId,
      provider: PROVIDER,
      externalTeamId,
      externalSeasonId: EXTERNAL_SEASON_ID,
      providerIsActive: true,
      lastSyncedAt: new Date(),
    },
    update: { teamId, providerIsActive: true, lastSyncedAt: new Date() },
  });

  await prisma.teamExternalMapping.upsert(
    teamMappingUnique(PROVIDER_HOME_TEAM_ID, designatedTeam.id),
  );
  await prisma.teamExternalMapping.upsert(teamMappingUnique(PROVIDER_AWAY_TEAM_ID, awayTeam.id));

  await prisma.tenantSfvConfig.upsert({
    where: { tenantId: tenant.id },
    create: {
      tenantId: tenant.id,
      clubId: 483,
      defaultSeasonId: EXTERNAL_SEASON_ID,
      enabled: true,
      spieldetailsTeamId: designatedTeam.id,
    },
    update: {
      enabled: true,
      spieldetailsTeamId: designatedTeam.id,
      defaultSeasonId: EXTERNAL_SEASON_ID,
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

  if (!user) {
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    user = await prisma.user.create({
      data: {
        email: EMAIL,
        firstName: "Spieldetails",
        lastName: "Browser",
        passwordHash,
        isActive: true,
      },
    });
  }

  if (DETERMINISTIC) {
    await prisma.tenantMembership.updateMany({
      where: { userId: user.id, tenantId: { not: tenant.id } },
      data: { isActive: false },
    });
  }

  await prisma.tenantMembership.upsert({
    where: { tenantId_userId: { tenantId: tenant.id, userId: user.id } },
    create: {
      tenantId: tenant.id,
      userId: user.id,
      isActive: true,
      joinedAt: new Date("2000-01-01T00:00:00.000Z"),
    },
    update: {
      isActive: true,
      joinedAt: new Date("2000-01-01T00:00:00.000Z"),
    },
  });

  let role = await prisma.role.findFirst({
    where: { tenantId: tenant.id, key: `role_${RUN}` },
  });
  if (!role) {
    role = await prisma.role.create({
      data: {
        tenantId: tenant.id,
        scope: "TENANT",
        key: `role_${RUN}`,
        name: "Spieldetails browser",
      },
    });
  }

  for (const key of [PERMISSIONS.EVENTS_VIEW, PERMISSIONS.TEAMS_VIEW]) {
    const perm = await prisma.permission.findUnique({ where: { key } });
    if (!perm) throw new Error(`missing ${key}`);
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
      create: { roleId: role.id, permissionId: perm.id },
      update: {},
    });
  }

  const existingUserRole = await prisma.userRole.findFirst({
    where: { tenantId: tenant.id, userId: user.id, roleId: role.id },
  });
  if (!existingUserRole) {
    await prisma.userRole.create({
      data: { tenantId: tenant.id, userId: user.id, roleId: role.id },
    });
  }

  let secondTeam = DETERMINISTIC
    ? await prisma.team.findFirst({
        where: { tenantId: tenant.id, slug: "spieldetails-second-deterministic-e2e" },
      })
    : null;
  if (!secondTeam) {
    secondTeam = await prisma.team.create({
      data: {
        tenantId: tenant.id,
        name: "2. Mannschaft",
        slug: DETERMINISTIC ? "spieldetails-second-deterministic-e2e" : `spieldetails-second-${RUN}`,
        category: "AKTIVE",
        isActive: true,
      },
    });
  }

  const secondTeamSeason =
    (await prisma.teamSeason.findFirst({
      where: { teamId: secondTeam.id, seasonId: season.id },
    })) ??
    (await prisma.teamSeason.create({
      data: {
        teamId: secondTeam.id,
        seasonId: season.id,
        displayName: secondTeam.name,
        status: "ACTIVE",
      },
    }));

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

  let juniorTeam = DETERMINISTIC
    ? await prisma.team.findFirst({
        where: { tenantId: tenant.id, slug: "spieldetails-junior-deterministic-e2e" },
      })
    : null;
  if (!juniorTeam) {
    juniorTeam = await prisma.team.create({
      data: {
        tenantId: tenant.id,
        name: "Junioren F1",
        slug: DETERMINISTIC ? "spieldetails-junior-deterministic-e2e" : `spieldetails-junior-${RUN}`,
        category: "JUNIOREN",
        isActive: true,
      },
    });
  }

  const juniorTeamSeason =
    (await prisma.teamSeason.findFirst({
      where: { teamId: juniorTeam.id, seasonId: season.id },
    })) ??
    (await prisma.teamSeason.create({
      data: {
        teamId: juniorTeam.id,
        seasonId: season.id,
        displayName: juniorTeam.name,
        status: "ACTIVE",
      },
    }));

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