"use client";

import { useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Edit, Search } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import VisibilityScopeBadge from "@/components/admin/shared/VisibilityScopeBadge";
import type { VisibilityScopeValue } from "@/components/admin/shared/VisibilityScopeSelect";
import { meetingApprovalAggregateStatusLabel } from "@/lib/club-development/process-approval-presentation";
import type { ClubDevelopmentProcessStatus, MeetingApprovalAggregateStatus } from "@prisma/client";

export type ProcessListItemShape = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  status: ClubDevelopmentProcessStatus;
  owner: string | null;
  approvalRequired: boolean;
  approvalStatus: MeetingApprovalAggregateStatus;
  visibilityScope: VisibilityScopeValue;
};

const PAGE_SIZE = 20;

const STATUS = {
  DRAFT: { label: "Entwurf", variant: "default" },
  ACTIVE: { label: "Aktiv", variant: "success" },
  ARCHIVED: { label: "Archiviert", variant: "secondary" },
} as const satisfies Record<ClubDevelopmentProcessStatus, { label: string; variant: string }>;

const focusOutline =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]";

type VereinsleitungProzesseListProps = {
  processes: ProcessListItemShape[];
  canManage: boolean;
};

export default function VereinsleitungProzesseList({
  processes,
  canManage,
}: VereinsleitungProzesseListProps) {
  const listId = useId();
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return processes.filter(({ status, title, summary, owner }) =>
      (statusFilter === "ALL" || status === statusFilter) &&
      (!term || [title, summary, owner].some((value) => value?.toLowerCase().includes(term))),
    );
  }, [processes, query, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const firstIndex = (currentPage - 1) * PAGE_SIZE;
  const visibleProcesses = filtered.slice(firstIndex, firstIndex + PAGE_SIZE);
  const hasFilters = query.trim().length > 0 || statusFilter !== "ALL";

  function resetFilters() {
    setQuery("");
    setStatusFilter("ALL");
    setPage(1);
    search.current?.focus();
  }

  function goToPage(nextPage: number) {
    if (nextPage < 1 || nextPage > pageCount) return;
    setPage(nextPage);
    results.current?.focus();
  }

  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 basis-full sm:max-w-md sm:flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--muted)]"
          />
          <input
            ref={search}
            type="search"
            aria-label="Prozesse durchsuchen"
            aria-controls={listId}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Prozesse durchsuchen…"
            className={`min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-3 text-base sm:text-sm ${focusOutline}`}
            data-testid="process-list-search"
          />
        </div>
        <select
          aria-label="Prozessstatus"
          aria-controls={listId}
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setPage(1);
          }}
          className={`min-h-11 min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base sm:text-sm ${focusOutline}`}
          data-testid="process-status-filter"
        >
          <option value="ALL">Alle Status</option>
          {Object.entries(STATUS).map(([value, { label }]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        {hasFilters ? (
          <button
            type="button"
            onClick={resetFilters}
            className={`min-h-11 rounded-xl px-3 text-sm text-[var(--sce-primary)] hover:bg-[var(--surface-2)] ${focusOutline}`}
          >
            Filter zurücksetzen
          </button>
        ) : null}
      </div>
      <div id={listId}>
        <div
          ref={results}
          tabIndex={-1}
          role="status"
          aria-atomic="true"
          className={`mb-2 w-fit rounded-sm text-sm text-[var(--text-2)] ${focusOutline}`}
        >
          {filtered.length
            ? `${firstIndex + 1}–${firstIndex + visibleProcesses.length} von ${filtered.length} ${filtered.length === 1 ? "Prozess" : "Prozessen"}`
            : "Keine Prozesse entsprechen den Filtern."}
        </div>
        {visibleProcesses.length ? (
          <ul
            aria-label="Prozesse"
            className="divide-y divide-[var(--border)] rounded-[18px] border border-[var(--border)] bg-[var(--surface)] shadow-sm"
          >
            {visibleProcesses.map((process) => {
              const status = STATUS[process.status];
              const href = `/vereinsleitung/prozesse/${process.slug}`;
              return (
                <li key={process.id} className="flex items-start gap-2 p-3 sm:gap-4 sm:px-4">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={href}
                      prefetch={false}
                      className={`inline-flex min-h-11 max-w-full items-center rounded-lg font-semibold text-[var(--foreground)] hover:text-[var(--sce-primary)] hover:underline ${focusOutline}`}
                    >
                      <span className="min-w-0">{process.title}</span>
                    </Link>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={status.variant} size="sm">{status.label}</Badge>
                      <VisibilityScopeBadge scope={process.visibilityScope} />
                      {process.approvalRequired ? (
                        <Badge variant="info" size="sm">
                          {meetingApprovalAggregateStatusLabel(process.approvalStatus)}
                        </Badge>
                      ) : null}
                    </div>
                    {process.summary ? (
                      <p className="mt-2 text-sm text-[var(--text-2)]">{process.summary}</p>
                    ) : null}
                    {process.owner ? (
                      <p className="mt-2 flex min-w-0 items-center gap-2 text-sm text-[var(--text-2)]">
                        <PersonAvatar name={process.owner} size={24} />
                        <span className="min-w-0">Verantwortlich: {process.owner}</span>
                      </p>
                    ) : null}
                  </div>
                  {canManage ? (
                    <Link
                      href={`${href}/edit`}
                      prefetch={false}
                      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)] ${focusOutline}`}
                      title="Bearbeiten"
                      aria-label={`Bearbeiten · ${process.title}`}
                    >
                      <Edit aria-hidden="true" className="size-4" />
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {pageCount > 1 ? (
          <nav aria-label="Prozessseiten" className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage === 1}
              className={`min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm disabled:opacity-50 ${focusOutline}`}
            >
              Zurück
            </button>
            <span className="text-sm text-[var(--text-2)]">Seite {currentPage} von {pageCount}</span>
            <button
              type="button"
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage === pageCount}
              className={`min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm disabled:opacity-50 ${focusOutline}`}
            >
              Weiter
            </button>
          </nav>
        ) : null}
      </div>
    </div>
  );
}
