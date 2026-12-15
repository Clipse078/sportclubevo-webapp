"use client";

import MatchMove from "@/components/admin/matchcenter/MatchMove";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useToast } from "@/hooks/use-toast";
import { useCollaborationMutation } from "@/lib/collaboration/client/use-collaboration-mutation";
import { VERANSTALTUNG_EDIT_FORM_ID } from "@/components/admin/veranstaltungen/veranstaltung-edit-form-id";
import { useVeranstaltungEditSubmitState } from "@/components/admin/veranstaltungen/VeranstaltungEditSubmitContext";
import PlanningEditorSection from "@/components/admin/shared/planning-editor/PlanningEditorSection";
import PlanningEditorSectionHeading from "@/components/admin/shared/planning-editor/PlanningEditorSectionHeading";
import ClubEventActivityTabShell from "@/components/admin/veranstaltungen/ClubEventActivityTabShell";
import PlanningPublicationPanel from "@/components/admin/shared/planning-editor/PlanningPublicationPanel";
import { SceFeatureCard } from "@/components/sce/workspace/SceFeatureCard";
import { getSceActivitySemanticIcon } from "@/lib/sce/workspace/sce-activity-semantic-icons";
import { PLANNING_EDITOR_FORM_GRID_CLASS } from "@/components/admin/shared/planning-editor/planning-editor-layout";
import {
  clubEventScheduleFormFromPersisted,
  parseClubEventScheduleInput,
} from "@/lib/events/club-event-scheduling";
import { resolveTenantEventTimezone } from "@/lib/events/tenant-local-datetime";
import type { EventFacilityAllocationDto } from "@/lib/events/event-facility-allocation-types";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";
import { useFacilityAvailability } from "@/hooks/use-facility-availability";
import VeranstaltungAusspielungFields, {
  type VeranstaltungAusspielungValues,
} from "./VeranstaltungAusspielungFields";
import VeranstaltungScheduleFields, {
  type VeranstaltungScheduleFieldValues,
} from "./VeranstaltungScheduleFields";
import VeranstaltungFacilityAllocationEditor from "./VeranstaltungFacilityAllocationEditor";
import { SportingActivityFormIdentitySummary } from "@/components/sporting-activity/SportingActivityFormIdentitySummary";
import { formatClubEventTimingLabel } from "@/lib/events/club-event-scheduling";
import type { ClubEventOrganisationalAudienceDto } from "@/lib/events/club-event-organisational-audience-types";
import ClubEventOrganisationalAudienceEditor, {
  clubEventOrganisationalAudienceEditorToApiPayload,
  type ClubEventOrganisationalAudienceEditorValue,
} from "./ClubEventOrganisationalAudienceEditor";

type SeasonSummary = {
  id: string;
  key: string;
  name: string;
};

type VeranstaltungEditFormProps = {
  event: {
    id: string;
    title: string;
    description: string | null;
    location: string | null;
    startAt: Date | string;
    endAt: Date | string | null;
    allDay: boolean;
    organizerName: string | null;
    remarks: string | null;
    status: string;
    source: string;
    clubEventSeriesId?: string | null;
    occurrenceMovable?: boolean;
    websiteVisible: boolean;
    infoboardVisible: boolean;
    homepageVisible: boolean;
    wochenplanVisible: boolean;
    trainingsplanVisible: boolean;
    teamPageVisible: boolean;
    season: SeasonSummary | null;
    organisationalAudience: ClubEventOrganisationalAudienceDto;
  };
  timeZone?: string | null;
  canManage?: boolean;
  /** Teilnahme tab — audience, roster, participation request rail content. */
  operationalTeilnahmeSections?: ReactNode;
  /** Planung tab — tasks and requirements. */
  operationalPlanungSections?: ReactNode;
  /** Kommunikation tab — contextual collaboration. */
  operationalKommunikationSections?: ReactNode;
  /** Compact participation / status controls (Teilnahme tab). */
  operationalRailSections?: ReactNode;
  pitchHallFacilityGroups?: FacilityGroup[];
  dressingRoomFacilityGroups?: FacilityGroup[];
  otherFacilityGroups?: FacilityGroup[];
  initialFacilityAllocations?: EventFacilityAllocationDto[];
};

export default function VeranstaltungEditForm({
  event,
  timeZone,
  canManage = true,
  operationalTeilnahmeSections,
  operationalPlanungSections,
  operationalKommunikationSections,
  operationalRailSections,
  pitchHallFacilityGroups = [],
  dressingRoomFacilityGroups = [],
  otherFacilityGroups = [],
  initialFacilityAllocations = [],
}: VeranstaltungEditFormProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { attachCycleBaseline, applyMutationCollaboration } = useCollaborationMutation(
    "CLUB_EVENT",
    event.id,
  );
  const { setSubmitting } = useVeranstaltungEditSubmitState();
  const t = useTranslations("Veranstaltungen.editor");
  const tf = useTranslations("Veranstaltungen.editor.fields");
  const tz = resolveTenantEventTimezone(timeZone);

  const isArchived = event.status === "ARCHIVED";
  const isReadonly = isArchived || event.source === "CLUBCORNER_FVNWS" || !canManage;

  const initialSchedule = clubEventScheduleFormFromPersisted(
    {
      allDay: event.allDay,
      startAt: new Date(event.startAt),
      endAt: event.endAt ? new Date(event.endAt) : null,
    },
    tz,
  );

  const [title, setTitle] = useState(event.title);
  const [description, setDescription] = useState(event.description ?? "");
  const [location, setLocation] = useState(event.location ?? "");
  const [schedule, setSchedule] = useState<VeranstaltungScheduleFieldValues>({
    allDay: initialSchedule.allDay,
    startDate: initialSchedule.startDate,
    endDate: initialSchedule.endDate ?? initialSchedule.startDate,
    startTime: initialSchedule.startTime ?? "18:00",
    endTime: initialSchedule.endTime ?? "",
  });
  const rememberedTimes = useRef({
    startTime: initialSchedule.startTime ?? "18:00",
    endTime: initialSchedule.endTime ?? "20:00",
  });

  const [organizerName, setOrganizerName] = useState(event.organizerName ?? "");
  const [remarks, setRemarks] = useState(event.remarks ?? "");
  const [ausspielung, setAusspielung] = useState<VeranstaltungAusspielungValues>({
    websiteVisible: event.websiteVisible,
    homepageVisible: event.homepageVisible,
    wochenplanVisible: event.wochenplanVisible,
  });

  const [audience, setAudience] = useState<ClubEventOrganisationalAudienceEditorValue>({
    scope: event.organisationalAudience.scope,
    targets: event.organisationalAudience.targets,
  });

  const [error, setError] = useState<string | null>(null);

  const audienceDirty =
    audience.scope !== event.organisationalAudience.scope ||
    JSON.stringify(audience.targets) !== JSON.stringify(event.organisationalAudience.targets);

  const isDirty =
    title.trim() !== event.title.trim() ||
    (description ?? "") !== (event.description ?? "") ||
    (location ?? "") !== (event.location ?? "") ||
    (organizerName ?? "") !== (event.organizerName ?? "") ||
    (remarks ?? "") !== (event.remarks ?? "") ||
    ausspielung.websiteVisible !== event.websiteVisible ||
    ausspielung.homepageVisible !== event.homepageVisible ||
    ausspielung.wochenplanVisible !== event.wochenplanVisible ||
    schedule.allDay !== initialSchedule.allDay ||
    schedule.startDate !== initialSchedule.startDate ||
    (schedule.endDate ?? "") !== (initialSchedule.endDate ?? initialSchedule.startDate) ||
    (schedule.startTime ?? "") !== (initialSchedule.startTime ?? "18:00") ||
    (schedule.endTime ?? "") !== (initialSchedule.endTime ?? "") ||
    audienceDirty;

  const scheduleInterval = useMemo(() => {
    if (!schedule.startDate) return null;
    try {
      const parsed = parseClubEventScheduleInput(
        {
          allDay: schedule.allDay,
          startDate: schedule.startDate,
          endDate: schedule.endDate,
          startTime: schedule.startTime,
          endTime: schedule.endTime,
        },
        tz,
      );
      return {
        startAt: parsed.startAt.toISOString(),
        endAt: (parsed.endAt ?? parsed.startAt).toISOString(),
      };
    } catch {
      return null;
    }
  }, [schedule, tz]);

  const { pitchAvailability, dressingRoomAvailability } = useFacilityAvailability({
    enabled: !isReadonly && scheduleInterval != null,
    startAt: scheduleInterval?.startAt ?? "",
    endAt: scheduleInterval?.endAt,
    excludeEventId: event.id,
  });

  function handleScheduleChange(patch: Partial<VeranstaltungScheduleFieldValues>) {
    setSchedule((current) => {
      if (patch.allDay === true && !current.allDay) {
        rememberedTimes.current = {
          startTime: current.startTime || "18:00",
          endTime: current.endTime || "20:00",
        };
        return {
          ...current,
          ...patch,
          endDate: patch.endDate ?? (current.endDate || current.startDate),
        };
      }
      if (patch.allDay === false && current.allDay) {
        return {
          ...current,
          ...patch,
          startTime: rememberedTimes.current.startTime,
          endTime: rememberedTimes.current.endTime,
        };
      }
      return { ...current, ...patch };
    });
  }

  const reserved = event.status !== "DRAFT";
  const canRequestMove = event.status === "SCHEDULED" && canManage && event.source === "MANUAL" &&
    (event.occurrenceMovable ?? !event.clubEventSeriesId) && !event.allDay && !!event.endAt && +new Date(event.startAt) > Date.now();
  const submitLock = useRef(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isReadonly || submitLock.current) return;

    submitLock.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const { payload, cycleRequested } = attachCycleBaseline({
        title: title.trim(),
        description: description || null,
        location: location || null,
        ...(!reserved || !event.endAt ? {
        allDay: schedule.allDay,
        startDate: schedule.startDate,
        endDate: schedule.allDay ? schedule.endDate || schedule.startDate : null,
        startTime: schedule.allDay ? null : schedule.startTime,
        endTime: schedule.allDay ? null : schedule.endTime || null,
        } : {}),
        organizerName: organizerName || null,
        remarks: remarks || null,
        websiteVisible: ausspielung.websiteVisible,
        homepageVisible: ausspielung.homepageVisible,
        wochenplanVisible: ausspielung.wochenplanVisible,
        audience: clubEventOrganisationalAudienceEditorToApiPayload(audience),
      });
      const res = await fetch(`/api/events/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const errRow = data as { error?: string } | null;
        setError(errRow?.error ?? t("errors.saveFailed"));
        return;
      }

      applyMutationCollaboration(data, cycleRequested);
      toast.success("Änderung gespeichert");
      router.refresh();
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  const timingSummary = formatClubEventTimingLabel(
    {
      allDay: schedule.allDay,
      startAt: new Date(scheduleInterval?.startAt ?? event.startAt),
      endAt: scheduleInterval?.endAt
        ? new Date(scheduleInterval.endAt)
        : event.endAt
          ? new Date(event.endAt)
          : null,
    },
    "de-CH",
    tz,
  );

  return (
    <form
      id={VERANSTALTUNG_EDIT_FORM_ID}
      onSubmit={handleSubmit}
      className="space-y-3"
      data-testid="veranstaltung-edit-form"
    >
      {isDirty && <SportingActivityFormIdentitySummary
        activityKind="VERANSTALTUNG"
        typeLabel="VERANSTALTUNG"
        title={title.trim() || event.title}
        scheduleLine={timingSummary}
      />}
      {event.clubEventSeriesId ? (
        <p className="text-sm text-[var(--text-2)]" data-testid="veranstaltung-edit-series-indicator">
          {canRequestMove ? "Die Anfrage gilt nur für diesen Termin. Alle anderen Termine bleiben unverändert." : "Teil einer Terminserie"}
        </p>
      ) : null}
      {canRequestMove && <MatchMove key={event.id} id={event.id} available eventKind="club" />}
      <ClubEventActivityTabShell
        isDirty={isDirty}
        uebersicht={
          <div className="space-y-3" data-testid="veranstaltung-edit-operational-workspace">
            <PlanningEditorSection
              testId="veranstaltung-edit-details-section"
              ariaLabelledBy="veranstaltung-edit-details-heading"
            >
              <div className="space-y-3">
                <PlanningEditorSectionHeading
                  id="veranstaltung-edit-details-heading"
                  title={t("sections.details")}
                />
                {event.season ? (
                  <p className="text-xs text-[var(--text-2)]">
                    {tf("season")}: {event.season.name}
                  </p>
                ) : null}
                <div className={PLANNING_EDITOR_FORM_GRID_CLASS}>
                  <label className="block space-y-2 md:col-span-2">
                    <span className="fca-label">{tf("title")}</span>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="fca-input h-8 text-sm"
                      required
                      disabled={isReadonly}
                    />
                  </label>

                  <label className="block space-y-2 md:col-span-2">
                    <span className="fca-label">{tf("description")}</span>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="fca-textarea min-h-[96px] text-sm"
                      disabled={isReadonly}
                    />
                  </label>

                  <label className="block space-y-2">
                    <span className="fca-label">{tf("organizer")}</span>
                    <input
                      type="text"
                      value={organizerName}
                      onChange={(e) => setOrganizerName(e.target.value)}
                      className="fca-input h-8 text-sm"
                      disabled={isReadonly}
                    />
                  </label>

                  <label className="block space-y-2 md:col-span-2">
                    <span className="fca-label">{tf("remarks")}</span>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      className="fca-input h-8 text-sm"
                      disabled={isReadonly}
                    />
                  </label>
                </div>
              </div>
            </PlanningEditorSection>

            <PlanningEditorSection
              testId="veranstaltung-edit-gueltigkeit-section"
              ariaLabelledBy="veranstaltung-edit-gueltigkeit-heading"
            >
              <div className="space-y-3">
                <PlanningEditorSectionHeading
                  id="veranstaltung-edit-gueltigkeit-heading"
                  title="Gültigkeit"
                />
                <p className="text-sm text-[var(--text-2)]">
                  Wählen Sie die Organisationseinheiten und Teams, für die diese Veranstaltung gilt.
                </p>
                <ClubEventOrganisationalAudienceEditor
                  initial={event.organisationalAudience}
                  disabled={isReadonly}
                  onChange={setAudience}
                />
              </div>
            </PlanningEditorSection>

            <PlanningEditorSection
              testId="veranstaltung-edit-termin-section"
              ariaLabelledBy="veranstaltung-edit-termin-heading"
            >
              <div className="space-y-3">
                <PlanningEditorSectionHeading
                  id="veranstaltung-edit-termin-heading"
                  title={t("sections.schedule")}
                />
                <VeranstaltungScheduleFields
                  values={schedule}
                  onChange={handleScheduleChange}
                  disabled={isReadonly || (reserved && !!event.endAt)}
                />
                <label className="block space-y-2">
                  <span className="fca-label">{tf("location")}</span>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="fca-input h-8 text-sm"
                    disabled={isReadonly}
                  />
                </label>
              </div>
            </PlanningEditorSection>
          </div>
        }
        teilnahme={
          <div className="space-y-3">
            {operationalRailSections}
            {operationalTeilnahmeSections}
          </div>
        }
        planung={
          <div className="space-y-3">
            <PlanningEditorSection
              testId="veranstaltung-edit-resources-section"
              ariaLabelledBy="veranstaltung-edit-resources-heading"
            >
              <div className="space-y-3">
                <PlanningEditorSectionHeading
                  id="veranstaltung-edit-resources-heading"
                  title={t("sections.resources")}
                />
                <VeranstaltungFacilityAllocationEditor
                  eventId={event.id}
                  canManage={!isReadonly}
                  initialAllocations={initialFacilityAllocations}
                  pitchHallFacilityGroups={pitchHallFacilityGroups}
                  dressingRoomFacilityGroups={dressingRoomFacilityGroups}
                  otherFacilityGroups={otherFacilityGroups}
                  pitchAvailabilityByResourceId={pitchAvailability}
                  dressingRoomAvailabilityByResourceId={dressingRoomAvailability}
                />
              </div>
            </PlanningEditorSection>
            {operationalPlanungSections}
          </div>
        }
        kommunikation={operationalKommunikationSections ?? null}
        mehr={
          <SceFeatureCard
            title="Publikation"
            description="Steuere, wo diese Veranstaltung veröffentlicht wird."
            icon={getSceActivitySemanticIcon("publication")}
            testId="veranstaltung-edit-mehr-publication"
          >
            <PlanningPublicationPanel testId="veranstaltung-edit-publication-panel">
              <VeranstaltungAusspielungFields
                values={ausspielung}
                onChange={(patch) => setAusspielung((current) => ({ ...current, ...patch }))}
                disabled={isReadonly}
                showHeading={false}
                testIdPrefix="veranstaltung-edit-publication"
              />
            </PlanningPublicationPanel>
          </SceFeatureCard>
        }
      />

      {error ? <div className="fca-status-box fca-status-box-error">{error}</div> : null}
    </form>
  );
}
