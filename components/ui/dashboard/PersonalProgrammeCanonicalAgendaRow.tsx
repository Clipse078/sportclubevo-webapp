"use client";

import { ChevronRight } from "lucide-react";
import { SportingActivityDetailLink } from "@/components/sporting-activity/detail/SportingActivityDetailLink";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import { SceTrainingCard } from "@/components/sporting-activity/SceTrainingCard";
import { SceMatchCard } from "@/components/sporting-activity/SceMatchCard";
import { SceTournamentCard } from "@/components/sporting-activity/SceTournamentCard";
import { SceClubEventCard } from "@/components/sporting-activity/SceClubEventCard";
import { SceMeetingCard } from "@/components/sporting-activity/SceMeetingCard";
import { cn } from "@/lib/cn";
import { SceProgrammeActivityCardShell } from "@/components/sporting-activity/SceProgrammeActivityCardShell";
import type { PersonalProgrammeItem } from "@/lib/personal-agenda/personal-programme-types";
import {
  isSceClubEventPresentationModel,
  isSceMatchPresentationModel,
  isSceMeetingPresentationModel,
  isSceTrainingPresentationModel,
  isSceTournamentPresentationModel,
} from "@/lib/sporting-activity-presentation/canonical/types";
import { SCE_PROGRAMME_ACTIVITY_CARD_EMPHASIS_CLASS } from "@/lib/sporting-activity-presentation/canonical/activity-card-programme-shell";
import { SceProgrammeActivityDateTile } from "@/components/sporting-activity/SceProgrammeActivityDateTile";
import { SCE_ACTIVITY_REFERENCE_LAYOUT } from "@/lib/sporting-activity-presentation/canonical/activity-card-reference-layout";
import type { SceActivityPresentationModel } from "@/lib/sporting-activity-presentation/canonical/types";
import {
  SCE_PROGRAMME_DASHBOARD_PREVIEW_LIST_ROW,
  type SceProgrammeDashboardPreviewListRowPresentation,
} from "@/lib/sporting-activity-presentation/canonical/programme-dashboard-preview-contract";

const LIST_ROW_CARD_CLASS = "border-0 bg-transparent p-0 shadow-none";
const PERSONAL_LIST_ROW = "programme-personal" as const;
const DASHBOARD_PREVIEW_LIST_ROW = SCE_PROGRAMME_DASHBOARD_PREVIEW_LIST_ROW;

function resolveCanonicalScheduleStartAt(
  model: SceActivityPresentationModel,
  item: PersonalProgrammeItem,
): Date {
  const scheduleStart = "schedule" in model ? model.schedule?.startAt : undefined;
  if (scheduleStart) {
    const parsed = new Date(scheduleStart);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return item.startsAt;
}

const DEFAULT_FMT_CFG: TenantFormatConfig = {
  locale: "de-CH",
  timezone: "Europe/Zurich",
};

export type PersonalProgrammeCanonicalAgendaRowProps = {
  item: PersonalProgrammeItem;
  highlighted?: boolean;
  className?: string;
  showDateTile?: boolean;
  fmtCfg?: TenantFormatConfig;
  density?: "COMPACT" | "STANDARD";
  listRowPresentation?: "programme-personal" | SceProgrammeDashboardPreviewListRowPresentation;
};

function CanonicalAgendaBody({
  item,
  fmtCfg,
  density = "COMPACT",
  listRowPresentation = PERSONAL_LIST_ROW,
}: {
  item: PersonalProgrammeItem;
  fmtCfg: TenantFormatConfig;
  density?: "COMPACT" | "STANDARD";
  listRowPresentation?: "programme-personal" | SceProgrammeDashboardPreviewListRowPresentation;
}) {
  const model = item.canonicalPresentation;
  if (!model) return null;

  if (isSceTrainingPresentationModel(model)) {
    return (
      <SceTrainingCard
        model={model}
        density={density}
        fmtCfg={fmtCfg}
        linkToDetail={false}
        showStatus
        surface="list-row"
        listRowPresentation={listRowPresentation}
        className={LIST_ROW_CARD_CLASS}
        testId={`personal-programme-training-${item.id}`}
      />
    );
  }

  if (isSceMatchPresentationModel(model)) {
    return (
      <SceMatchCard
        model={model}
        density={density}
        fmtCfg={fmtCfg}
        linkToDetail={false}
        surface="list-row"
        listRowPresentation={
          listRowPresentation === DASHBOARD_PREVIEW_LIST_ROW
            ? DASHBOARD_PREVIEW_LIST_ROW
            : "programme-fixture"
        }
        scopeTeamId={item.programmeScopeTeamId}
        className={LIST_ROW_CARD_CLASS}
        testId={`personal-programme-match-${item.id}`}
      />
    );
  }

  if (isSceTournamentPresentationModel(model)) {
    return (
      <SceTournamentCard
        model={model}
        density={density}
        fmtCfg={fmtCfg}
        linkToDetail={false}
        showStatus
        surface="list-row"
        listRowPresentation={listRowPresentation}
        className={LIST_ROW_CARD_CLASS}
        testId={`personal-programme-tournament-${item.id}`}
      />
    );
  }

  if (isSceClubEventPresentationModel(model)) {
    return (
      <SceClubEventCard
        model={model}
        density={density}
        fmtCfg={fmtCfg}
        linkToDetail={false}
        showStatus
        surface="list-row"
        listRowPresentation={listRowPresentation}
        className={LIST_ROW_CARD_CLASS}
        testId={`personal-programme-club-event-${item.id}`}
      />
    );
  }

  if (isSceMeetingPresentationModel(model)) {
    return (
      <SceMeetingCard
        model={model}
        density={density}
        fmtCfg={fmtCfg}
        linkToDetail={false}
        surface="list-row"
        listRowPresentation={listRowPresentation}
        className={LIST_ROW_CARD_CLASS}
        testId={`personal-programme-meeting-${item.id}`}
      />
    );
  }

  return null;
}

/**
 * Dashboard Mein Programm row — canonical SCE activity list-row density (01I semantics).
 */
export function PersonalProgrammeCanonicalAgendaRow({
  item,
  highlighted = false,
  className,
  showDateTile = true,
  fmtCfg = DEFAULT_FMT_CFG,
  density = "COMPACT",
  listRowPresentation = PERSONAL_LIST_ROW,
}: PersonalProgrammeCanonicalAgendaRowProps) {
  const shellDensity = density === "COMPACT" ? "COMPACT" : "STANDARD";

  const model = item.canonicalPresentation;
  const scheduleStartAt = model ? resolveCanonicalScheduleStartAt(model, item) : item.startsAt;

  const body = (
    <SceProgrammeActivityCardShell
      density={shellDensity}
      className={cn(highlighted && SCE_PROGRAMME_ACTIVITY_CARD_EMPHASIS_CLASS, className)}
      testId="personal-programme-canonical-agenda-row-shell"
    >
      <div
        className={cn(SCE_ACTIVITY_REFERENCE_LAYOUT.programmePersonalAgendaShellClass, "items-start")}
        data-testid="personal-programme-canonical-agenda-row"
        data-sce-programme-personal-agenda-row
      >
        {showDateTile && (
          <SceProgrammeActivityDateTile
            startAt={scheduleStartAt}
            fmtCfg={fmtCfg}
            size={listRowPresentation === DASHBOARD_PREVIEW_LIST_ROW ? "compact" : "default"}
            className={cn(listRowPresentation === DASHBOARD_PREVIEW_LIST_ROW && "min-w-[3.25rem] shrink")}
          />
        )}
        <div className="min-w-0 flex-1 self-stretch">
          <CanonicalAgendaBody
            item={item}
            fmtCfg={fmtCfg}
            density={density}
            listRowPresentation={listRowPresentation}
          />
        </div>
        {item.deepLink ? (
          <ChevronRight
            className="mt-1 h-4 w-4 shrink-0 self-center text-[var(--muted)]"
            aria-hidden
          />
        ) : null}
      </div>
    </SceProgrammeActivityCardShell>
  );

  if (item.deepLink) {
    return (
      <SportingActivityDetailLink
        href={item.deepLink}
        className="block rounded-xl no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
        aria-label={item.ariaLabel}
      >
        {body}
      </SportingActivityDetailLink>
    );
  }

  return (
    <div aria-label={item.ariaLabel} className="block">
      {body}
    </div>
  );
}
