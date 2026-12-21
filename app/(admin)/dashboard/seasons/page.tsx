import { SeasonReview } from "@/components/admin/shared/AdminReview";
import { CalendarDays } from "lucide-react";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { hasPermission } from "@/lib/permissions/has-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getSeasonsOverviewData } from "@/lib/seasons/queries";
import { suggestNextSeasonStartYear } from "@/lib/seasons/mutations";
import CreateSeasonTrigger from "@/components/admin/seasons/CreateSeasonTrigger";
import { PageShell } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import SeasonRowCard from "@/components/admin/seasons/SeasonRowCard";

type SeasonsPageProps = {
  searchParams?: Promise<{
    status?: string;
  }>;
};

type FeedbackBanner = {
  boxClass: string;
  text: string;
};

function getFeedbackBanner(status?: string): FeedbackBanner | null {
  switch (status) {
    case "create-success":
      return { boxClass: "fca-status-box-success", text: "Die Saison wurde erfolgreich erstellt." };
    case "create-exists":
      return { boxClass: "fca-status-box-warn", text: "Diese Saison existiert bereits." };
    case "create-invalid":
      return { boxClass: "fca-status-box-error", text: "Die Saison konnte nicht erstellt werden. Bitte ein gültiges Startjahr angeben." };
    case "update-success":
      return { boxClass: "fca-status-box-success", text: "Die Saison wurde erfolgreich aktualisiert." };
    case "update-invalid":
      return { boxClass: "fca-status-box-error", text: "Die Saison konnte nicht aktualisiert werden. Bitte Angaben prüfen." };
    case "update-not-found":
      return { boxClass: "fca-status-box-error", text: "Die gewählte Saison wurde nicht gefunden." };
    case "update-missing-id":
      return { boxClass: "fca-status-box-error", text: "Es wurde keine Saison-ID zur Bearbeitung übergeben." };
    case "delete-success":
      return { boxClass: "fca-status-box-success", text: "Die Saison wurde erfolgreich gelöscht." };
    case "delete-has-dependencies":
      return {
        boxClass: "fca-status-box-error",
        text: "Diese Saison kann nicht gelöscht werden, da sie noch referenziert wird (Teams, Events oder andere Daten).",
      };
    case "delete-not-found":
      return { boxClass: "fca-status-box-error", text: "Die gewählte Saison wurde nicht gefunden." };
    case "delete-missing-id":
      return { boxClass: "fca-status-box-error", text: "Es wurde keine Saison-ID zur Löschung übergeben." };
    case "forbidden":
      return { boxClass: "fca-status-box-error", text: "Du hast keine Berechtigung, um Saisons zu verwalten." };
    default:
      return null;
  }
}

export default async function SeasonsPage({ searchParams }: SeasonsPageProps) {
  const session = await requireAnyPermission([
    PERMISSIONS.SEASONS_VIEW,
    PERMISSIONS.SEASONS_MANAGE,
  ]);
  const canManage = hasPermission(session, PERMISSIONS.SEASONS_MANAGE);
  const canDelete = hasPermission(session, PERMISSIONS.SEASONS_DELETE);
  const canRegisterTeams = hasPermission(session, PERMISSIONS.TEAMS_MANAGE);

  const params = (await searchParams) ?? {};
  const seasons = await getSeasonsOverviewData();
  const feedback = getFeedbackBanner(params.status);

  return (
    <PageShell widthMode="operational" className="mx-auto w-full max-w-[1280px]">
      <ListPagePattern
        eyebrow="Saisons"
        title="Saisonverwaltung"
        description="Ordne Teams und Termine einer Saison zu. Mehrere Saisons können parallel laufen, eine davon ist aktuell."
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Saisons" },
        ]}
      >
      {/* Feedback */}
      {feedback ? <div role="status" className={`fca-status-box ${feedback.boxClass}`}>{feedback.text}</div> : null}

      {/* Create form */}
      {canManage ? (
        <CreateSeasonTrigger suggestedStartYear={suggestNextSeasonStartYear()} />
      ) : null}

      {/* Empty state */}
      {seasons.length === 0 ? (
        <div className="sce-detail-section">
          <div className="sce-detail-section-body flex flex-col items-center justify-center gap-3 py-16 text-center">
            <CalendarDays className="h-10 w-10 text-[var(--muted)]" />
            <p className="font-semibold text-[var(--foreground)]">Noch keine Saisons</p>
            <p className="text-sm text-[var(--muted)]">{canManage ? "Erstelle die erste Saison über «Neue Saison»." : "Die Vereinsadministration kann eine Saison erstellen."}</p>
          </div>
        </div>
      ) : null}

      {/* Season rows */}
      {seasons.length > 0 && <SeasonReview rows={seasons.map((season) => ({
        id: season.id, text: season.name === season.key ? season.name : season.name + " · " + season.key,
        status: season.currentStatus, card: (
        <SeasonRowCard
          key={season.id}
          id={season.id}
          seasonKey={season.key}
          name={season.name}
          isActive={season.isActive}
          startDate={season.startDate}
          endDate={season.endDate}
          currentStatus={season.currentStatus}
          currentStatusLabel={season.currentStatusLabel}
          teamSeasonCount={season.teamSeasonCount}
          eventCount={season.eventCount}
          trainingPlanCount={season.trainingPlanCount}
          canManage={canManage}
          canDelete={canDelete}
          canRegisterTeams={canRegisterTeams}
        />
        ),
      }))} />}
      </ListPagePattern>
    </PageShell>
  );
}
