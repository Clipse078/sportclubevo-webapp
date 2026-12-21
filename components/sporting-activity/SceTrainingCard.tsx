"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Calendar, Clock, MapPin } from "lucide-react";
import { PlanningResourceAssignmentKindIcon } from "@/components/admin/shared/planning/FacilityResourceIdentity";
import { cn } from "@/lib/cn";
import {
  formatFixtureDateLine,
  formatFixtureTime,
} from "@/components/admin/teams/upcoming-matches/team-upcoming-matches-formatters";
import { SceProgrammeActivityDateTile } from "@/components/sporting-activity/SceProgrammeActivityDateTile";
import {
  formatSceActivityLocationHierarchy,
  isSceActivityDimensionVisible,
} from "@/lib/sporting-activity-presentation/canonical";
import { sceActivityCardRegionClass } from "@/lib/design-system/sce-activity-card-layout-contract";
import { SCE_ACTIVITY_CARD_SHELL_INTERACTIVE_CLASS } from "@/lib/sporting-activity-presentation/canonical/activity-card-shell-contract";
import {
  SCE_TRAINING_CARD_SHELL_CLASS,
  isSceTrainingRichCardDensity,
  sceTrainingCardBoundedWidthClass,
  sceTrainingMicroShellClass,
  sceTrainingRichDensityScale,
} from "@/lib/sporting-activity-presentation/canonical/training-card-rich-density";
import type {
  SceActivityPresentationDensity,
  SceTrainingPresentationModel,
} from "@/lib/sporting-activity-presentation/canonical/types";
import { formatSportingActivityScheduleLine } from "@/lib/sporting-activity-presentation/format";
import { formatSportingActivityTimeRange } from "@/lib/sporting-activity-presentation/time-range";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import {
  SCE_ACTIVITY_LIST_ROW_SCALE,
  sceActivityListRowTypePillClass,
} from "@/lib/sporting-activity-presentation/canonical/activity-card-list-row-scale";
import { SCE_ACTIVITY_REFERENCE_LAYOUT } from "@/lib/sporting-activity-presentation/canonical/activity-card-reference-layout";
import {
  SCE_PROGRAMME_DASHBOARD_PREVIEW_LIST_ROW,
  isProgrammeDashboardPreviewListRow,
  programmeListRowOmitsInlineDateColumn,
} from "@/lib/sporting-activity-presentation/canonical/programme-dashboard-preview-contract";
import {
  SceProgrammeDashboardPreviewActivityPillLine,
  SceProgrammeDashboardPreviewBody,
  SceProgrammeDashboardPreviewDressingRoomLine,
  SceProgrammeDashboardPreviewLocationLine,
  SceProgrammeDashboardPreviewTimeLine,
  SceProgrammeDashboardPreviewTitleLine,
} from "./SceProgrammeDashboardPreviewStack";
import { formatProgrammeDashboardPreviewDressingRoomLabel } from "@/lib/sporting-activity-presentation/canonical/programme-dashboard-preview-dressing-room";
import { resolveProgrammeDashboardPreviewClubIdentity } from "@/lib/sporting-activity-presentation/canonical/programme-dashboard-preview-identity";
import { ClubCrest } from "@/components/sporting-activity/ClubCrest";
import { ActivityTypePill } from "./ActivityTypePill";
import { SceTrainingCardStatus } from "./SceTrainingCardStatus";
import { SceTeamName } from "@/components/design-system/typography";
import {
  SceActivityListRowDressingRoomMeta,
  SceActivityListRowLocationMeta,
  SceActivityListRowOperationalMetaRow,
  SceActivityListRowOrganizationalContext,
  SceActivityListRowPrimaryIdentityRow,
  SceActivityListRowTimeMeta,
} from "./SceActivityListRowOperationalMeta";

export type SceTrainingCardSurface = "standalone" | "detail-embed" | "list-row";

export type SceTrainingListRowPresentation =
  | "default"
  | "operational"
  | "dashboard-agenda"
  | "programme-personal"
  | typeof SCE_PROGRAMME_DASHBOARD_PREVIEW_LIST_ROW;

export type SceTrainingCardProps = {
  model: SceTrainingPresentationModel;
  density: SceActivityPresentationDensity;
  fmtCfg: TenantFormatConfig;
  className?: string;
  linkToDetail?: boolean;
  surface?: SceTrainingCardSurface;
  /** Programme / activity feeds — surface time, location, and dressing room on list rows. */
  listRowPresentation?: SceTrainingListRowPresentation;
  /** When false, status badge is omitted (e.g. management row owns status column). */
  showStatus?: boolean;
  testId?: string;
};

function richScale(density: SceActivityPresentationDensity) {
  return isSceTrainingRichCardDensity(density)
    ? sceTrainingRichDensityScale(density)
    : sceTrainingRichDensityScale("COMPACT");
}

function buildTrainingAccessibleLabel(model: SceTrainingPresentationModel): string {
  const team = model.team?.name?.trim();
  const parts = [model.typeLabel, model.trainingTitle, team].filter(Boolean);
  return parts.join(" — ");
}

function resolveListRowOperationalLocationLine(model: SceTrainingPresentationModel): string | undefined {
  return formatSceActivityLocationHierarchy(model.location, { includeHostClub: false });
}

function resolveListRowOperationalTimeLabel(
  model: SceTrainingPresentationModel,
  fmtCfg: TenantFormatConfig,
): string | undefined {
  if (isRecurringDefinition(model) && model.schedulePresentation?.kind === "RECURRING_DEFINITION") {
    return model.schedulePresentation.recurrence.timeLabel;
  }
  return formatSessionTimeOnly(model, fmtCfg);
}

function resolveLocationLine(model: SceTrainingPresentationModel, density: SceActivityPresentationDensity) {
  if (!isSceActivityDimensionVisible(density, "location")) {
    return undefined;
  }
  return formatSceActivityLocationHierarchy(model.location, { includeHostClub: true });
}

function resolveMicroLocationLine(model: SceTrainingPresentationModel): string | undefined {
  const resource = model.location.facilityResource?.trim();
  if (resource) return resource;
  return formatSceActivityLocationHierarchy(model.location, { includeHostClub: false });
}

function isRecurringDefinition(model: SceTrainingPresentationModel): boolean {
  return model.schedulePresentation?.kind === "RECURRING_DEFINITION";
}

function formatSessionSchedule(model: SceTrainingPresentationModel, fmtCfg: TenantFormatConfig): string {
  const startAt = new Date(model.schedule.startAt);
  const endAt = model.schedule.endAt ? new Date(model.schedule.endAt) : null;
  return formatSportingActivityScheduleLine({
    startAt,
    endAt,
    allDay: model.schedule.allDay,
    fmtCfg,
  });
}

function formatSessionTimeOnly(model: SceTrainingPresentationModel, fmtCfg: TenantFormatConfig): string {
  const startAt = new Date(model.schedule.startAt);
  const endAt = model.schedule.endAt ? new Date(model.schedule.endAt) : null;
  const start = formatFixtureTime(startAt, fmtCfg);
  if (!endAt) return start;
  return (
    formatSportingActivityTimeRange({
      startLabel: start,
      endLabel: formatFixtureTime(endAt, fmtCfg),
    }) ?? start
  );
}

function SceTrainingTypeHeader({
  model,
  density,
  showStatus,
  listRow = false,
}: {
  model: SceTrainingPresentationModel;
  density: SceActivityPresentationDensity;
  showStatus: boolean;
  listRow?: boolean;
}) {
  const status = model.status;

  return (
    <div
      className={cn(
        sceActivityCardRegionClass("header"),
        listRow && SCE_ACTIVITY_LIST_ROW_SCALE.metaRowClass,
      )}
      data-sce-training-region="meta"
      data-sce-training-header
    >
      <ActivityTypePill
        activityKind="TRAINING"
        label={model.typeLabel}
        className={cn("shrink-0", listRow && sceActivityListRowTypePillClass())}
      />
      {showStatus && status?.label ? (
        <div className="shrink-0" data-sce-training-region="status">
          <SceTrainingCardStatus status={status} />
        </div>
      ) : (
        <span className="min-w-0 flex-1" />
      )}
    </div>
  );
}

function SceTrainingIdentityBlock({
  Title = "p",
  model,
  density,
  includeTeamInSubtitle,
  locationInRow = false,
}: {
  model: SceTrainingPresentationModel;
  density: SceActivityPresentationDensity;
  Title?: "h2" | "p";
  includeTeamInSubtitle?: boolean;
  locationInRow?: boolean;
}) {
  const scale = richScale(density);
  const locationLine = locationInRow ? undefined : resolveLocationLine(model, density);
  const subtitleParts = [
    includeTeamInSubtitle ? model.team?.name : undefined,
    locationLine,
  ].filter(Boolean);

  return (
    <div className="min-w-0 space-y-0.5" data-sce-training-region="identity">
      <Title
        className={cn(scale.titleClass)}
        data-testid="sce-training-title"
        title={model.trainingTitle}
      >
        {model.trainingTitle}
      </Title>
      {model.team?.name && !includeTeamInSubtitle ? (
        <SceTeamName
          as="p"
          className={cn("min-w-0", scale.teamClass)}
          density={density}
          lineClamp={1}
          data-testid="sce-training-team"
        >
          {model.team.name}
        </SceTeamName>
      ) : null}
      {subtitleParts.length > 0 ? (
        <p
          className={cn("min-w-0 line-clamp-2", scale.contextLineClass)}
          data-testid="sce-training-context-line"
        >
          {subtitleParts.join(" · ")}
        </p>
      ) : null}
    </div>
  );
}

function SceTrainingScheduleRows({
  model,
  fmtCfg,
  density,
}: {
  model: SceTrainingPresentationModel;
  fmtCfg: TenantFormatConfig;
  density: SceActivityPresentationDensity;
}) {
  const scale = richScale(density);
  const recurring = isRecurringDefinition(model) ? model.schedulePresentation : null;

  if (recurring?.kind === "RECURRING_DEFINITION") {
    const { recurrence } = recurring;
    const weekdayLine =
      recurrence.rhythmLabel?.trim() ||
      recurrence.weekdayShortLabels.join(" ");
    const timeLine = recurrence.timeLabel;
    const isVariable = timeLine === "Unterschiedliche Zeiten";

    return (
      <div
        className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1"
        data-testid="sce-training-schedule"
        data-sce-training-region="schedule"
      >
        <span
          className={cn("inline-flex min-w-0 items-center gap-1.5 font-medium", scale.scheduleTextClass)}
          data-testid="sce-training-schedule-weekdays"
        >
          <Calendar className={scale.scheduleIconClass} aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">{weekdayLine}</span>
        </span>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 font-mono tabular-nums",
            scale.scheduleTextClass,
          )}
          data-testid="sce-training-schedule-time"
          title={recurrence.timeDetailLines?.join(" · ") ?? undefined}
        >
          <Clock className={scale.scheduleIconClass} aria-hidden />
          {isVariable ? (
            <span>{timeLine}</span>
          ) : (
            <span>{timeLine}</span>
          )}
        </span>
      </div>
    );
  }

  const startAt = new Date(model.schedule.startAt);
  const endAt = model.schedule.endAt ? new Date(model.schedule.endAt) : null;

  return (
    <div
      className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1"
      data-testid="sce-training-schedule"
      data-sce-training-region="schedule"
    >
      <span className={cn("inline-flex min-w-0 items-center gap-1.5", scale.scheduleTextClass)}>
        <Calendar className={scale.scheduleIconClass} aria-hidden />
        <span className="min-w-0 [overflow-wrap:anywhere]">{formatFixtureDateLine(startAt, fmtCfg)}</span>
      </span>
      <span
        className={cn(
          "inline-flex max-w-full items-center gap-1.5 font-mono tabular-nums",
          scale.scheduleTextClass,
        )}
        data-testid="sce-training-schedule-time"
      >
        <Clock className={scale.scheduleIconClass} aria-hidden />
        {formatSportingActivityTimeRange({
          startLabel: formatFixtureTime(startAt, fmtCfg),
          endLabel: endAt ? formatFixtureTime(endAt, fmtCfg) : undefined,
        }) ?? formatFixtureTime(startAt, fmtCfg)}
      </span>
    </div>
  );
}

function SceTrainingLocationRow({
  locationLine,
  density,
}: {
  locationLine: string;
  density: SceActivityPresentationDensity;
}) {
  const scale = richScale(density);
  return (
    <div
      className={cn("flex min-w-0 items-start gap-1.5", scale.locationTextClass)}
      data-testid="sce-training-location"
      data-sce-training-region="location"
    >
      <MapPin className={cn(scale.locationIconClass, "mt-0.5")} aria-hidden />
      <p className="min-w-0 [overflow-wrap:anywhere]">{locationLine}</p>
    </div>
  );
}

function SceTrainingRichCardContent({
  model,
  density,
  fmtCfg,
  showSchedule,
  showLocation,
  showStatus,
}: {
  model: SceTrainingPresentationModel;
  density: SceActivityPresentationDensity;
  fmtCfg: TenantFormatConfig;
  showSchedule: boolean;
  showLocation: boolean;
  showStatus: boolean;
}) {
  const scale = richScale(density);
  const locationLine = showLocation ? resolveLocationLine(model, density) : undefined;

  return (
    <div className={cn("min-w-0", scale.contentSpaceYClass)}>
      <SceTrainingTypeHeader model={model} density={density} showStatus={showStatus} />
      <SceTrainingIdentityBlock model={model} density={density} locationInRow={Boolean(locationLine)} />
      {showSchedule ? <SceTrainingScheduleRows model={model} fmtCfg={fmtCfg} density={density} /> : null}
      {locationLine ? <SceTrainingLocationRow locationLine={locationLine} density={density} /> : null}
    </div>
  );
}

function resolveTrainingListRowTitleAndTeamVisibility(model: SceTrainingPresentationModel) {
  const teamName = model.team?.name?.trim();
  const rawTitle = model.trainingTitle.trim();
  const title = rawTitle || teamName || model.typeLabel;
  const showTeamLine =
    Boolean(teamName) &&
    teamName!.localeCompare(rawTitle || title, "de-CH", { sensitivity: "accent" }) !== 0 &&
    !(rawTitle || title)
      .trim()
      .toLocaleLowerCase("de-CH")
      .includes(teamName!.toLocaleLowerCase("de-CH"));
  return { teamName, rawTitle, title, showTeamLine, crestIdentity: model.tenantClub };
}

function SceTrainingListRowDashboardPreviewContent({
  model,
  fmtCfg,
  showStatus,
}: {
  model: SceTrainingPresentationModel;
  fmtCfg: TenantFormatConfig;
  showStatus: boolean;
}) {
  const { rawTitle, title } = resolveTrainingListRowTitleAndTeamVisibility(model);
  const timeLabel = resolveListRowOperationalTimeLabel(model, fmtCfg);
  const locationLine = resolveListRowOperationalLocationLine(model);
  const dressingRoomLabel = model.dressingRoom?.label?.trim();
  const status = model.status;
  const showExceptionalStatus = Boolean(
    showStatus &&
      status?.label &&
      (status.semantic === "cancelled" ||
        status.semantic === "warning" ||
        status.domain === "postponed" ||
        status.domain === "cancelled"),
  );
  const titleRedundantWithType =
    rawTitle.localeCompare(model.typeLabel, "de-CH", { sensitivity: "accent" }) === 0;
  const resolvedTitle = titleRedundantWithType ? rawTitle || title : title;

  const previewIdentity = resolveProgrammeDashboardPreviewClubIdentity(model);

  return (
  <SceProgrammeDashboardPreviewBody
      activityKind="TRAINING"
      testId="sce-training-list-row-identity"
      identity={previewIdentity}
      identityTestId="sce-training-list-row-primary-identity"
      statusSlot={
        showExceptionalStatus && status?.label ? (
          <div data-sce-training-region="status">
            <SceTrainingCardStatus status={status} />
          </div>
        ) : null
      }
      timeSlot={
        timeLabel ? (
          <SceProgrammeDashboardPreviewTimeLine label={timeLabel} testId="sce-training-list-row-time" />
        ) : null
      }
      titleSlot={
        <>
          <span className="sr-only">{model.typeLabel}</span>
          {resolvedTitle ? (
            <SceProgrammeDashboardPreviewTitleLine title={resolvedTitle} testId="sce-training-title" />
          ) : null}
        </>
      }
      metaSlot={
        <>
          <SceProgrammeDashboardPreviewActivityPillLine testId="sce-training-list-row-activity">
            <ActivityTypePill
              activityKind="TRAINING"
              label={model.typeLabel}
              className={cn("shrink-0", sceActivityListRowTypePillClass())}
            />
          </SceProgrammeDashboardPreviewActivityPillLine>
          {locationLine ? (
            <SceProgrammeDashboardPreviewLocationLine
              label={locationLine}
              testId="sce-training-list-row-location"
            />
          ) : null}
          {dressingRoomLabel ? (
            <SceProgrammeDashboardPreviewDressingRoomLine
              label={formatProgrammeDashboardPreviewDressingRoomLabel(dressingRoomLabel)}
              testId="sce-training-list-row-dressing-room"
            />
          ) : null}
        </>
      }
    />
  );
}

function SceTrainingListRowOperationalContent({
  model,
  density,
  fmtCfg,
  showStatus,
  listRowPresentation = "operational",
}: {
  model: SceTrainingPresentationModel;
  density: SceActivityPresentationDensity;
  fmtCfg: TenantFormatConfig;
  showStatus: boolean;
  listRowPresentation?: SceTrainingListRowPresentation;
}) {
  const omitDateColumn = programmeListRowOmitsInlineDateColumn(listRowPresentation);
  const teamName = model.team?.name?.trim();
  const rawTitle = model.trainingTitle.trim();
  const title = rawTitle || teamName || model.typeLabel;
  const showTeamLine =
    Boolean(teamName) &&
    teamName!.localeCompare(rawTitle || title, "de-CH", { sensitivity: "accent" }) !== 0 &&
    !(rawTitle || title)
      .trim()
      .toLocaleLowerCase("de-CH")
      .includes(teamName!.toLocaleLowerCase("de-CH"));
  const crestIdentity = model.tenantClub;
  const timeLabel = resolveListRowOperationalTimeLabel(model, fmtCfg);
  const locationLine = resolveListRowOperationalLocationLine(model);
  const dressingRoomLabel = model.dressingRoom?.label?.trim();
  const status = model.status;
  const showExceptionalStatus = Boolean(
    showStatus &&
      status?.label &&
      (status.semantic === "cancelled" ||
        status.semantic === "warning" ||
        status.domain === "postponed" ||
        status.domain === "cancelled"),
  );

  const scheduleStartAt = new Date(model.schedule.startAt);
  const titleRedundantWithType =
    rawTitle.localeCompare(model.typeLabel, "de-CH", { sensitivity: "accent" }) === 0;

  return (
    <div
      className={cn(
        "min-w-0 w-full max-w-full",
        omitDateColumn
          ? SCE_ACTIVITY_REFERENCE_LAYOUT.programmePersonalContentRowClass
          : SCE_ACTIVITY_REFERENCE_LAYOUT.trainingReferenceRowClass,
      )}
      data-sce-training-density={density}
      data-sce-training-list-row-identity
      data-sce-training-list-row-presentation={listRowPresentation}
      data-sce-programme-card-contract={
        omitDateColumn ? "programme-personal" : "reference-row"
      }
      data-sce-training-reference-row={omitDateColumn ? "programme-personal" : "operational"}
      data-sce-activity-card-layout="horizontal-full-width"
    >
      <span className="sr-only">{model.typeLabel}</span>
      {showExceptionalStatus && status?.label ? (
        <div className="sm:col-span-full" data-sce-training-region="status">
          <SceTrainingCardStatus status={status} />
        </div>
      ) : null}
      {!omitDateColumn ? (
        <SceProgrammeActivityDateTile
          startAt={scheduleStartAt}
          fmtCfg={fmtCfg}
          testId="sce-training-list-row-date"
          className="shrink-0"
        />
      ) : null}
      {timeLabel ? (
        <div className="flex min-w-0 items-center gap-1.5" data-testid="sce-training-list-row-time">
          <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden />
          <span className={SCE_ACTIVITY_REFERENCE_LAYOUT.trainingReferenceTimeClass}>{timeLabel}</span>
        </div>
      ) : (
        <span className="hidden sm:block" aria-hidden />
      )}
      <MotionPreservingTeamSlot
        teamName={teamName}
        showTeamLine={showTeamLine}
        crestIdentity={crestIdentity}
      />
      <div
        className={SCE_ACTIVITY_REFERENCE_LAYOUT.trainingReferenceActivityCellClass}
        data-testid="sce-training-list-row-activity"
      >
        <ActivityTypePill
          activityKind="TRAINING"
          label={model.typeLabel}
          className={cn("shrink-0", sceActivityListRowTypePillClass())}
        />
        {!titleRedundantWithType ? (
          <p
            className={SCE_ACTIVITY_REFERENCE_LAYOUT.trainingReferenceTitleClass}
            data-testid="sce-training-title"
            title={title}
          >
            {title}
          </p>
        ) : null}
      </div>
      {locationLine ? (
        <p
          className={cn(
            "flex min-w-0 items-center gap-1.5",
            SCE_ACTIVITY_REFERENCE_LAYOUT.trainingReferenceMetaClass,
          )}
          data-testid="sce-training-list-row-location"
        >
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden />
          <span className="min-w-0 truncate" title={locationLine}>
            {locationLine}
          </span>
        </p>
      ) : (
        <span className="hidden sm:block" aria-hidden />
      )}
      {dressingRoomLabel ? (
        <p
          className={cn(
            "flex min-w-0 items-center gap-1.5 md:hidden",
            SCE_ACTIVITY_REFERENCE_LAYOUT.trainingReferenceMetaClass,
          )}
          data-testid="sce-training-list-row-dressing-room"
        >
          <PlanningResourceAssignmentKindIcon
            kind="dressing_room"
            compact
            semanticColors={false}
            className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]"
          />
          <span className="min-w-0 break-words">{dressingRoomLabel}</span>
        </p>
      ) : (
        <span className="hidden sm:block" aria-hidden />
      )}
    </div>
  );
}

function MotionPreservingTeamSlot({
  teamName,
  showTeamLine,
  crestIdentity,
}: {
  teamName?: string;
  showTeamLine: boolean;
  crestIdentity: SceTrainingPresentationModel["tenantClub"];
}) {
  const label = showTeamLine && teamName ? teamName : teamName ?? "";
  if (!label && !crestIdentity) {
    return <span className="hidden sm:block" aria-hidden />;
  }

  return (
    <div
      className="flex min-w-0 items-center gap-2"
      data-testid="sce-training-list-row-primary-identity"
    >
      {crestIdentity ? (
        <ClubCrest
          identity={crestIdentity}
          density="compact"
          decorative
          className={SCE_ACTIVITY_LIST_ROW_SCALE.crestBoundsClass}
        />
      ) : null}
      {showTeamLine && teamName ? (
        <SceTeamName
          as="span"
          className={SCE_ACTIVITY_LIST_ROW_SCALE.teamContextClass}
          data-testid="sce-training-team"
          density="MICRO"
          lineClamp={1}
        >
          {teamName}
        </SceTeamName>
      ) : (
        <span className="min-w-0 truncate text-[0.8125rem] text-[var(--text-2)]">{label}</span>
      )}
    </div>
  );
}

function SceTrainingDashboardAgendaListRowContent(props: {
  model: SceTrainingPresentationModel;
  density: SceActivityPresentationDensity;
  fmtCfg: TenantFormatConfig;
  showStatus: boolean;
}) {
  return <SceTrainingListRowOperationalContent {...props} />;
}

function SceTrainingListRowIdentityContent({
  model,
  density,
}: {
  model: SceTrainingPresentationModel;
  density: SceActivityPresentationDensity;
}) {
  const teamName = model.team?.name?.trim();
  const title = model.trainingTitle;
  const showTeamLine =
    teamName &&
    teamName.localeCompare(title.trim(), "de-CH", { sensitivity: "accent" }) !== 0 &&
    !title.trim().toLocaleLowerCase("de-CH").includes(teamName.toLocaleLowerCase("de-CH"));

  return (
    <div
      className={cn("min-w-0 w-full max-w-full", SCE_ACTIVITY_LIST_ROW_SCALE.identityStackClass)}
      data-sce-training-density={density}
      data-sce-training-list-row-identity
    >
      <SceTrainingTypeHeader model={model} density={density} showStatus={false} listRow />
      <div className="min-w-0 space-y-0.5" data-sce-training-region="identity">
        <p
          className={SCE_ACTIVITY_LIST_ROW_SCALE.primaryTitleClass}
          data-testid="sce-training-title"
          title={title}
        >
          {title}
        </p>
        {showTeamLine ? (
          <SceTeamName
            as="p"
            className={SCE_ACTIVITY_LIST_ROW_SCALE.teamContextClass}
            data-testid="sce-training-team"
            density="MICRO"
            lineClamp={1}
          >
            {teamName}
          </SceTeamName>
        ) : null}
      </div>
    </div>
  );
}

function SceTrainingCompactContent({
  model,
  fmtCfg,
  showStatus,
  surface,
}: {
  model: SceTrainingPresentationModel;
  fmtCfg: TenantFormatConfig;
  showStatus: boolean;
  surface: SceTrainingCardSurface;
}) {
  const locationLine = resolveLocationLine(model, "COMPACT");
  const recurring = isRecurringDefinition(model) ? model.schedulePresentation : null;
  const managementListRowRecurring =
    surface === "list-row" && recurring?.kind === "RECURRING_DEFINITION";
  const hideWeekdayRhythm = managementListRowRecurring;
  const hideCompactTime = managementListRowRecurring;
  const weekdayLine =
    recurring?.kind === "RECURRING_DEFINITION"
      ? recurring.recurrence.rhythmLabel?.trim() ||
        recurring.recurrence.weekdayShortLabels.join(" ")
      : formatFixtureDateLine(new Date(model.schedule.startAt), fmtCfg);
  const timeLine =
    recurring?.kind === "RECURRING_DEFINITION"
      ? recurring.recurrence.timeLabel
      : formatSessionTimeOnly(model, fmtCfg);
  const timeDetailTitle =
    recurring?.kind === "RECURRING_DEFINITION"
      ? recurring.recurrence.timeDetailLines?.join(" · ") ?? undefined
      : undefined;

  return (
    <div
      className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] sm:items-start sm:gap-3"
      data-sce-training-density="COMPACT"
    >
      <div className="min-w-0 space-y-1">
        <SceTrainingTypeHeader model={model} density="COMPACT" showStatus={false} />
        <SceTrainingIdentityBlock model={model} density="COMPACT" includeTeamInSubtitle />
        {!locationLine && model.team?.name ? (
          <p className="sr-only">{model.team.name}</p>
        ) : null}
      </div>
      <div className="min-w-0 space-y-1 sm:text-right">
        {!hideWeekdayRhythm ? (
          <p
            className="text-xs font-medium text-[var(--text-2)]"
            data-testid="sce-training-compact-weekdays"
          >
            {weekdayLine}
          </p>
        ) : null}
        {!hideCompactTime ? (
          <p
            className="font-mono text-xs tabular-nums text-[var(--foreground)]"
            data-testid="sce-training-compact-time"
            title={timeDetailTitle}
            aria-label={
              timeDetailTitle && timeLine === "Unterschiedliche Zeiten"
                ? `${timeLine}: ${timeDetailTitle}`
                : undefined
            }
          >
            {timeLine}
          </p>
        ) : null}
        {showStatus && model.status?.label ? (
          <div className="flex sm:justify-end" data-sce-training-region="status">
            <SceTrainingCardStatus status={model.status} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SceTrainingMicroContent({
  model,
  fmtCfg,
  showSchedule,
  narrow,
}: {
  model: SceTrainingPresentationModel;
  fmtCfg: TenantFormatConfig;
  showSchedule: boolean;
  narrow?: boolean;
}) {
  const identityLabel = model.team?.name?.trim() || model.trainingTitle;
  const locationLine = resolveMicroLocationLine(model);
  const timeLabel = isRecurringDefinition(model)
    ? model.schedulePresentation?.kind === "RECURRING_DEFINITION"
      ? model.schedulePresentation.recurrence.timeLabel.split(" · ")[0]?.trim() ??
        model.schedulePresentation.recurrence.timeLabel
      : undefined
    : formatSessionTimeOnly(model, fmtCfg);

  return (
    <div className="min-w-0 space-y-0.5" data-sce-training-density="MICRO">
      <p className="text-[0.625rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
        {model.typeLabel}
      </p>
      <p
        className="truncate text-[0.8125rem] font-semibold leading-tight text-[var(--foreground)]"
        data-testid="sce-training-micro-identity"
        title={identityLabel}
      >
        {identityLabel}
      </p>
      {showSchedule && timeLabel ? (
        <p
          className="truncate font-mono text-[0.75rem] tabular-nums text-[var(--text-2)]"
          data-testid="sce-training-micro-time"
        >
          {narrow ? timeLabel.split("–")[0]?.trim() ?? timeLabel : timeLabel}
        </p>
      ) : null}
      {locationLine ? (
        <p
          className="truncate text-[0.6875rem] text-[var(--text-2)]"
          data-testid="sce-training-micro-location"
          title={locationLine}
        >
          {locationLine}
        </p>
      ) : null}
    </div>
  );
}

export function SceTrainingCard({
  model,
  density,
  fmtCfg,
  className,
  linkToDetail = true,
  surface = "standalone",
  listRowPresentation = "default",
  showStatus = true,
  testId = "sce-training-card",
}: SceTrainingCardProps) {
  const listRow = surface === "list-row";
  const embed = surface === "detail-embed" || listRow;
  const showSchedule = !embed && isSceActivityDimensionVisible(density, "schedule");
  const showLocation = !embed && isSceActivityDimensionVisible(density, "location");
  const statusVisible = showStatus && isSceActivityDimensionVisible(density, "status");

  const href = linkToDetail ? model.route.consumeHref : null;

  const richBounded =
    listRow
      ? "w-full max-w-none"
      : !embed && isSceTrainingRichCardDensity(density) && density !== "COMPACT"
        ? sceTrainingCardBoundedWidthClass(density)
        : !embed && density === "MICRO"
          ? "w-full max-w-[12rem]"
          : !embed
            ? "w-full max-w-sm"
            : "";

  const richPadding =
    !embed && isSceTrainingRichCardDensity(density)
      ? sceTrainingRichDensityScale(density).shellPaddingClass
      : !embed && density === "MICRO"
        ? sceTrainingMicroShellClass()
        : "";

  const shellClass = cn(
    "relative min-w-0 text-[var(--foreground)]",
    richBounded,
    !embed && density !== "MICRO" && SCE_TRAINING_CARD_SHELL_CLASS,
    !embed && density === "MICRO" && "rounded-md border border-[var(--border)]/80 bg-[var(--surface)]",
    embed && "rounded-none border-0 bg-transparent p-0 shadow-none",
    listRow && "shadow-none",
    richPadding,
    className,
  );

  let content: ReactNode;

  if (listRow) {
    content = isProgrammeDashboardPreviewListRow(listRowPresentation) ? (
      <SceTrainingListRowDashboardPreviewContent model={model} fmtCfg={fmtCfg} showStatus={showStatus} />
    ) : listRowPresentation === "operational" ||
      listRowPresentation === "programme-personal" ||
      listRowPresentation === "dashboard-agenda" ? (
      <SceTrainingListRowOperationalContent
        model={model}
        density={density}
        fmtCfg={fmtCfg}
        showStatus={showStatus}
        listRowPresentation={
          listRowPresentation === "dashboard-agenda" ? "operational" : listRowPresentation
        }
      />
    ) : (
      <SceTrainingListRowIdentityContent model={model} density={density} />
    );
  } else if (surface === "detail-embed") {
    content = (
      <div className="min-w-0 space-y-2">
        <SceTrainingIdentityBlock Title="h2" model={model} density={density} />
        {statusVisible && model.status?.label ? (
          <SceTrainingCardStatus status={model.status} />
        ) : null}
      </div>
    );
  } else if (density === "MICRO") {
    content = (
      <SceTrainingMicroContent
        model={model}
        fmtCfg={fmtCfg}
        showSchedule={showSchedule}
        narrow={Boolean(className?.includes("sce-training-micro-narrow"))}
      />
    );
  } else if (density === "COMPACT") {
    content = (
      <SceTrainingCompactContent
        model={model}
        fmtCfg={fmtCfg}
        showStatus={statusVisible}
        surface={surface}
      />
    );
  } else {
    content = (
      <SceTrainingRichCardContent
        model={model}
        density={density}
        fmtCfg={fmtCfg}
        showSchedule={showSchedule}
        showLocation={showLocation}
        showStatus={statusVisible}
      />
    );
  }

  const accessibleLabel = buildTrainingAccessibleLabel(model);

  if (!href) {
    return (
      <article
        className={shellClass}
        data-testid={testId}
        data-density={density}
        data-sce-training-card
        data-sce-activity-card
        data-sce-activity-category="TRAINING"
        data-sce-training-density={density}
        data-surface={surface}
        aria-label={accessibleLabel}
      >
        {content}
      </article>
    );
  }

  return (
    <article
      className={cn(shellClass, !embed && SCE_ACTIVITY_CARD_SHELL_INTERACTIVE_CLASS)}
      data-testid={testId}
      data-density={density}
      data-sce-training-card
      data-sce-activity-card
      data-sce-activity-category="TRAINING"
      data-sce-training-density={density}
      data-surface={surface}
    >
      <Link
        href={href}
        className="absolute inset-0 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        aria-label={`${accessibleLabel} — Details öffnen`}
        data-testid="sce-training-card-link"
      />
      <div className="relative z-[1] pointer-events-none">{content}</div>
    </article>
  );
}

export { buildTrainingAccessibleLabel, formatSessionSchedule };
