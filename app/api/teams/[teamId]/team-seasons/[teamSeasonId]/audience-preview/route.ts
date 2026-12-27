import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { previewTeamSettingsAudience } from "@/lib/org/audience-preview";

type Context = { params: Promise<{ teamId: string; teamSeasonId: string }> };

function validReference(value: string | undefined): value is string {
  return Boolean(value && value.length <= 120 && value.trim() === value && !/[\p{Cc}]/u.test(value));
}

export async function GET(request: Request, { params }: Context) {
  const { teamId, teamSeasonId } = await params;
  const placements = new URL(request.url).searchParams.getAll("primaryOrgUnitId");
  const primaryOrgUnitId = placements[0];
  if (!validReference(teamId) || !validReference(teamSeasonId) ||
      placements.length !== 1 || !validReference(primaryOrgUnitId)) {
    return privateInboxJson({ error: "Team, Saison und Haupteinheit prüfen." }, 400);
  }

  try {
    const result = await previewTeamSettingsAudience({ teamId, teamSeasonId, primaryOrgUnitId });
    if (result.kind === "denied") return privateInboxJson({ error: "Kein Zugriff auf die Zielgruppenvorschau." }, 403);
    if (result.kind === "unavailable") return privateInboxJson({ error: "Teamzuordnung prüfen und Seite neu laden." }, 404);
    return privateInboxJson(result.counts);
  } catch {
    return privateInboxJson({ error: "Vorschau momentan nicht verfügbar." }, 503);
  }
}
