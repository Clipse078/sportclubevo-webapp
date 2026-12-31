/**
 * app/api/teams/register/route.ts
 *
 * POST /api/teams/register
 *
 * Canonical Team registration endpoint for the TEAM-CREATE-01 wizard.
 *
 * Enforces:
 *   - Authentication (401 when not authenticated)
 *   - teams.manage permission (403 when unauthorized)
 *   - Tenant availability (400 when no tenant)
 *   - All domain rules via registerTeamSeason()
 *
 * Returns:
 *   201 { teamId, teamSeasonId, slug, createdTeamIdentity }
 *   400 validation error
 *   401 unauthenticated
 *   403 forbidden
 *   409 conflict (duplicate season, slug, federation mapping)
 *   500 server error
 */

import { NextRequest, NextResponse } from "next/server";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getTenantFromSession } from "@/lib/tenants/queries";
import { logAction } from "@/lib/audit/log-action";
import {
  registerTeamSeason,
  type RegisterTeamInput,
} from "@/lib/teams/team-registration-service";
import { ParticipationType } from "@prisma/client";
import { seasonEditor } from "@/lib/teams/team-season-write";
import { validOrderedUnits } from "@/lib/teams/team-registration-review";

export async function POST(request: NextRequest) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenant = await getTenantFromSession(access.session.user?.activeTenantId);
  if (!tenant) {
    return NextResponse.json(
      { error: "Mandant nicht gefunden. Bitte melde dich erneut an." },
      { status: 400 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Ungültiger Anfragekörper." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Ungültige Anfragedaten." }, { status: 400 });
  }

  const b = body as Record<string, unknown>;
  const mode = b.registrationMode;
  if (mode !== undefined && mode !== "ACTIVE" && mode !== "DRAFT") return NextResponse.json({ error: "Ungültiger Registrierungsstatus." }, { status: 400 });
  const editor = mode ? seasonEditor(access.session.user) : null;
  if (mode && (!editor || editor.tenantId !== tenant.id || tenant.status !== "ACTIVE")) return NextResponse.json({ error: "Eigene Sitzung im aktiven Mandanten erforderlich." }, { status: 403 });

  // ── Input extraction and basic coercion ──────────────────────────────────────

  const seasonId = typeof b.seasonId === "string" ? b.seasonId.trim() : "";
  if (!seasonId) {
    return NextResponse.json(
      { error: "Saison ist erforderlich." },
      { status: 400 },
    );
  }

  const rawOrgUnitIds = Array.isArray(b.orgUnitIds) ? b.orgUnitIds : [];
  const orgUnitIds = rawOrgUnitIds
    .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
    .map((id) => id.trim());

  if (mode && (rawOrgUnitIds.length !== orgUnitIds.length || !validOrderedUnits(orgUnitIds, b.primaryOrgUnitId))) return NextResponse.json({ error: "Eine eindeutige Hauptorganisationseinheit muss zuerst stehen." }, { status: 400 });
  if (orgUnitIds.length === 0) {
    return NextResponse.json(
      { error: "Mindestens eine Organisationseinheit ist erforderlich." },
      { status: 400 },
    );
  }

  const teamObj = b.team && typeof b.team === "object" ? (b.team as Record<string, unknown>) : {};
  const teamName = typeof teamObj.name === "string" ? teamObj.name.trim() : "";
  if (!teamName) {
    return NextResponse.json(
      { error: "Teamname ist erforderlich." },
      { status: 400 },
    );
  }

  const teamSlug =
    typeof teamObj.slug === "string" ? teamObj.slug.trim() || null : null;
  const teamShortName =
    typeof teamObj.shortName === "string" ? teamObj.shortName.trim() || null : null;
  // TEAM-IDENTITY-01: Team.alternativeName — tenant-owned, optional. Set only
  // at Team creation. Never derived from parsing `name`.
  const teamAlternativeName =
    typeof teamObj.alternativeName === "string"
      ? teamObj.alternativeName.trim() || null
      : null;
  const teamGenderGroup =
    typeof teamObj.genderGroup === "string" ? teamObj.genderGroup.trim() || null : null;
  const teamAgeGroup =
    typeof teamObj.ageGroup === "string" ? teamObj.ageGroup.trim() || null : null;
  const teamSortOrder =
    typeof teamObj.sortOrder === "number" && Number.isFinite(teamObj.sortOrder)
      ? teamObj.sortOrder
      : 0;

  const existingTeamId =
    typeof b.existingTeamId === "string" ? b.existingTeamId.trim() || null : null;

  // Public channels require an explicit boolean opt-in. Missing or malformed
  // values must never make a new season public.
  const websiteVisible = b.websiteVisible === true;
  const infoboardVisible = b.infoboardVisible === true;
  if (mode === "DRAFT" && (websiteVisible || infoboardVisible)) return NextResponse.json({ error: "Entwürfe bleiben intern." }, { status: 400 });
  if (mode && (typeof b.websiteVisible !== "boolean" || typeof b.infoboardVisible !== "boolean")) return NextResponse.json({ error: "Ungültige Veröffentlichungseinstellungen." }, { status: 400 });

  // ── Participation type (TEAM-CREATE-02) ───────────────────────────────────

  const rawParticipationType =
    typeof b.participationType === "string" ? b.participationType.trim() : "";
  const validParticipationTypes = Object.values(ParticipationType) as string[];

  if (!validParticipationTypes.includes(rawParticipationType)) {
    return NextResponse.json(
      {
        error: `Ungültiger Teilnahmetyp '${rawParticipationType}'. Gültige Werte: ${validParticipationTypes.join(", ")}.`,
      },
      { status: 400 },
    );
  }
  const participationType = rawParticipationType as ParticipationType;

  const { tournamentOnly, standingsEnabled } = b;
  if (
    (tournamentOnly !== undefined && typeof tournamentOnly !== "boolean") ||
    (standingsEnabled !== undefined && typeof standingsEnabled !== "boolean")
  ) {
    return NextResponse.json(
      { error: "Ungültige Einstellung für das Sportangebot." },
      { status: 400 },
    );
  }
  const sportOffer = {
    ...(tournamentOnly !== undefined && { tournamentOnly }),
    ...(standingsEnabled !== undefined && { standingsEnabled }),
  };
  if (
    (tournamentOnly !== undefined || standingsEnabled !== undefined) &&
    (tenant.status !== "ACTIVE" ||
      access.session.user?.activeTenantId !== tenant.id ||
      access.session.user.isImpersonating)
  ) {
    return NextResponse.json(
      { error: "Sportangebot-Einstellungen erfordern eine eigene Sitzung im aktiven Mandanten." },
      { status: 403 },
    );
  }

  const competitionId =
    typeof b.competitionId === "string" ? b.competitionId.trim() || null : null;

  // ── Federation mapping (optional) ──────────────────────────────────────────

  let federationMapping: RegisterTeamInput["federationMapping"] = null;

  if (b.federationMapping && typeof b.federationMapping === "object") {
    const fm = b.federationMapping as Record<string, unknown>;
    const provider =
      typeof fm.provider === "string" ? fm.provider.trim() : "";
    const externalTeamId =
      typeof fm.externalTeamId === "number" ? fm.externalTeamId : NaN;
    const externalSeasonId =
      typeof fm.externalSeasonId === "number" ? fm.externalSeasonId : NaN;

    if (!provider || !Number.isFinite(externalTeamId) || !Number.isFinite(externalSeasonId)) {
      return NextResponse.json(
        {
          error:
            "Ungültige Verbandszuordnung. provider, externalTeamId und externalSeasonId sind erforderlich.",
        },
        { status: 400 },
      );
    }

    federationMapping = {
      provider,
      externalTeamId,
      externalSeasonId,
      providerTeamName:
        typeof fm.providerTeamName === "string" ? fm.providerTeamName : null,
      providerLeagueName:
        typeof fm.providerLeagueName === "string" ? fm.providerLeagueName : null,
    };
  }

  // ── Orchestration ──────────────────────────────────────────────────────────

  const input: RegisterTeamInput = {
    tenantId: tenant.id,
    seasonId,
    orgUnitIds,
    ...(mode && editor ? { registrationMode: mode, editor, primaryOrgUnitId: orgUnitIds[0], publicationReview: b.publicationReview } : {}),
    existingTeamId,
    team: {
      name: teamName,
      slug: teamSlug,
      shortName: teamShortName,
      alternativeName: teamAlternativeName,
      genderGroup: teamGenderGroup,
      ageGroup: teamAgeGroup,
      sortOrder: teamSortOrder,
    },
    participationType,
    ...sportOffer,
    competitionId,
    federationMapping,
    websiteVisible,
    infoboardVisible,
  };

  const registrationResult = await registerTeamSeason(input);

  if (!registrationResult.ok) {
    const conflictCodes: string[] = [
      "TEAM_SEASON_ALREADY_EXISTS",
      "SLUG_CONFLICT",
      "FEDERATION_MAPPING_CONFLICT",
      "REGISTRATION_CHANGED",
    ];
    const notFoundCodes: string[] = [
      "SEASON_NOT_FOUND",
      "ORG_UNIT_NOT_FOUND",
      "TEAM_NOT_FOUND",
      "COMPETITION_NOT_FOUND",
    ];
    const validationCodes: string[] = [
      "COMPETITION_NOT_ALLOWED",
      "COMPETITION_ARCHIVED",
      "INVALID_PARTICIPATION_TYPE",
    ];

    const status = conflictCodes.includes(registrationResult.code)
      ? 409
      : notFoundCodes.includes(registrationResult.code)
        ? 404
        : registrationResult.code === "REGISTRATION_FORBIDDEN" ||
            registrationResult.code === "TEAM_TENANT_MISMATCH" ||
            registrationResult.code === "ORG_UNIT_TENANT_MISMATCH" ||
            registrationResult.code === "COMPETITION_TENANT_MISMATCH"
          ? 403
          : validationCodes.includes(registrationResult.code)
            ? 400
            : 400;

    return NextResponse.json(
      { error: registrationResult.message, code: registrationResult.code },
      { status },
    );
  }

  // ── Audit ─────────────────────────────────────────────────────────────────

  await logAction({
    actorUserId:
      access.session.user?.effectiveUserId ?? access.session.user?.id ?? null,
    moduleKey: "teams",
    entityType: registrationResult.createdTeamIdentity ? "Team" : "TeamSeason",
    entityId: registrationResult.createdTeamIdentity
      ? registrationResult.teamId
      : registrationResult.teamSeasonId,
    action: "CREATE",
      afterJson: {
        teamId: registrationResult.teamId,
        teamSeasonId: registrationResult.teamSeasonId,
        slug: registrationResult.slug,
        createdTeamIdentity: registrationResult.createdTeamIdentity,
        seasonId,
        orgUnitIds,
        ...(mode && { registrationMode: mode, primaryOrgUnitId: orgUnitIds[0] }),
        participationType,
        ...sportOffer,
        competitionId,
        websiteVisible,
        infoboardVisible,
        hasFederationMapping: federationMapping !== null,
        tenantId: tenant.id,
      },
  });

  return NextResponse.json(
    {
      teamId: registrationResult.teamId,
      teamSeasonId: registrationResult.teamSeasonId,
      slug: registrationResult.slug,
      createdTeamIdentity: registrationResult.createdTeamIdentity,
    },
    { status: 201 },
  );
}
