"use client";

import MatchMove from "@/components/admin/matchcenter/MatchMove";

import { SceClockField } from "@/components/sce/activity-datetime/SceClockField";
import { useCollaborationMutation } from "@/lib/collaboration/client/use-collaboration-mutation";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Badge, type BadgeVariant } from "@/components/ui/Badge";
import { ClubLogo } from "@/components/admin/club-directory/ClubLogo";
import type { TournamentDto, TournamentParticipantDto } from "@/lib/tournaments/types";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";
import TournamentParticipantsEditor from "@/components/admin/tournamentcenter/TournamentParticipantsEditor";
import TournamentResourceAllocationEditor from "@/components/admin/tournamentcenter/TournamentResourceAllocationEditor";
import TournamentParticipantDressingRoomPanel from "@/components/admin/tournamentcenter/TournamentParticipantDressingRoomPanel";
import { TournamentDressingRoomLabelIcon } from "@/components/admin/tournamentcenter/tournament-semantic-icons";
import TournamentPublicationToggles, {
  type TournamentPublicationState,
} from "@/components/admin/tournamentcenter/TournamentPublicationToggles";
import PlanningPublicationPanel from "@/components/admin/shared/planning-editor/PlanningPublicationPanel";
import PlanningEditorWorkSection from "@/components/admin/shared/planning-editor/PlanningEditorWorkSection";
import PlanningEditorSection from "@/components/admin/shared/planning-editor/PlanningEditorSection";
import PlanningEditorSectionHeading from "@/components/admin/shared/planning-editor/PlanningEditorSectionHeading";
import { PLANNING_RESOURCE_SECTION_LABEL_CLASS } from "@/components/admin/shared/planning-editor/planning-editor-layout";
import TournamentStandardDurationHint from "@/components/admin/tournamentcenter/TournamentStandardDurationHint";
import { HomeAwaySegmentedControl } from "@/components/admin/shared/HomeAwaySegmentedControl";
import TeamSearchablePicker from "@/components/admin/shared/TeamSearchablePicker";
import { useFacilityAvailability } from "@/hooks/use-facility-availability";
import { utcInstantToDateTimeLocalValue } from "@/lib/events/tenant-local-datetime";
import { assessTournamentOperationalState } from "@/lib/tournaments/operational-state";
import {
  buildTournamentWochenplanerHref,
  isTenantHostedTournament,
  resolveTournamentStatusPresentation,
} from "@/lib/tournaments/management-view";
import {
  formatTurniereRecordDateLine,
  formatTurniereRecordScheduleRailLine,
  formatTurniereRecordTimeOnly,
  resolveTurniereRecordIdentity,
  resolveTurniereRecordLastChangedLabel,
  resolveTurniereRecordResourcePresentation,
  resolveTurniereRecordVenueLine,
  shouldShowTurniereRecordReadinessPill,
} from "@/lib/tournaments/turniere-record-presentation";
import { cn } from "@/lib/cn";
import TurniereRecordWorkspaceShell from "./TurniereRecordWorkspaceShell";
import TurniereRecordSection from "./TurniereRecordSection";
import TurniereTournamentRecordContextRail from "./TurniereTournamentRecordContextRail";
import TurniereTournamentRecordContextMenu from "./TurniereTournamentRecordContextMenu";
import TurniereTournamentRecordDeleteDialog from "./TurniereTournamentRecordDeleteDialog";
import TurniereTournamentRecordReadinessPill from "./TurniereTournamentRecordReadinessPill";
import TurniereTournamentRecordResourceSummary from "./TurniereTournamentRecordResourceSummary";
import { TURNIERE_RECORD_WORKSPACE_SURFACE_CLASS } from "./turniere-record-layout";
import TurniereTournamentActivityTabShell from "@/components/admin/tournamentcenter/TurniereTournamentActivityTabShell";
import TournamentPlanungWorkspace from "@/components/admin/tournamentcenter/planung/TournamentPlanungWorkspace";
import type { TournamentPlanungViewModel } from "@/lib/tournaments/planung/types";
import TournamentOrganizerClubField from "@/components/admin/tournamentcenter/TournamentOrganizerClubField";
import { ParticipationRequestConfigEditor } from "@/components/admin/participation/ParticipationRequestConfigEditor";
import type { ExternalClubPickerResult } from "@/components/admin/tournamentcenter/ExternalClubPicker";
import {
  organizerNameFromPickerSelection,
  organizerPickerSelectionFromTournament,
} from "@/lib/tournaments/organizer-picker-state";

type DeletionImpact = { key: string; label: string; count: number };

type TeamItem = {
  id: string;
  name: string;
  ageGroup: string | null;
  genderGroup: string | null;
  isActive: boolean;
};

type FormSnapshot = {
  title: string;
  organizerClubId: string | null;
  organizerClubName: string | null;
  competitionLabel: string;
  location: string;
  startAt: string;
  endAt: string;
  meetingTime: string;
  description: string;
  resultLabel: string;
  remarks: string;
  teamId: string;
  homeAway: TournamentDto["homeAway"];
  publication: TournamentPublicationState;
};

function toDateTimeLocalValue(iso: string | null, timezone: string): string {
  return utcInstantToDateTimeLocalValue(iso, timezone);
}

function buildFormSnapshot(input: {
  title: string;
  organizerSelection: ExternalClubPickerResult | null;
  competitionLabel: string;
  location: string;
  startAt: string;
  endAt: string;
  meetingTime: string;
  description: string;
  resultLabel: string;
  remarks: string;
  teamId: string;
  homeAway: TournamentDto["homeAway"];
  publication: TournamentPublicationState;
}): FormSnapshot {
  return {
    title: input.title.trim(),
    organizerClubId: input.organizerSelection?.id ?? null,
    organizerClubName: input.organizerSelection?.name.trim() ?? null,
    competitionLabel: input.competitionLabel.trim(),
    location: input.location.trim(),
    startAt: input.startAt,
    endAt: input.endAt,
    meetingTime: input.meetingTime,
    description: input.description.trim(),
    resultLabel: input.resultLabel.trim(),
    remarks: input.remarks.trim(),
    teamId: input.teamId,
    homeAway: input.homeAway,
    publication: { ...input.publication },
  };
}

function badgeVariantForStatusTone(
  tone: ReturnType<typeof resolveTournamentStatusPresentation>["tone"],
): BadgeVariant {
  switch (tone) {
    case "live":
    case "planned":
      return "success";
    case "preparation":
      return "info";
    case "danger":
      return "danger";
    case "warning":
      return "warning";
    default:
      return "default";
  }
}

export type TurniereTournamentRecordWorkspaceProps = {
  tournament: TournamentDto;
  canManage: boolean;
  canManageOperationalAllocations?: boolean;
  canDelete?: boolean;
  pitchHallFacilityGroups: FacilityGroup[];
  dressingRoomFacilityGroups: FacilityGroup[];
  timezone: string;
  tenantLogoUrl?: string | null;
  tenantClubName: string;
  defaultTournamentDurationMinutes: number;
  canManageFacilitiesTimeStandards?: boolean;
  locale?: string;
  createTaskAction?: ReactNode;
  relatedTasksPanel?: ReactNode;
  relatedRequirementsPanel?: ReactNode;
  collaborationSection?: ReactNode;
  participantsSection?: ReactNode;
  tournamentSquadSection?: ReactNode;
  planungViewModel?: TournamentPlanungViewModel | null;
  tenantKey?: string;
  plannerOwnershipAllowsPublication?: boolean;
};

export default function TurniereTournamentRecordWorkspace({
  tournament,
  canManage,
  canManageOperationalAllocations: canManageOperationalAllocationsProp,
  canDelete = false,
  pitchHallFacilityGroups,
  dressingRoomFacilityGroups,
  timezone,
  tenantLogoUrl = null,
  tenantClubName,
  defaultTournamentDurationMinutes,
  canManageFacilitiesTimeStandards = false,
  locale = "de-CH",
  createTaskAction,
  relatedTasksPanel,
  relatedRequirementsPanel,
  collaborationSection,
  participantsSection,
  tournamentSquadSection,
  planungViewModel = null,
  tenantKey = "",
  plannerOwnershipAllowsPublication = false,
}: TurniereTournamentRecordWorkspaceProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { attachCycleBaseline, applyMutationCollaboration } = useCollaborationMutation(
    "TOURNAMENT",
    tournament.id,
  );

  const [title, setTitle] = useState(tournament.title);
  const [organizerSelection, setOrganizerSelection] = useState<ExternalClubPickerResult | null>(() =>
    organizerPickerSelectionFromTournament(tournament),
  );
  const [competitionLabel, setCompetitionLabel] = useState(tournament.competitionLabel ?? "");
  const [location, setLocation] = useState(tournament.location ?? "");
  const [startAt, setStartAt] = useState(toDateTimeLocalValue(tournament.startAt, timezone));
  const [endAt, setEndAt] = useState(toDateTimeLocalValue(tournament.endAt, timezone));
  const [meetingTime, setMeetingTime] = useState(toDateTimeLocalValue(tournament.meetingTime, timezone));
  const [description, setDescription] = useState(tournament.description ?? "");
  const [resultLabel, setResultLabel] = useState(tournament.resultLabel ?? "");
  const [remarks, setRemarks] = useState(tournament.remarks ?? "");
  const [teamId, setTeamId] = useState(tournament.team?.id ?? "");
  const [homeAway, setHomeAway] = useState(tournament.homeAway);

  const [publication, setPublication] = useState<TournamentPublicationState>({
    websiteVisible: tournament.visibility.websiteVisible,
    infoboardVisible: tournament.visibility.infoboardVisible,
    homepageVisible: tournament.visibility.homepageVisible,
    wochenplanVisible: tournament.visibility.wochenplanVisible,
    teamPageVisible: tournament.visibility.teamPageVisible,
  });

  const initialSnapshotRef = useRef(
    buildFormSnapshot({
      title: tournament.title,
      organizerSelection: organizerPickerSelectionFromTournament(tournament),
      competitionLabel: tournament.competitionLabel ?? "",
      location: tournament.location ?? "",
      startAt: toDateTimeLocalValue(tournament.startAt, timezone),
      endAt: toDateTimeLocalValue(tournament.endAt, timezone),
      meetingTime: toDateTimeLocalValue(tournament.meetingTime, timezone),
      description: tournament.description ?? "",
      resultLabel: tournament.resultLabel ?? "",
      remarks: tournament.remarks ?? "",
      teamId: tournament.team?.id ?? "",
      homeAway: tournament.homeAway,
      publication: {
        websiteVisible: tournament.visibility.websiteVisible,
        infoboardVisible: tournament.visibility.infoboardVisible,
        homepageVisible: tournament.visibility.homepageVisible,
        wochenplanVisible: tournament.visibility.wochenplanVisible,
        teamPageVisible: tournament.visibility.teamPageVisible,
      },
    }),
  );

  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lifecycleLoading, setLifecycleLoading] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteImpactLoading, setDeleteImpactLoading] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteImpact, setDeleteImpact] = useState<DeletionImpact[] | null>(null);
  const [participants, setParticipants] = useState<TournamentParticipantDto[]>(tournament.participants);
  const [resourceAllocationError, setResourceAllocationError] = useState<string | null>(null);

  const isCancelled = tournament.status === "CANCELLED";
  const canManageOperationalAllocations =
    canManageOperationalAllocationsProp ?? canManage;
  const lifecycleOpen =
    tournament.status !== "ARCHIVED" && tournament.status !== "COMPLETED";
  const isEditable = canManage && lifecycleOpen;
  const reserved = tournament.status !== "DRAFT";
  const canRequestMove = tournament.status === "SCHEDULED" && isEditable && tournament.source === "MANUAL" &&
    !!tournament.endAt && new Date(tournament.startAt).getTime() > Date.now();
  const isAllocationEditable = canManageOperationalAllocations && lifecycleOpen;

  const assessment = useMemo(() => assessTournamentOperationalState(tournament), [tournament]);
  const statusPresentation = resolveTournamentStatusPresentation(tournament, assessment);
  const identity = resolveTurniereRecordIdentity(tournament, tenantLogoUrl);
  const resourcePresentation = resolveTurniereRecordResourcePresentation(tournament);
  const venueLine = resolveTurniereRecordVenueLine(tournament);

  const wochenplanerHref = buildTournamentWochenplanerHref({
    startAt: tournament.startAt,
    teamId: tournament.team?.id ?? tournament.participants.find((p) => p.team)?.team?.id,
    timezone,
  });

  const { pitchAvailability, dressingRoomAvailability } = useFacilityAvailability({
    enabled: homeAway === "HOME" && !!startAt,
    startAt,
    endAt,
    excludeEventId: tournament.id,
  });

  const currentSnapshot = useMemo(
    () =>
      buildFormSnapshot({
        title,
        organizerSelection,
        competitionLabel,
        location,
        startAt,
        endAt,
        meetingTime,
        description,
        resultLabel,
        remarks,
        teamId,
        homeAway,
        publication,
      }),
    [
      title,
      organizerSelection,
      competitionLabel,
      location,
      startAt,
      endAt,
      meetingTime,
      description,
      resultLabel,
      remarks,
      teamId,
      homeAway,
      publication,
    ],
  );

  const isDirty = useMemo(
    () => JSON.stringify(currentSnapshot) !== JSON.stringify(initialSnapshotRef.current),
    [currentSnapshot],
  );

  useEffect(() => {
    let active = true;

    async function loadTeams() {
      setTeamsLoading(true);
      try {
        const res = await fetch("/api/teams", { cache: "no-store" });
        const data = (await res.json().catch(() => null)) as TeamItem[] | { error?: string } | null;
        if (!active) return;
        setTeams(Array.isArray(data) ? data.filter((t) => t.isActive) : []);
      } finally {
        if (active) setTeamsLoading(false);
      }
    }

    if (canManage) {
      loadTeams();
    }

    return () => {
      active = false;
    };
  }, [canManage]);

  async function handleSave() {
    if (!title.trim()) {
      toast.danger("Titel ist erforderlich.");
      return;
    }
    if (!startAt) {
      toast.danger("Startdatum ist erforderlich.");
      return;
    }

    setSaving(true);
    try {
      const { payload, cycleRequested } = attachCycleBaseline({
        title: title.trim(),
        organizerName: organizerNameFromPickerSelection(organizerSelection),
        competitionLabel: competitionLabel.trim() || null,
        location: location.trim() || null,
        ...(!reserved ? {startAt, endAt: endAt || null} : !tournament.endAt && endAt ? {endAt} : {}),
        meetingTime: meetingTime || null,
        description: description.trim() || null,
        resultLabel: resultLabel.trim() || null,
        remarks: remarks.trim() || null,
        teamId: teamId || null,
        homeAway,
        ...publication,
      });
      const res = await fetch(`/api/tournaments/${tournament.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => null)) as {
        error?: string;
        collaboration?: unknown;
      } | null;

      if (!res.ok) {
        throw new Error(data?.error ?? "Änderungen konnten nicht gespeichert werden.");
      }

      applyMutationCollaboration(data, cycleRequested);

      initialSnapshotRef.current = currentSnapshot;
      toast.success("Turnier aktualisiert.");
      router.refresh();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : "Änderungen konnten nicht gespeichert werden.", {
        duration: 6000,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleLifecycleToggle() {
    setLifecycleLoading(true);
    try {
      const { payload, cycleRequested } = attachCycleBaseline({
        status: isCancelled ? "SCHEDULED" : "CANCELLED",
      });
      const res = await fetch(`/api/tournaments/${tournament.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        collaboration?: unknown;
      } | null;

      if (!res.ok) {
        throw new Error(data?.error ?? "Aktion fehlgeschlagen.");
      }

      applyMutationCollaboration(data, cycleRequested);

      toast.success(isCancelled ? "Turnier wiederhergestellt." : "Turnier storniert.");
      router.refresh();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : "Aktion fehlgeschlagen.", { duration: 6000 });
    } finally {
      setLifecycleLoading(false);
    }
  }

  async function openDeleteConfirmation() {
    setDeleteOpen(true);
    setDeleteError(null);
    setDeleteImpact(null);
    setDeleteImpactLoading(true);

    try {
      const res = await fetch(`/api/tournaments/${tournament.id}`, { method: "DELETE" });
      const data = (await res.json().catch(() => null)) as
        | { error?: string; impact?: DeletionImpact[] }
        | null;

      if (!res.ok) {
        throw new Error(data?.error ?? "Löschen nicht möglich.");
      }

      setDeleteImpact(Array.isArray(data?.impact) ? data.impact : []);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Ein Fehler ist aufgetreten.");
    } finally {
      setDeleteImpactLoading(false);
    }
  }

  async function handleDelete() {
    setDeleteBusy(true);
    setDeleteError(null);

    try {
      const res = await fetch(`/api/tournaments/${tournament.id}?confirm=true`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;

      if (!res.ok) {
        throw new Error(data?.error ?? "Löschen fehlgeschlagen.");
      }

      setDeleteOpen(false);
      setDeleteImpact(null);
      toast.success("Turnier endgültig gelöscht.");
      router.push("/dashboard/tournamentcenter");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Ein Fehler ist aufgetreten.");
    } finally {
      setDeleteBusy(false);
    }
  }

  const displayTitle = title.trim() || tournament.title;
  const dateLine = formatTurniereRecordDateLine(tournament.startAt, tournament.endAt, locale, timezone);
  const headerMetaParts = [identity.categoryLine, identity.competitionLabel, dateLine, venueLine].filter(Boolean);

  const participantSummary =
    identity.participantCount > 0
      ? `${identity.participantCount} ${identity.participantCount === 1 ? "Team" : "Teams"}`
      : null;

  const breadcrumbs = [
    { label: "Planung", href: "/dashboard/planner/week" },
    { label: "Turniere", href: "/dashboard/tournamentcenter" },
    { label: displayTitle },
  ];

  const header = (
    <div className="flex flex-col gap-4 pt-1 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-2)]">
          <span>Turnier</span>
          <span className="text-[var(--muted)]" aria-hidden>
            ·
          </span>
          <Badge variant={badgeVariantForStatusTone(statusPresentation.tone)} data-testid="turniere-record-status">
            {statusPresentation.label}
          </Badge>
          <span className="text-[var(--muted)]" aria-hidden>
            ·
          </span>
          <span data-testid="turniere-record-home-away-chip">{identity.homeAwayLabel}</span>
          <span className="text-[var(--muted)]" aria-hidden>
            ·
          </span>
          <span data-testid="turniere-record-publication-chip">{identity.publication.label}</span>
          {isDirty ? (
            <>
              <span className="text-[var(--muted)]" aria-hidden>
                ·
              </span>
              <span className="text-[var(--sce-primary)]" data-testid="turniere-record-unsaved-hint">
                Ungespeicherte Änderungen
              </span>
            </>
          ) : null}
        </div>

        <div className="flex min-w-0 items-start gap-3 sm:gap-4" data-testid="turniere-record-identity">
          <ClubLogo
            logoUrl={identity.crest.logoUrl}
            name={identity.crest.altName}
            size="lg"
            bare
            className="shrink-0"
          />
          <div className="min-w-0 space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--foreground)] sm:text-2xl">
              {displayTitle}
            </h1>
            {headerMetaParts.length > 0 ? (
              <p className="text-sm text-[var(--text-2)]" data-testid="turniere-record-meta-line">
                {headerMetaParts.join(" · ")}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {shouldShowTurniereRecordReadinessPill(tournament.homeAway, assessment) ? (
                <TurniereTournamentRecordReadinessPill assessment={assessment} className="normal-case" />
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <TurniereTournamentRecordContextMenu
          wochenplanerHref={wochenplanerHref}
          canManageLifecycle={canManage && tournament.status !== "ARCHIVED" && tournament.status !== "COMPLETED"}
          isCancelled={isCancelled}
          lifecycleLoading={lifecycleLoading}
          onLifecycleToggle={() => void handleLifecycleToggle()}
          canDelete={canDelete}
          onDeleteRequest={canDelete ? () => void openDeleteConfirmation() : undefined}
          createTaskAction={createTaskAction}
        />
        {isEditable ? (
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !isDirty}
            aria-busy={saving}
            className={cn(
              "fca-button-primary inline-flex min-w-[7.5rem] items-center justify-center gap-2 text-sm disabled:opacity-50",
              isDirty && "ring-2 ring-[var(--sce-primary)]/35",
            )}
            data-testid="tournament-save"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Wird gespeichert…
              </>
            ) : (
              <>
                <Save className="h-4 w-4" aria-hidden />
                Speichern
              </>
            )}
          </button>
        ) : null}
      </div>
    </div>
  );

  return (
    <>
      <TurniereRecordWorkspaceShell
        breadcrumbs={breadcrumbs}
        header={<>{header}{canRequestMove && <MatchMove key={tournament.id} id={tournament.id} available eventKind="tournament" />}</>}
        testId="turniere-tournament-record-workspace"
      >
        <TurniereTournamentActivityTabShell
          isDirty={isDirty}
          participationAvailable={tournament.status !== "CANCELLED"}
          tournamentSquadAvailable={Boolean(tournamentSquadSection)}
          aufgebot={
            tournamentSquadSection ? (
              <div className={TURNIERE_RECORD_WORKSPACE_SURFACE_CLASS}>{tournamentSquadSection}</div>
            ) : undefined
          }
          uebersicht={
        <div className={`${TURNIERE_RECORD_WORKSPACE_SURFACE_CLASS} divide-y divide-[var(--border)]/80`}>
          <TurniereRecordSection title="Übersicht" testId="turniere-record-section-overview">
            <div className="grid min-w-0 gap-4 sm:grid-cols-2 [&>*]:min-w-0 [&_select]:min-h-11 [&_select]:min-w-0 [&_select]:max-w-full">
              <label className="block space-y-2 sm:col-span-2">
                <span className="fca-label">Turniername</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={!isEditable || saving}
                  className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
                  required
                  aria-label="Turniername"
                />
              </label>

              <TournamentOrganizerClubField
                homeAway={homeAway}
                tenantClubName={tenantClubName}
                tenantLogoUrl={tenantLogoUrl}
                selected={organizerSelection}
                onChange={setOrganizerSelection}
                disabled={!isEditable || saving}
                testId="turniere-record-organizer-club"
              />

              <label className="block space-y-2">
                <span className="fca-label">Ort</span>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  disabled={!isEditable || saving}
                  className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
                  placeholder="z. B. Turnhalle Binningen"
                />
              </label>

              <label className="block space-y-2">
                <span className="fca-label">Wettbewerb / Turnierart</span>
                <input
                  type="text"
                  value={competitionLabel}
                  onChange={(e) => setCompetitionLabel(e.target.value)}
                  disabled={!isEditable || saving}
                  className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
                  placeholder="z. B. Hallenturnier"
                />
              </label>

              <div className="block space-y-2">
                <span className="fca-label">Heim / Auswärts</span>
                <HomeAwaySegmentedControl
                  value={homeAway}
                  onChange={setHomeAway}
                  disabled={!isEditable || saving}
                  testId="tournament-home-away"
                  aria-label="Heim / Auswärts"
                />
              </div>

              <label className="block space-y-2 sm:col-span-2">
                <span className="fca-label">Hauptteam (Teamseite / Wochenplan)</span>
                <TeamSearchablePicker
                  options={teams}
                  value={teamId}
                  onChange={setTeamId}
                  tenantLogoUrl={tenantLogoUrl}
                  disabled={!isEditable || teamsLoading || saving}
                  testId="tournament-team"
                  placeholder={teamsLoading ? "Teams laden…" : "Hauptteam auswählen…"}
                  emptyLabel="— Kein Hauptteam zugeordnet —"
                />
              </label>

              <label className="block space-y-2 sm:col-span-2">
                <span className="fca-label">Beschreibung</span>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={!isEditable || saving}
                  className="fca-textarea min-h-[88px]"
                />
              </label>

              <label className="block space-y-2 sm:col-span-2">
                <span className="fca-label">Bemerkungen</span>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  disabled={!isEditable || saving}
                  className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
                />
              </label>

              <label className="block space-y-2 sm:col-span-2">
                <span className="fca-label">Resultat / Rang</span>
                <input
                  type="text"
                  value={resultLabel}
                  onChange={(e) => setResultLabel(e.target.value)}
                  disabled={!isEditable || saving}
                  className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
                  placeholder="z. B. 2. Platz"
                />
              </label>
            </div>
          </TurniereRecordSection>

          <TurniereRecordSection title="Termin & Ablauf" testId="turniere-record-section-schedule">
            <div className="grid min-w-0 gap-4 sm:grid-cols-2 [&>*]:min-w-0 [&_select]:min-h-11 [&_select]:min-w-0 [&_select]:max-w-full">
              <fieldset className="min-w-0">
                <legend className="fca-label mb-2">Start</legend>
                <SceClockField withDate
                  value={startAt}
                  onChange={(clockText) => setStartAt(clockText)}
                  disabled={!isEditable || saving || reserved}
                  className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
                  required
                  aria-label="Start"
                />
              </fieldset>

              <fieldset className="min-w-0">
                <legend className="fca-label mb-2">Ende</legend>
                <SceClockField withDate
                  value={endAt}
                  onChange={(clockText) => setEndAt(clockText)}
                  disabled={!isEditable || saving || (reserved && !!tournament.endAt)}
                  className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
                  aria-label="Ende"
                />
              </fieldset>

              <fieldset className="min-w-0">
                <legend className="fca-label mb-2">Treffpunkt</legend>
                <SceClockField withDate
                  aria-label="Treffpunkt"
                  value={meetingTime}
                  onChange={(clockText) => setMeetingTime(clockText)}
                  disabled={!isEditable || saving}
                  className="fca-input min-h-11 min-w-0 w-full text-base sm:text-sm"
                />
              </fieldset>

              <div className="sm:col-span-2">
                <TournamentStandardDurationHint
                  defaultTournamentDurationMinutes={defaultTournamentDurationMinutes}
                  canManageFacilitiesTimeStandards={canManageFacilitiesTimeStandards}
                />
              </div>
            </div>
          </TurniereRecordSection>
        </div>
          }
          teilnahme={
            <div className={`${TURNIERE_RECORD_WORKSPACE_SURFACE_CLASS} space-y-4`}>
              <TurniereRecordSection
                title="Teilnehmer"
                description={
                  participants.length > 0
                    ? `${participants.length} ${participants.length === 1 ? "Team" : "Teams"}`
                    : undefined
                }
                testId="turniere-canonical-participants-section"
              >
                <TournamentParticipantsEditor
                  tournamentId={tournament.id}
                  canManage={isEditable}
                  homeAway={homeAway}
                  initialParticipants={tournament.participants}
                  dressingRoomFacilityGroups={dressingRoomFacilityGroups}
                  dressingRoomAvailability={dressingRoomAvailability}
                  tenantLogoUrl={tenantLogoUrl}
                  hideDressingRoomAllocation={isTenantHostedTournament({ homeAway })}
                  onParticipantsChange={setParticipants}
                />
              </TurniereRecordSection>

              {tournament.status !== "CANCELLED" ? (
                <TurniereRecordSection title="Teilnahme" testId="turniere-record-section-participation">
                  <ParticipationRequestConfigEditor
                    apiPath={`/api/tournaments/${tournament.id}/participation-request`}
                    timeZone={timezone}
                    disabled={!isEditable}
                    values={{
                      participationResponseDueAt: tournament.participationResponseDueAt,
                      participationReminder1At: tournament.participationReminder1At,
                      participationReminder2At: tournament.participationReminder2At,
                      participationReminder1PresetKey: tournament.participationReminder1PresetKey,
                      participationReminder2PresetKey: tournament.participationReminder2PresetKey,
                    }}
                    onSaved={() => router.refresh()}
                  />
                </TurniereRecordSection>
              ) : null}

              {participantsSection}
            </div>
          }
          planung={
            <div className="space-y-4">
              {planungViewModel ? (
                <TournamentPlanungWorkspace
                  initialModel={planungViewModel}
                  tournamentId={tournament.id}
                  timezone={timezone}
                  canManage={isEditable}
                  tournament={tournament}
                  tenantKey={tenantKey}
                  tenantName={tenantClubName}
                  tenantLogoUrl={tenantLogoUrl}
                  ownershipAllowsPublication={plannerOwnershipAllowsPublication}
                />
              ) : !isTenantHostedTournament({ homeAway }) ? (
                <section
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
                  data-testid="tournament-planung-external-info"
                >
                  <p className="text-sm text-[var(--text-2)]">
                    Der Spielplan wird vom Veranstalter verwaltet. SCE Turnierplanung steht bei extern
                    organisierten Turnieren nicht zur Verfügung.
                  </p>
                </section>
              ) : null}
              {isTenantHostedTournament({ homeAway }) ? (
                <PlanningEditorSection
                  testId="turniere-record-section-resources"
                  ariaLabelledBy="turniere-record-resources-heading"
                >
                  <PlanningEditorSectionHeading
                    id="turniere-record-resources-heading"
                    title="Ressourcen"
                    description="Spielfeld, Halle und Garderoben für dieses Turnier."
                  />
                  <div className="space-y-6">
                    <div className="space-y-3">
                      <p className={PLANNING_RESOURCE_SECTION_LABEL_CLASS}>Spielfeld / Halle</p>
                      <TurniereTournamentRecordResourceSummary presentation={resourcePresentation} />
                      <TournamentResourceAllocationEditor
                        tournamentId={tournament.id}
                        canManage={isAllocationEditable}
                        initialAllocations={tournament.resourceAllocations}
                        facilityGroups={pitchHallFacilityGroups}
                        availabilityByResourceId={pitchAvailability}
                      />
                    </div>

                    <div className="space-y-3">
                      <p
                        className={cn(
                          PLANNING_RESOURCE_SECTION_LABEL_CLASS,
                          "flex items-center gap-1",
                        )}
                      >
                        <TournamentDressingRoomLabelIcon />
                        Garderoben
                      </p>
                      <TournamentParticipantDressingRoomPanel
                        tournamentId={tournament.id}
                        canManage={isAllocationEditable}
                        participants={participants}
                        dressingRoomFacilityGroups={dressingRoomFacilityGroups}
                        dressingRoomAvailability={dressingRoomAvailability}
                        onParticipantsChange={setParticipants}
                        onError={setResourceAllocationError}
                      />
                    </div>

                    {resourceAllocationError ? (
                      <p className="text-sm text-[var(--sce-danger)]" role="alert">
                        {resourceAllocationError}
                      </p>
                    ) : null}
                  </div>
                </PlanningEditorSection>
              ) : null}

              <PlanningEditorWorkSection
                headingId="turniere-record-work-heading"
                testId="turniere-record-work-section"
                persisted
                locale={locale}
                tasksPanel={relatedTasksPanel}
                requirementsPanel={relatedRequirementsPanel}
              />
            </div>
          }
          kommunikation={collaborationSection ?? null}
          mehr={
            <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 md:gap-4" data-testid="turniere-record-mehr-grid">
              <div className="md:col-span-2">
                <PlanningPublicationPanel testId="turniere-record-publication-panel">
                  <TournamentPublicationToggles
                    value={publication}
                    onChange={(patch) => setPublication((prev) => ({ ...prev, ...patch }))}
                    disabled={!isEditable || saving}
                    testIdPrefix="turniere-record-publication"
                    showHeading={false}
                  />
                </PlanningPublicationPanel>
              </div>
              <TurniereTournamentRecordContextRail
                statusLabel={statusPresentation.label}
                assessment={assessment}
                tournamentTitle={displayTitle}
                scheduleLine={formatTurniereRecordScheduleRailLine(tournament.startAt, locale, timezone)}
                timeLine={formatTurniereRecordTimeOnly(tournament.startAt, locale, timezone)}
                participantSummary={participantSummary}
                facilityLine={resourcePresentation.facilityName ?? venueLine}
                publicationLabel={identity.publication.label}
                lastChangedLabel={resolveTurniereRecordLastChangedLabel(tournament, locale, timezone)}
                wochenplanerHref={wochenplanerHref}
                showReadiness={shouldShowTurniereRecordReadinessPill(tournament.homeAway, assessment)}
              />
            </div>
          }
        />
      </TurniereRecordWorkspaceShell>

      <TurniereTournamentRecordDeleteDialog
        open={deleteOpen}
        title={`„${tournament.title}" endgültig löschen?`}
        deleteImpactLoading={deleteImpactLoading}
        deleteBusy={deleteBusy}
        deleteError={deleteError}
        deleteImpact={deleteImpact}
        onClose={() => {
          setDeleteOpen(false);
          setDeleteImpact(null);
          setDeleteError(null);
        }}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
