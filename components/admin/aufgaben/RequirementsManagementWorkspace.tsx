import { sceStatusTone } from "@/lib/design-system/status-tone";
import Link from "next/link";
import type {
  RequirementManagementListItem,
  RequirementManagementSummary,
} from "@/lib/requirements/management-service";
import type { RequirementManagementQueryState } from "@/lib/requirements/management-navigation";
import {
  buildRequirementManagementHref,
  requirementDetailHref,
} from "@/lib/requirements/management-navigation";
import {
  formatRequirementConfirmationAggregateLabel,
  formatRequirementOpenLabel,
  formatRequirementOverviewProgressLabel,
  formatRequirementProgressLabel,
  formatRequirementRecipientCountLabel,
  REQUIREMENT_STATUS_LABELS,
} from "@/lib/requirements/presentation";
import RequirementsManagementFilters from "./RequirementsManagementFilters";
import AufgabenDomainLoadError from "./AufgabenDomainLoadError";

type Props = {
  locale: string;
  timeZone: string;
  query: RequirementManagementQueryState;
  summary: RequirementManagementSummary;
  items: RequirementManagementListItem[];
  totalCount: number;
  page: number;
  pageCount: number;
  canCreate: boolean;
  canCreateInModal?: boolean;
  loadError?: boolean;
};

function formatDue(iso: string | null, locale: string, timeZone: string): string {
  if (!iso) return "Kein Termin";
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

export default function RequirementsManagementWorkspace({
  locale,
  timeZone,
  query,
  summary,
  items,
  totalCount,
  page,
  pageCount,
  canCreate,
  canCreateInModal = false,
  loadError = false,
}: Props) {
  const basePath = "/dashboard/aufgaben";

  return (
    <div className="space-y-4" data-testid="requirements-management-workspace">
      <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm shadow-sm sm:grid-cols-4" data-testid="requirements-kpi-row">
        {[
          { label: "Aktiv", value: summary.active },
          { label: "Offen", value: summary.openRecipients },
          { label: "Überfällig", value: summary.overdue },
          { label: "Erledigt", value: summary.completed },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="min-w-0 [overflow-wrap:anywhere] sm:border-l sm:border-[var(--border)] sm:pl-4 sm:first:border-0 sm:first:pl-0"
          >
            <dt className="text-sm font-medium text-[var(--text-2)]"><span data-sce-status-tone={sceStatusTone(kpi.label)}>{kpi.label}</span></dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-[var(--foreground)]">{kpi.value}</dd>
          </div>
        ))}
      </dl>

      <RequirementsManagementFilters query={query} basePath={basePath} />

      {loadError ? (
        <AufgabenDomainLoadError
          context="AUFGABEN_REQUIREMENTS_LOAD"
          testId="requirements-load-error"
        />
      ) : null}

      {!loadError && items.length === 0 ? (
        <div
          className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-10 text-center"
          data-testid="requirements-empty"
        >
          <p className="text-sm font-medium text-[var(--foreground)]">Noch keine Anforderungen.</p>
          <p className="mt-1 text-sm text-[var(--text-2)]">
            Nutze «Erstellen» oben, wenn mehrere Personen etwas individuell bestätigen sollen.
          </p>
        </div>
      ) : null}

      {!loadError && items.length > 0 ? (
        <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full text-left text-sm" data-testid="requirements-list">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-2)] text-sm text-[var(--muted)]">
              <tr>
                <th className="px-3 py-2 font-medium">Titel</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">Status</th>
                <th className="hidden px-3 py-2 font-medium lg:table-cell">Fortschritt</th>
                <th className="px-3 py-2 font-medium">Fälligkeit</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const req = item.requirement;
                const progress = formatRequirementProgressLabel(
                  item.aggregate,
                  req.draftAudiencePersonIds.length,
                  req.status,
                );
                const confirmationAggregate = formatRequirementConfirmationAggregateLabel(
                  item.aggregate,
                  req.status,
                );
                const compactProgress = formatRequirementOverviewProgressLabel(item.aggregate);
                const openLabel = formatRequirementOpenLabel(item.aggregate);
                const recipientCount = formatRequirementRecipientCountLabel(
                  item.aggregate,
                  req.draftAudiencePersonIds.length,
                  req.status,
                );
                return (
                  <tr
                    key={req.id}
                    className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-2)] focus-within:bg-[var(--surface-2)]"
                  >
                    <td className="px-3 py-3 [overflow-wrap:anywhere]">
                      <Link
                        href={requirementDetailHref(req.id)}
                        className="rounded-sm font-semibold text-[var(--foreground)] hover:text-[var(--sce-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
                        data-testid={`requirement-row-${req.id}`}
                      >
                        {req.title}
                      </Link>
                      {item.creatorLabel ? (
                        <p className="mt-0.5 text-xs text-[var(--muted)]">{item.creatorLabel}</p>
                      ) : null}
                      <div className="mt-1 space-y-1 text-xs text-[var(--text-2)] lg:hidden">
                        <p className="md:hidden">
                          <span data-sce-status-tone={sceStatusTone(REQUIREMENT_STATUS_LABELS[req.status])}>{REQUIREMENT_STATUS_LABELS[req.status]}</span>
                          {req.status !== "DRAFT" && item.isOverdue ? (
                            <span className="ml-2 font-semibold text-[var(--sce-danger)]">Überfällig</span>
                          ) : null}
                        </p>
                        {req.status !== "DRAFT" && (
                          <p>{confirmationAggregate ?? compactProgress ?? progress}</p>
                        )}
                      </div>
                    </td>
                    <td className="hidden px-3 py-2.5 md:table-cell">
                      <span className="inline-flex rounded-full border border-[var(--border)] px-2 py-0.5 text-xs text-[var(--text-2)]">
                        <span data-sce-status-tone={sceStatusTone(confirmationAggregate ?? REQUIREMENT_STATUS_LABELS[req.status])}>{confirmationAggregate ?? REQUIREMENT_STATUS_LABELS[req.status]}</span>
                      </span>
                      {req.status !== "DRAFT" && item.isOverdue ? (
                        <span className="ml-2 text-xs font-semibold text-[var(--sce-danger)]">Überfällig</span>
                      ) : null}

                    </td>
                    <td className="hidden px-3 py-2.5 lg:table-cell">
                      <div className="space-y-1">
                        <p className="text-xs text-[var(--text-2)]">
                          {confirmationAggregate ?? compactProgress ?? progress}
                        </p>
                        <p className="text-xs text-[var(--muted)]">{recipientCount}</p>
                        {openLabel ? <p className="text-xs text-[var(--muted)]">{openLabel}</p> : null}
                        {item.aggregate && req.status !== "DRAFT" ? (
                          <div
                            className="h-1.5 w-full max-w-[8rem] overflow-hidden rounded-full bg-[var(--surface-2)]"
                            role="progressbar"
                            aria-valuenow={item.aggregate.resolvedPercent}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={`Fortschritt ${item.aggregate.resolvedPercent} Prozent`}
                          >
                            <div
                              className="h-full rounded-full bg-[var(--accent)]"
                              style={{ width: `${item.aggregate.resolvedPercent}%` }}
                            />
                          </div>
                        ) : null}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs tabular-nums text-[var(--text-2)]">
                      {formatDue(req.dueAt, locale, timeZone)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {pageCount > 1 ? (
        <nav className="flex flex-wrap items-center justify-between gap-2 text-sm" aria-label="Seiten">
          <span className="text-[var(--muted)]">
            {totalCount} Anforderung{totalCount === 1 ? "" : "en"}
          </span>
          <div className="flex gap-2">
            {page > 1 ? (
              <Link
                href={buildRequirementManagementHref(basePath, query, { page: page - 1 })}
                className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-3 font-medium hover:bg-[var(--surface-2)]"
              >
                Zurück
              </Link>
            ) : null}
            {page < pageCount ? (
              <Link
                href={buildRequirementManagementHref(basePath, query, { page: page + 1 })}
                className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-3 font-medium hover:bg-[var(--surface-2)]"
              >
                Weiter
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
