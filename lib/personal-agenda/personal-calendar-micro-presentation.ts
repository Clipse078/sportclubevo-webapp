import type { ProgrammeCalendarMicroEntry } from "@/lib/programme-engine/programme-calendar-presentation";
import { formatCalendarMicroTimeLabel } from "@/lib/calendar/sce-calendar-engine/calendar-micro-time-label";
import { getCalendarItemPresentation } from "@/lib/personal-agenda/calendar-item-presentation";
import {
  buildCalendarMicroAccessibleLabel,
  resolvePersonalCalendarMicroSemantics,
} from "@/lib/calendar/sce-calendar-engine/calendar-micro-semantics";
import type { NormalizedCalendarItem } from "@/lib/personal-agenda/normalized-calendar-item-types";
import { mapCalendarSemanticTypeToProgrammeSource } from "@/lib/personal-agenda/map-calendar-semantic-to-programme-source";
import { resolvePersonalCalendarDayMarkerSlots } from "@/lib/personal-agenda/personal-calendar-day-marker-slots";
import { sortNormalizedCalendarItems } from "@/lib/personal-agenda/calendar-item-sort";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import { PROGRAMME_CALENDAR_VISIBLE_ENTRIES } from "@/lib/programme-engine/programme-calendar-presentation";
import { resolveProgrammeActivityDisplayTypeLabel } from "@/lib/personal-agenda/programme-activity-german-labels";

function resolvePersonalMicroTypeLabel(item: NormalizedCalendarItem): string {
  const sourceType = mapCalendarSemanticTypeToProgrammeSource(item.semanticType);
  return resolveProgrammeActivityDisplayTypeLabel({
    semanticType: item.semanticType,
    sourceType: sourceType ?? undefined,
    typeLabel: item.typeLabel,
  });
}

function resolvePersonalMicroTimeLabel(
  item: NormalizedCalendarItem,
  fmtCfg: TenantFormatConfig,
): string {
  return formatCalendarMicroTimeLabel({
    allDay: item.allDay,
    startAt: item.startAt,
    endAt: item.endAt,
    fmtCfg,
    semanticKind: item.semanticType === "TASK" ? "TASK" : "ACTIVITY",
  });
}

export function buildPersonalCalendarMicroEntry(item: NormalizedCalendarItem, fmtCfg: TenantFormatConfig, timeLabelById: Record<string, string>, options?: { tenantDisplayNames?: string[] }): ProgrammeCalendarMicroEntry;
export function buildPersonalCalendarMicroEntry(item: NormalizedCalendarItem, fmtCfg: TenantFormatConfig): ProgrammeCalendarMicroEntry {
  const palette = getCalendarItemPresentation(item.semanticType);
  const typeLabel = resolvePersonalMicroTypeLabel(item);
  const timeLabel = resolvePersonalMicroTimeLabel(item, fmtCfg);
  const { identityLabel, locationLabel, visualIdentity, accessibleIdentityPhrase } =
    resolvePersonalCalendarMicroSemantics(item);
  const href = item.deepLink ?? "#";
  const accessibleLabel = buildCalendarMicroAccessibleLabel({
    typeLabel,
    timeLabel,
    identityLabel,
    accessibleIdentityPhrase,
    locationLabel,
  });
  const cancelled =
    item.status === "cancelled" || item.status === "postponed" || item.taskStatus === "CANCELLED";

  const kind =
    item.semanticType === "TRAINING"
      ? "TRAINING"
      : item.semanticType === "MATCH"
        ? "MATCH"
        : item.semanticType === "TOURNAMENT"
          ? "TOURNAMENT"
          : item.semanticType === "TASK"
            ? "TASK"
            : "CLUB_EVENT";

  return {
    id: item.id,
    kind,
    typeLabel,
    timeLabel,
    identityLabel,
    locationLabel,
    visualIdentity,
    title: identityLabel,
    contextLine: locationLabel,
    href,
    accessibleLabel,
    paletteKey: palette.paletteKey,
    chipTintClass: palette.chipTintClass,
    chipBorderClass: palette.chipBorderClass,
    chipTextClass: palette.chipTextClass,
    cancelled,
  };
}

export type PersonalCalendarDayPresentation = {
  entries: ProgrammeCalendarMicroEntry[];
  overflowCount: number;
  markerSourceTypes: ReturnType<typeof mapCalendarSemanticTypeToProgrammeSource>[];
  activityCount: number;
};

export function buildPersonalCalendarDayPresentation(
  dayItems: readonly NormalizedCalendarItem[],
  fmtCfg: TenantFormatConfig,
  timeLabelById: Record<string, string>,
  options: { tenantDisplayNames?: string[] } = {},
): PersonalCalendarDayPresentation {
  const sorted = sortNormalizedCalendarItems([...dayItems]);
  const activityCount = sorted.length;
  const visible = sorted.slice(0, PROGRAMME_CALENDAR_VISIBLE_ENTRIES);
  const overflowCount = Math.max(0, activityCount - visible.length);
  const entries = visible.map((item) =>
    buildPersonalCalendarMicroEntry(item, fmtCfg, timeLabelById, options),
  );
  const sourceTypes = sorted
    .map((item) => mapCalendarSemanticTypeToProgrammeSource(item.semanticType))
    .filter((type): type is NonNullable<typeof type> => type != null);
  const { markerSlots } = resolvePersonalCalendarDayMarkerSlots(sourceTypes, activityCount);

  return {
    entries,
    overflowCount,
    markerSourceTypes: markerSlots,
    activityCount,
  };
}
