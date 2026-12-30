import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { ROUTE_PERMISSION_SETS } from "@/lib/permissions/route-permission-sets";
import { resolveTeamBirthYearEligibility } from "@/lib/teams/player-birth-year-eligibility";

export async function GET(request: NextRequest) {
  const access = await requireApiTenantPermissionContext(ROUTE_PERMISSION_SETS.PEOPLE_SEARCH);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const { tenantId } = access.context;

  try {
    const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
    const mode = request.nextUrl.searchParams.get("mode")?.trim() ?? "any";
    const teamSeasonId = request.nextUrl.searchParams.get("teamSeasonId")?.trim() ?? "";

    if (query.length < 2) {
      return NextResponse.json([]);
    }

    // Limit the number of expensive name predicates, while keeping exact
    // phone, email, and display-name matching for existing clients.
    if (query.length > 160) {
      return NextResponse.json({ error: "Suchbegriff ist zu lang." }, { status: 400 });
    }
    const nameParts = query.split(/\s+/u);
    const splitName: Prisma.PersonWhereInput[] =
      nameParts.length > 1 && nameParts.length <= 8
        ? [{ AND: nameParts.map(part => ({ OR: [
          { firstName: { contains: part, mode: "insensitive" } },
          { lastName: { contains: part, mode: "insensitive" } },
          { displayName: { contains: part, mode: "insensitive" } },
        ] })) }]
        : [];

    if (!["any", "player", "trainer"].includes(mode)) {
      return NextResponse.json({ error: "Ungültiger Suchmodus." }, { status: 400 });
    }

    // Filter in the database before limiting. A common surname can match
    // more than 100 existing members or players from other birth years.
    const eligibility: Prisma.PersonWhereInput = {};
    if (teamSeasonId && (mode === "player" || mode === "trainer")) {
      const teamSeason = await prisma.teamSeason.findFirst({
        where: {
          id: teamSeasonId,
          status: "ACTIVE",
          team: { tenantId, isActive: true },
        },
        select: {
          season: { select: { startDate: true } },
          team: { select: { ageGroup: true } },
        },
      });
      if (!teamSeason) {
        return NextResponse.json({ error: "Team-Saison nicht gefunden." }, { status: 404 });
      }

      if (mode === "player") {
        eligibility.playerSquadMembers = { none: { teamSeasonId, status: "ACTIVE" } };
        const rule = resolveTeamBirthYearEligibility({
          categoryCode: teamSeason.team.ageGroup,
          seasonStartDate: teamSeason.season.startDate,
        });
        if (rule.mode === "JUNIOR_BIRTH_YEAR") {
          // Missing dates stay visible for completion in the onboarding sheet.
          eligibility.AND = {
            OR: [
              { dateOfBirth: null },
              ...rule.allowedBirthYears.map(year => ({
                dateOfBirth: {
                  gte: new Date(Date.UTC(year, 0, 1)),
                  lt: new Date(Date.UTC(year + 1, 0, 1)),
                },
              })),
            ],
          };
        }
      } else {
        eligibility.trainerTeamMembers = { none: { teamSeasonId, status: "ACTIVE" } };
      }
    } else if (mode === "player") {
      eligibility.isPlayer = true;
      eligibility.dateOfBirth = { not: null };
    } else if (mode === "trainer") {
      eligibility.isTrainer = true;
    }

    const people = await prisma.person.findMany({
      where: {
        tenantId,
        isActive: true,
        ...eligibility,
        OR: [
          { firstName: { contains: query, mode: "insensitive" } },
          { lastName: { contains: query, mode: "insensitive" } },
          { displayName: { contains: query, mode: "insensitive" } },
          { email: { contains: query, mode: "insensitive" } },
          { phone: { contains: query, mode: "insensitive" } },
          ...splitName,
        ],
      },
      orderBy: [
        { lastName: "asc" },
        { firstName: "asc" },
        { id: "asc" },
      ],
      take: 20,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        displayName: true,
        imageUrl: true,
        email: true,
        phone: true,
        dateOfBirth: true,
        isActive: true,
        isPlayer: true,
        isTrainer: true,
      },
    });

    return NextResponse.json(people, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json(
      { error: "Personensuche konnte nicht geladen werden." },
      { status: 500 }
    );
  }
}
