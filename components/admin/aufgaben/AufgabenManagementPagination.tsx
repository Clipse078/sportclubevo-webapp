import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import type { TaskManagementPaginationNavigation } from "@/lib/tasks/management-pagination";

type Props = {
  page: number;
  pageCount: number;
  rangeStart: number;
  rangeEnd: number;
  totalCount: number;
  navigation: TaskManagementPaginationNavigation;
};

export default function AufgabenManagementPagination({
  page,
  pageCount,
  rangeStart,
  rangeEnd,
  totalCount,
  navigation,
}: Props) {
  if (totalCount === 0) return null;

  return (
    <nav
      className="flex min-w-0 flex-col gap-3 sm:flex-wrap border-t border-[var(--border)]/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
      aria-label="Aufgaben paginieren"
      data-testid="aufgaben-management-pagination"
    >
      <p className="text-sm text-[var(--text-2)]">
        {rangeStart}–{rangeEnd} von {totalCount} Aufgaben
      </p>

      <div className="flex min-w-0 max-w-full items-center justify-center gap-1">
        {navigation.previousHref === null ? (
          <span
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] opacity-40"
            aria-hidden="true"
          >
            <ChevronLeft className="h-4 w-4" />
          </span>
        ) : (
          <Link
            href={navigation.previousHref}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-transparent text-[var(--text-2)] transition-colors hover:border-[var(--border)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
            aria-label="Vorherige Seite"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
        )}

        <div className="flex min-w-0 flex-wrap justify-center gap-1">
          {navigation.pageLinks.map(({ page: pageNumber, href }) => (
            <Link
              key={pageNumber}
              href={href}
              aria-label={`Seite ${pageNumber}`}
              aria-current={pageNumber === page ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl px-2 text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]",
                pageNumber === page
                  ? "border border-[var(--sce-primary)] bg-[var(--surface-2)] font-semibold"
                  : "border border-transparent text-[var(--text-2)] hover:bg-[var(--surface-2)]",
              )}
            >
              {pageNumber}
            </Link>
          ))}
        </div>

        {navigation.nextHref === null || page >= pageCount ? (
          <span
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] opacity-40"
            aria-hidden="true"
          >
            <ChevronRight className="h-4 w-4" />
          </span>
        ) : (
          <Link
            href={navigation.nextHref}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-transparent text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
            aria-label="Nächste Seite"
          >
            <ChevronRight className="h-4 w-4" />
          </Link>
        )}
      </div>
    </nav>
  );
}
