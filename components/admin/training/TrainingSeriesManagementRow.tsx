"use client";
import { ClubCrest } from "@/components/sporting-activity/ClubCrest";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import Link from "next/link";
import TrainingSeriesRowContextMenu from "./TrainingSeriesRowContextMenu";
import TrainingWeekdayPills from "./TrainingWeekdayPills";
import TrainingFacilityManagementCell from "./TrainingFacilityManagementCell";
import { buildTrainingSeriesEditHref } from "@/lib/training/series-cockpit";
import type { TrainingSeriesManagementRow as Row } from "@/lib/training/management-series-view";
import {
  resolveTeamIdentityAccentClass,
  trainingManagementStatusPresentation,
} from "@/lib/training/management-presentation";
import { SceTrainingCard } from "@/components/sporting-activity/SceTrainingCard";
import { SportingActivityIdentity } from "@/components/sporting-activity/SportingActivityIdentity";
import { SportingActivityMetaRail } from "@/components/sporting-activity/SportingActivityMetaRail";
import { cn } from "@/lib/cn";

type Props = {
  row: Row;
  wochenplanerHref: string;
  canManage: boolean;
  canDelete: boolean;
};

const GRID =
  "group relative grid min-w-0 [overflow-wrap:anywhere] min-h-[56px] grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-[var(--border)]/70 px-4 py-3.5 motion-safe:transition-[background-color] motion-safe:duration-150 last:border-b-0 @[56rem]/training:grid-cols-[minmax(0,1.85fr)_minmax(7.5rem,0.9fr)_minmax(7.75rem,0.85fr)_minmax(0,1.15fr)_minmax(5.75rem,0.75fr)_3rem] @[56rem]/training:items-center @[56rem]/training:gap-x-4";

export default function TrainingSeriesManagementRow({
  row,
  wochenplanerHref,
  canManage,
  canDelete,
}: Props) {
  const singleSeries = row.seriesEntries.length === 1 ? row.seriesEntries[0] : null;
  const editable = canManage && row.status !== "ARCHIVED";
  const editHref = singleSeries ? buildTrainingSeriesEditHref(singleSeries.seriesId) : null;
  const status = trainingManagementStatusPresentation(row.status);
  const identityAccent = resolveTeamIdentityAccentClass(row.teamSeasonId);
  const timeDetails = row.timeDetailLines?.join(" · ");

  const identityBlock = (
    <div className="flex min-w-0 items-start gap-3">
      {row.sceTrainingPresentation?.tenantClub && (
        <ClubCrest identity={row.sceTrainingPresentation.tenantClub} density="board" />
      )}
      {row.sceTrainingPresentation ? (
        <SceTrainingCard
          model={row.sceTrainingPresentation}
          density="COMPACT"
          fmtCfg={{ locale: "de-CH", timezone: "Europe/Zurich" }}
          linkToDetail={false}
          showStatus={false}
          surface="list-row"
          className="flex-1 border-0 bg-transparent p-0 shadow-none"
          testId="training-management-sce-card"
        />
      ) : row.activityPresentation ? (
        <>
          <SportingActivityMetaRail
            activityKind="TRAINING"
            typeLabel="TRAINING"
            density="management"
            className="hidden sm:flex"
          />
          <SportingActivityIdentity
            presentation={row.activityPresentation}
            mode="management"
            className="flex-1"
            showTypeLine={false}
          />
        </>
      ) : (
        <>
          <span
            className={cn(
              "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.625rem]",
              identityAccent,
              "[[data-sce-theme=white]_&]:bg-[linear-gradient(135deg,var(--surface),var(--sce-primary-light))] [[data-sce-theme=white]_&]:text-[var(--sce-primary)] [[data-sce-theme=white]_&]:ring-[var(--border)] forced-colors:bg-none!",
            )}
            aria-hidden="true"
          >
            <ProductDomainSceIcon name="people" size={20} />
          </span>
          <p className="min-w-0 text-[0.9375rem] font-semibold leading-tight text-[var(--foreground)]">
            {row.title}
          </p>
        </>
      )}
    </div>
  );

  return (
    <article
      className={GRID}
      data-testid={`training-team-row-${row.teamSeasonId}`}
      data-series-id={row.seriesId}
    >
      <div className="relative z-[1] min-w-0 @[56rem]/training:col-span-1">
        {editable && editHref ? (
          <Link
            href={editHref}
            className="flex min-h-11 min-w-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
            data-testid={`training-series-edit-${singleSeries!.seriesId}`}
          >
            {identityBlock}
          </Link>
        ) : (
          identityBlock
        )}
      </div>

      <TrainingWeekdayPills weekdays={row.weekdays} className="col-span-2 @[56rem]/training:col-span-1" />

      <div
        className="min-w-0 self-center text-sm tabular-nums text-[var(--foreground)] @[56rem]/training:col-span-1"
        data-testid="training-series-row-time"
      >
        {timeDetails ? (
          <p title={timeDetails} aria-label={`${row.timeLabel}: ${timeDetails}`}>
            {row.timeLabel}
          </p>
        ) : (
          <p aria-label={row.timeLabel ? `Zeit: ${row.timeLabel}` : undefined}>{row.timeLabel}</p>
        )}
      </div>

      <TrainingFacilityManagementCell
        label={row.facilityLabel}
        venueName={row.facilityVenueName}
        resourceLabel={row.facilityResourceLabel}
        extraCount={row.facilityExtraCount}
        className="col-span-2 row-start-4 @[56rem]/training:row-auto @[56rem]/training:col-span-1"
      />

      <div className="flex items-center justify-end @[56rem]/training:justify-start @[56rem]/training:col-span-1">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
            status.badgeClassName,
            "text-[var(--foreground)]",
          )}
        >
          <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", status.dotClassName)} aria-hidden="true" />
          {status.label}
        </span>
      </div>

      <div className="relative z-[1] flex items-center justify-end self-start @[56rem]/training:self-center [&_button]:min-h-11 [&_button]:min-w-11 @max-[56rem]/training:col-start-2 @max-[56rem]/training:row-start-1 @[56rem]/training:col-span-1">
        <TrainingSeriesRowContextMenu
          teamSeasonId={row.teamSeasonId}
          teamLabel={row.teamDisplayName}
          wochenplanerHref={wochenplanerHref}
          seriesEntries={row.seriesEntries}
          canManage={canManage}
          canDelete={canDelete}
        />
      </div>

      <div
        className="pointer-events-none absolute inset-0 motion-safe:transition-colors motion-safe:duration-150 group-hover:bg-[var(--surface-2)]/35"
        aria-hidden="true"
      />
    </article>
  );
}
