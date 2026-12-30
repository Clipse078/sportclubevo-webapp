import { NextRequest, NextResponse } from "next/server";
import { TeamSeasonStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { seasonEditor, saveSeasonChange } from "@/lib/teams/team-season-write";
import { writeTeamSeasonInTx } from "@/lib/teams/team-season-service";

type Context = { params: Promise<{ teamId: string }> };
const invalid = (error: string) => NextResponse.json({ error }, { status: 400 });
const id = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 128 && value.trim() === value;

export async function POST(request: NextRequest, context: Context) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const editor = seasonEditor(access.session.user);
  if (!editor) return NextResponse.json({ error: "Keine Berechtigung für diese Änderung." }, { status: 403 });

  const { teamId } = await context.params;
  const raw: unknown = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid("Ungültige Anfragedaten.");
  const body = raw as Record<string, unknown>;
  const { seasonId } = body;
  const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
  const shortName = typeof body.shortName === "string" ? body.shortName.trim() || null : null;
  const status = body.status ?? "ACTIVE";
  if (!id(teamId) || !id(seasonId)) return invalid("Bitte eine Saison und ein Team auswählen.");
  if (!displayName || displayName.length > 200 || (shortName?.length ?? 0) > 200 ||
      (body.shortName != null && typeof body.shortName !== "string")) return invalid("Teamname prüfen.");
  if (typeof status !== "string" || !Object.values(TeamSeasonStatus).includes(status as TeamSeasonStatus))
    return invalid("Ungültiger Saison-Status.");
  const websiteVisible = body.websiteVisible === true;
  const infoboardVisible = body.infoboardVisible === true;
  let requested: string[] | undefined;
  if (body.orgUnitIds !== undefined) {
    if (!Array.isArray(body.orgUnitIds) || body.orgUnitIds.length > 50 ||
        !body.orgUnitIds.every(id) || !body.orgUnitIds.length) return invalid("Organisationseinheiten prüfen.");
    requested = [...new Set(body.orgUnitIds as string[])];
  }
  const explicitPrimary = body.primaryOrgUnitId;
  if (explicitPrimary !== undefined && (!id(explicitPrimary) || !requested?.includes(explicitPrimary)))
    return invalid("Die primäre Organisationseinheit muss ausgewählt sein.");

  // The legacy public API uses the same live membership/authority and atomic
  // audit contract as the profile editor, not the old placement-less write.
  const result = await saveSeasonChange(editor, async tx => {
    const team = await tx.team.findFirst({
      where: { id: teamId, tenantId: editor.tenantId },
      select: { id: true, name: true, slug: true, orgUnitId: true },
    });
    if (!team) return NextResponse.json({ error: "Team nicht gefunden." }, { status: 404 });
    const season = await tx.season.findUnique({
      where: { id: seasonId }, select: { id: true, key: true, name: true },
    });
    if (!season) return NextResponse.json({ error: "Saison nicht gefunden." }, { status: 404 });
    const existing = await tx.teamSeason.findUnique({
      where: { teamId_seasonId: { teamId, seasonId } }, select: { id: true },
    });
    if (existing) return NextResponse.json({ error: "Dieses Team hat bereits einen Eintrag für diese Saison." }, { status: 409 });

    // Compatibility only: an old caller may reuse an existing explicit team
    // placement, but it must still be active and owned by this tenant.
    const orgUnitIds = requested ?? (team.orgUnitId ? [team.orgUnitId] : []);
    if (!orgUnitIds.length) return invalid("Mindestens eine Organisationseinheit ist erforderlich.");
    const eligible = await tx.orgUnit.findMany({
      where: { id: { in: orgUnitIds }, tenantId: editor.tenantId, status: "ACTIVE" },
      select: { id: true },
    });
    if (eligible.length !== orgUnitIds.length) return invalid("Organisationseinheiten sind nicht verfügbar.");
    const primaryOrgUnitId = typeof explicitPrimary === "string" ? explicitPrimary : orgUnitIds[0]!;
    const createdId = await writeTeamSeasonInTx(tx, {
      teamId, seasonId, tenantId: editor.tenantId, uniqueOrgUnitIds: orgUnitIds, primaryOrgUnitId,
      displayName, shortName, status: status as TeamSeasonStatus, websiteVisible, infoboardVisible,
    });
    const created = await tx.teamSeason.findUniqueOrThrow({ where: { id: createdId }, include: { season: true } });
    await writeAuditRecord(tx, {
      actorUserId: editor.userId, tenantId: editor.tenantId,
      moduleKey: "teams", entityType: "TeamSeason", entityId: createdId, action: "CREATE",
      afterJson: { teamId, seasonId, displayName, shortName, status, websiteVisible, infoboardVisible,
        orgUnitIds, primaryOrgUnitId },
      metadataJson: { teamName: team.name, teamSlug: team.slug, seasonKey: season.key, seasonName: season.name },
    });
    return NextResponse.json({ message: "Team-Saison erfolgreich erstellt.", teamSeason: created },
      { status: 201, headers: { "Cache-Control": "private, no-store" } });
  });
  if (result.ok) {
    revalidatePath("/dashboard/teams");
    revalidatePath("/dashboard/teams/" + teamId);
  }
  return result;
}
