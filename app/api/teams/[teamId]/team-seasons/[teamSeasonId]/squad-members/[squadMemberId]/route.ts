import { changeSquad, squadChange } from "@/lib/teams/squad-change";
﻿import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { logAction } from "@/lib/audit/log-action";
import { removePlayerSquadMembership } from "@/lib/teams/roster-membership-service";

type Context = {
  params: Promise<{
    teamId: string;
    teamSeasonId: string;
    squadMemberId: string;
  }>;
};

export async function DELETE(_: NextRequest, context: Context) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenantId = access.session.user.activeTenantId;
  if (!tenantId) {
    return NextResponse.json({ error: "Kein Mandanten-Kontext." }, { status: 403 });
  }

  try {
    const { teamId, teamSeasonId, squadMemberId } = await context.params;

    const result = await removePlayerSquadMembership({
      tenantId,
      teamId,
      teamSeasonId,
      squadMemberId,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.message },
        { status: result.code === "MEMBERSHIP_NOT_FOUND" ? 404 : 500 },
      );
    }

    const existing = result.removed;

    await logAction({
      actorUserId:
        access.session?.user?.effectiveUserId ??
        access.session?.user?.id ??
        null,
      moduleKey: "teams",
      entityType: "PlayerSquadMember",
      entityId: squadMemberId,
      action: "DELETE",
      beforeJson: {
        id: existing.id,
        teamSeasonId: existing.teamSeasonId,
        personId: existing.personId,
        status: existing.status,
        shirtNumber: existing.shirtNumber,
        positionLabel: existing.positionLabel,
        isCaptain: existing.isCaptain,
        isViceCaptain: existing.isViceCaptain,
        isWebsiteVisible: existing.isWebsiteVisible,
        sortOrder: existing.sortOrder,
        remarks: existing.remarks,
      },
      metadataJson: {
        teamId: existing.teamSeason.team.id,
        teamName: existing.teamSeason.team.name,
        teamSlug: existing.teamSeason.team.slug,
        seasonId: existing.teamSeason.season.id,
        seasonKey: existing.teamSeason.season.key,
        seasonName: existing.teamSeason.season.name,
        personName:
          existing.person.displayName ||
          existing.person.firstName + " " + existing.person.lastName,
      },
    });

    revalidatePath("/dashboard/teams");
    revalidatePath("/dashboard/teams/" + teamId);

    return NextResponse.json({
      message: "Spieler erfolgreich aus dem Team-Saison-Kader entfernt.",
    });
  } catch (error) {
    console.error("Delete squad member failed:", error);

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2025") {
        return NextResponse.json(
          {
            error:
              "Kader-Eintrag konnte nicht geloescht werden, weil der Datensatz nicht mehr existiert.",
          },
          { status: 404 },
        );
      }

      return NextResponse.json(
        { error: "Datenbankfehler: " + error.code + "." },
        { status: 500 },
      );
    }

    if (error instanceof Prisma.PrismaClientValidationError) {
      return NextResponse.json(
        {
          error:
            "Prisma Validierungsfehler. Wahrscheinlich stimmen Schema, Migration und generierter Client aktuell nicht ueberein.",
        },
        { status: 500 },
      );
    }

    if (error instanceof Error) {
      return NextResponse.json(
        { error: "Technischer Fehler: " + error.message },
        { status: 500 },
      );
    }

    return NextResponse.json(
      { error: "Spieler konnte nicht aus dem Team-Saison-Kader entfernt werden." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest, context: Context) {
  const access = await requireApiPermission(PERMISSIONS.TEAMS_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const { user } = access.session;
  const tenantId = user.activeTenantId;
  const actor = user.effectiveUserId ?? user.id;
  if (!tenantId || !actor) return NextResponse.json({ error: "Kein Zugriff." }, { status: 403 });
  const parsed = squadChange.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bitte Angaben und Rückennummer (1–99) prüfen." }, { status: 400 });
  const result = await changeSquad({ ...await context.params, tenantId, actor }, parsed.data);
  if (result.status === 200) revalidatePath("/dashboard/teams", "layout");
  return NextResponse.json(result, { status: result.status });
}
