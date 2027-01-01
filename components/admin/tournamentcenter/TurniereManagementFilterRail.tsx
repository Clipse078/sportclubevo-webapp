"use client";

import Link from "next/link";
import { useId } from "react";
import { useRouter } from "next/navigation";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { SCE_FORM_CONTROL_MICRO_UX_MARKERS } from "@/lib/design-system/sce-form-control-micro-ux";
import type { TurniereFilterOption } from "@/lib/tournaments/management-view";
import { TOURNAMENT_STATUS_LABELS } from "@/lib/tournaments/presentation";
import type { TournamentStatus } from "@/lib/tournaments/types";

type Props = {
  resetHref: string;
  activeCount?: number;
  teamOptions?: { id: string; label: string }[];
  teamFilter?: string | null;
  buildTeamHref?: (value: string | null) => string;
  categoryFilter: string | null;
  ageFilter: string | null;
  statusFilter: TournamentStatus | null;
  locationFilter: string | null;
  ownOnly: boolean;
  publicOnly: boolean;
  categoryOptions: TurniereFilterOption[];
  ageOptions: TurniereFilterOption[];
  locationOptions: TurniereFilterOption[];
  buildCategoryHref: (value: string | null) => string;
  buildAgeHref: (value: string | null) => string;
  buildStatusHref: (value: TournamentStatus | null) => string;
  buildLocationHref: (value: string | null) => string;
  buildOwnOnlyHref: (enabled: boolean) => string;
  buildPublicOnlyHref: (enabled: boolean) => string;
};

const STATUS_OPTIONS: TournamentStatus[] = [
  "DRAFT",
  "SCHEDULED",
  "LIVE",
  "COMPLETED",
  "CANCELLED",
  "POSTPONED",
  "ARCHIVED",
];

function SelectFilter({
  label,
  value,
  options,
  allLabel,
  buildHref,
  router,
}: {
  label: string;
  value: string | null;
  options: TurniereFilterOption[];
  allLabel: string;
  buildHref: (value: string | null) => string;
  router: ReturnType<typeof useRouter>;
}) {
  return (
    <label className="block min-w-0 space-y-1">
      <span className="text-xs font-semibold text-[var(--text-2)]">
        {label}
      </span>
      <select
        className="fca-input min-h-11 w-full min-w-0 max-w-full text-sm"
        value={value ?? ""}
        onChange={(event) => {
          const next = event.target.value || null;
          router.push(buildHref(next));
        }}
        aria-label={label}
      >
        <option value="">{allLabel}</option>
        {value && !options.some((option) => option.value === value) ? (
          <option value={value}>Nicht verfügbar</option>
        ) : null}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function TurniereManagementFilterRail(props: Props) {
  const router = useRouter();
  const ownOnlySwitchId = useId();
  const publicOnlySwitchId = useId();
  const {
    resetHref,
    categoryFilter,
    ageFilter,
    statusFilter,
    locationFilter,
    ownOnly,
    publicOnly,
    categoryOptions,
    ageOptions,
    locationOptions,
    buildCategoryHref,
    buildAgeHref,
    buildStatusHref,
    buildLocationHref,
    buildOwnOnlyHref,
    buildPublicOnlyHref,
  } = props;

  return (
    <section
      id="turniere-filter"
      tabIndex={-1}
      className="min-w-0 scroll-mt-24 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] [[data-sce-theme=white]_&]:bg-[linear-gradient(120deg,var(--surface)_48%,var(--sce-primary-light))] forced-colors:bg-none!"
      aria-label="Filter"
      data-testid="turniere-filter-rail"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--foreground)]">Filter{props.activeCount ? ` (${props.activeCount})` : ""}</h3>
        <Link
          href={resetHref}
          prefetch={false}
          className="inline-flex min-h-11 max-w-full items-center rounded-lg px-1 [overflow-wrap:anywhere] text-sm font-semibold focus-visible:outline-2 text-[var(--sce-primary)] hover:underline"
          data-testid="turniere-filter-reset"
        >
          Zurücksetzen
        </Link>
      </div>

      <div className="space-y-3">
        {props.buildTeamHref && props.teamOptions?.length ? (
          <SelectFilter
            label="Team"
            value={props.teamFilter ?? null}
            options={props.teamOptions.map(({ id, label }) => ({ value: id, label }))}
            allLabel="Alle Teams"
            buildHref={props.buildTeamHref}
            router={router}
          />
        ) : null}
        <SelectFilter
          label="Kategorie"
          value={categoryFilter}
          options={categoryOptions}
          allLabel="Alle Kategorien"
          buildHref={buildCategoryHref}
          router={router}
        />
        <SelectFilter
          label="Altersklasse"
          value={ageFilter}
          options={ageOptions}
          allLabel="Alle Altersklassen"
          buildHref={buildAgeHref}
          router={router}
        />
        <label className="block min-w-0 space-y-1">
          <span className="text-xs font-semibold text-[var(--text-2)]">
            Status
          </span>
          <select
            className="fca-input min-h-11 w-full min-w-0 max-w-full text-sm"
            value={statusFilter ?? ""}
            onChange={(event) => {
              const raw = event.target.value;
              router.push(buildStatusHref(raw ? (raw as TournamentStatus) : null));
            }}
            aria-label="Status"
          >
            <option value="">Alle Status</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {TOURNAMENT_STATUS_LABELS[status] ?? status}
              </option>
            ))}
          </select>
        </label>
        <SelectFilter
          label="Ort"
          value={locationFilter}
          options={locationOptions}
          allLabel="Alle Orte"
          buildHref={buildLocationHref}
          router={router}
        />

        <div className="space-y-2 border-t border-[var(--border)]/60 pt-2">
          <div
            className="flex min-h-11 flex-wrap items-center justify-between gap-3 motion-reduce:[&_*]:transition-none"
            data-testid="turniere-filter-own-only"
            {...{ [SCE_FORM_CONTROL_MICRO_UX_MARKERS.BINARY_SETTING_ROW]: "true" }}
          >
            <label htmlFor={ownOnlySwitchId} className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center [overflow-wrap:anywhere] text-sm text-[var(--text-2)]">
              Nur eigene Turniere
            </label>
            <SwitchThumb
              id={ownOnlySwitchId}
              checked={ownOnly}
              onChange={(checked) => router.push(buildOwnOnlyHref(checked))}
              aria-label="Nur eigene Turniere"
            />
          </div>
          <div
            className="flex min-h-11 flex-wrap items-center justify-between gap-3 motion-reduce:[&_*]:transition-none"
            data-testid="turniere-filter-public-only"
            {...{ [SCE_FORM_CONTROL_MICRO_UX_MARKERS.BINARY_SETTING_ROW]: "true" }}
          >
            <label htmlFor={publicOnlySwitchId} className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center [overflow-wrap:anywhere] text-sm text-[var(--text-2)]">
              Nur öffentliche Turniere
            </label>
            <SwitchThumb
              id={publicOnlySwitchId}
              checked={publicOnly}
              onChange={(checked) => router.push(buildPublicOnlyHref(checked))}
              aria-label="Nur öffentliche Turniere"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
