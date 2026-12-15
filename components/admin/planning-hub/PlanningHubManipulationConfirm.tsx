"use client";

import { AlertTriangle, Check } from "lucide-react";
import { cn } from "@/lib/cn";
import type { ManipulationConflictPreview } from "@/lib/planning-hub/manipulation-projection";
import type { PlanningHubUrlState } from "@/lib/planning-hub/planner-url";
import type { SchedulerDraftChange } from "@/lib/planning-hub/scheduler-draft";
import { weekplannerActivityTypeLabel, weekplannerPrimaryLabel } from "@/lib/planning-hub/item-presenters";
import { isoToLocalTime } from "@/lib/planning-hub/planner-time";
import type { PlanningResourceGroup } from "@/lib/planning-hub/resource-timeline/planning-resource-groups";
import { formatManipulationResourceLabel } from "@/lib/planning-hub/resource-timeline/planning-resource-groups";
import {
  buildActivityRescheduleImpact,
  isActivityTimeDraft,
} from "@/lib/planning-hub/planning-activity-rescheduling";
import type { WeekplannerResourceRef } from "@/lib/weekplanner/types";
import PlanningHubManipulationModalShell from "./PlanningHubManipulationModalShell";

type Props = {
  standard?: boolean;
  draft: SchedulerDraftChange;
  locale: string;
  timezone: string;
  resourceCategory: PlanningHubUrlState["resourceCategory"];
  conflictPreview: ManipulationConflictPreview;
  saving: boolean;
  error: string | null;
  resolveResourceRef: (resourceId: string) => WeekplannerResourceRef | null;
  planningResourceGroups?: readonly PlanningResourceGroup[];
  onCancel: () => void;
  onConfirm: () => void;
};

function formatOccupancyRange(start: Date, end: Date, timeZone: string): string {
  return `${isoToLocalTime(start, timeZone)}–${isoToLocalTime(end, timeZone)}`;
}

function resourceShortLabel(
  resourceId: string | undefined,
  resolve: (id: string) => WeekplannerResourceRef | null,
  groups: readonly PlanningResourceGroup[] | undefined,
): string {
  if (!resourceId) return "—";
  const ref = resolve(resourceId);
  const fallback = ref ? ref.name : resourceId;
  if (!groups?.length) return fallback;
  return formatManipulationResourceLabel(resourceId, groups, fallback);
}

export default function PlanningHubManipulationConfirm({
  draft,
  standard,
  locale,
  timezone,
  resourceCategory,
  conflictPreview,
  saving,
  error,
  resolveResourceRef,
  planningResourceGroups,
  onCancel,
  onConfirm,
}: Props) {
  const typeLabel = weekplannerActivityTypeLabel(draft.item.type);
  const primary = weekplannerPrimaryLabel(draft.item);
  const isOccupancyDraft = draft.timeTarget === "resourceOccupancy";
  const isActivityDraft = isActivityTimeDraft(draft);
  const title = isActivityDraft ? "Termin verschieben" : "Planung ändern";
  const subtitle = `${typeLabel} · ${primary}`;

  const activityRange = formatOccupancyRange(draft.item.startAt, draft.item.endAt, timezone);
  const activityImpact = isActivityDraft
    ? buildActivityRescheduleImpact(draft.item, draft.proposedStart, draft.proposedEnd)
    : null;

  const formatDayTime = (start: Date, end: Date) =>
    `${new Intl.DateTimeFormat(locale, {
      weekday: "long",
      timeZone: timezone,
    }).format(start)} ${formatOccupancyRange(start, end, timezone)}`;

  return (
    <PlanningHubManipulationModalShell
      testId="planning-hub-manipulation-confirm"
      onClose={onCancel}
      header={
        <>
          <p className="text-sm font-semibold text-[var(--foreground)]">{title}</p>
          <p className="mt-0.5 text-xs text-[var(--text-2)]">{subtitle}</p>
        </>
      }
      footer={
        <>
          <button
            type="button"
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text-2)] hover:bg-[var(--surface-2)]"
            onClick={onCancel}
            disabled={saving}
          >
            Abbrechen
          </button>
          <button
            type="button"
            className="rounded-md bg-[var(--sce-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            onClick={onConfirm}
            disabled={saving}
            data-testid="planning-hub-manipulation-confirm-apply"
          >
            {isActivityDraft && standard && (draft.item.type === "TRAINING" || draft.item.type === "MATCH" || draft.item.type === "TOURNAMENT") ? "Verschiebung anfragen" : isActivityDraft ? "Termin verschieben" : "Änderung übernehmen"}
          </button>
        </>
      }
    >
      <>
        <div className="grid gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-lg bg-[var(--surface-2)] p-2.5">
            <p className="font-semibold uppercase tracking-wide text-[var(--muted)]">Von</p>
            {isOccupancyDraft ? (
              <>
                {draft.originalResourceId && (
                  <p className="mt-1 font-semibold text-[var(--foreground)]">
                    {resourceShortLabel(draft.originalResourceId, resolveResourceRef, planningResourceGroups)}
                  </p>
                )}
                <p className="mt-1 text-[var(--foreground)]">
                  Reserviert {formatOccupancyRange(draft.originalStart, draft.originalEnd, timezone)}
                </p>
              </>
            ) : (
              <p className="mt-1 text-[var(--foreground)]">
                {isActivityDraft
                  ? formatDayTime(draft.originalStart, draft.originalEnd)
                  : `${new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: timezone }).format(
                      draft.originalStart,
                    )} ${formatOccupancyRange(draft.originalStart, draft.originalEnd, timezone)}`}
              </p>
            )}
            {!isOccupancyDraft && draft.originalResourceId && (
              <p className="mt-1 text-[var(--text-2)]">
                {resourceShortLabel(draft.originalResourceId, resolveResourceRef, planningResourceGroups)}
              </p>
            )}
          </div>
          <div className="rounded-lg border border-[var(--sce-primary)]/30 bg-[var(--sce-primary-light)]/20 p-2.5">
            <p className="font-semibold uppercase tracking-wide text-[var(--muted)]">Nach</p>
            {isOccupancyDraft ? (
              <>
                {draft.proposedResourceId && (
                  <p className="mt-1 font-semibold text-[var(--foreground)]">
                    {resourceShortLabel(draft.proposedResourceId, resolveResourceRef, planningResourceGroups)}
                  </p>
                )}
                <p className="mt-1 text-[var(--foreground)]">
                  Reserviert {formatOccupancyRange(draft.proposedStart, draft.proposedEnd, timezone)}
                </p>
              </>
            ) : (
              <p className="mt-1 text-[var(--foreground)]">
                {isActivityDraft
                  ? formatDayTime(draft.proposedStart, draft.proposedEnd)
                  : `${new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: timezone }).format(
                      draft.proposedStart,
                    )} ${formatOccupancyRange(draft.proposedStart, draft.proposedEnd, timezone)}`}
              </p>
            )}
            {!isOccupancyDraft && draft.proposedResourceId && (
              <p className="mt-1 text-[var(--text-2)]">
                {resourceShortLabel(draft.proposedResourceId, resolveResourceRef, planningResourceGroups)}
              </p>
            )}
          </div>
        </div>

        {isOccupancyDraft && draft.item.type === "MATCH" && (
          <p className="mt-2 text-xs text-[var(--text-2)]" data-testid="planning-hub-manipulation-activity-unchanged">
            Spielzeit {activityRange} unverändert
          </p>
        )}

        {isOccupancyDraft && draft.item.type === "TRAINING" && (
          <p className="mt-2 text-xs text-[var(--text-2)]" data-testid="planning-hub-manipulation-activity-unchanged">
            Trainingszeit {activityRange} unverändert
          </p>
        )}

        {isOccupancyDraft && draft.item.type === "TOURNAMENT" && (
          <p className="mt-2 text-xs text-[var(--text-2)]">
            Turnierzeit {activityRange} unverändert
          </p>
        )}

        {activityImpact && activityImpact.resourceLines.length > 0 && (
          <div className="mt-3 space-y-2 text-xs" data-testid="planning-hub-activity-resource-impact">
            {activityImpact.resourceLines.map((line) => (
              <div key={`${line.kind}-${line.resourceName}`} className="rounded-lg bg-[var(--surface-2)] p-2">
                <p className="font-semibold text-[var(--foreground)]">
                  {line.kind === "pitch" ? "Spielfeld" : "Garderobe"} · {line.resourceName}
                </p>
                <p className="mt-0.5 text-[var(--text-2)]">
                  {formatOccupancyRange(line.beforeStart, line.beforeEnd, timezone)} →{" "}
                  {formatOccupancyRange(line.afterStart, line.afterEnd, timezone)}
                </p>
              </div>
            ))}
          </div>
        )}

        {activityImpact?.participationNote && (
          <p className="mt-2 text-xs text-[var(--text-2)]">{activityImpact.participationNote}</p>
        )}

        <p
          className={cn(
            "mt-3 flex items-center gap-1.5 text-xs",
            conflictPreview.status === "warning" ? "text-amber-700" : "text-[var(--text-2)]",
          )}
          data-testid="planning-hub-manipulation-conflict-hint"
        >
          {conflictPreview.status === "warning" ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
          ) : (
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
          )}
          {conflictPreview.message}
        </p>

        {error && (
          <p className="mt-2 text-xs text-rose-600" data-testid="planning-hub-manipulation-error">
            {error}
          </p>
        )}
      </>
    </PlanningHubManipulationModalShell>
  );
}
