"use client";

import { useRouter } from "next/navigation";
import type { RequirementManagementQueryState } from "@/lib/requirements/management-navigation";
import { buildRequirementManagementHref } from "@/lib/requirements/management-navigation";
import { REQUIREMENT_MANAGEMENT_SORT_LABELS } from "@/lib/requirements/management-navigation";

type Props = {
  query: RequirementManagementQueryState;
  basePath: string;
};

export default function RequirementsManagementFilters({ query, basePath }: Props) {
  const router = useRouter();

  function navigate(patch: Partial<RequirementManagementQueryState>) {
    router.push(buildRequirementManagementHref(basePath, query, { ...patch, page: 1 }));
  }

  return (
    <div
      className="grid min-w-0 gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]"
      data-testid="requirements-management-filters"
    >
      <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-[var(--text-2)]">
        Suche
        <input
          type="search"
          defaultValue={query.search}
          placeholder="Titel…"
          className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base font-normal text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
          data-testid="requirements-filter-search"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              navigate({ search: (e.target as HTMLInputElement).value.trim() });
            }
          }}
          onBlur={(e) => {
            const value = e.target.value.trim();
            if (value !== query.search) navigate({ search: value });
          }}
        />
      </label>

      <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-[var(--text-2)]">
        Status
        <select
          className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base font-normal text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
          value={query.status}
          data-testid="requirements-filter-status"
          onChange={(e) => navigate({ status: e.target.value as RequirementManagementQueryState["status"] })}
        >
          <option value="ALL">Alle</option>
          <option value="DRAFT">Entwurf</option>
          <option value="ACTIVE">Aktiv</option>
          <option value="CLOSED">Abgeschlossen</option>
          <option value="CANCELLED">Abgebrochen</option>
        </select>
      </label>

      <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-[var(--text-2)]">
        Fälligkeit
        <select
          className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base font-normal text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
          value={query.deadline}
          data-testid="requirements-filter-deadline"
          onChange={(e) =>
            navigate({ deadline: e.target.value as RequirementManagementQueryState["deadline"] })
          }
        >
          <option value="ALL">Alle</option>
          <option value="OVERDUE">Überfällig</option>
        </select>
      </label>

      <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-[var(--text-2)]">
        Sortierung
        <select
          className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base font-normal text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
          value={query.sort}
          data-testid="requirements-filter-sort"
          onChange={(e) => navigate({ sort: e.target.value as RequirementManagementQueryState["sort"] })}
        >
          {Object.entries(REQUIREMENT_MANAGEMENT_SORT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
