import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { TaskManagementPaginationNavigation } from "@/lib/tasks/management-pagination";

type Props = {
  page: number;
  pageCount: number;
  navigation: TaskManagementPaginationNavigation;
};

export default function AufgabenManagementPagination({
  page,
  pageCount,
  navigation,
}: Props) {
  if (pageCount < 2) return null;

  return (
    <nav
      className="flex min-w-0 justify-center border-t border-[var(--border)]/80 px-3 py-2 sm:justify-end"
      aria-label="Aufgaben paginieren"
      data-testid="aufgaben-management-pagination"
    >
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
            href={`${navigation.previousHref}#aufgaben-result-count`}
            prefetch={false}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-transparent text-[var(--text-2)] transition-colors hover:border-[var(--border)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
            aria-label="Vorherige Seite"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
        )}

        <div className="flex min-w-0 flex-wrap justify-center gap-1">
          {navigation.pageLinks.map(({ page: pageNumber, href }) => pageNumber === page ? (
            <span
              key={pageNumber}
              aria-current="page"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-[var(--sce-primary)] bg-[var(--surface-2)] px-2 text-sm font-semibold tabular-nums"
            >
              <span className="sr-only">Aktuelle Seite </span>
              {pageNumber}
            </span>
          ) : (
            <Link
              key={pageNumber}
              href={`${href}#aufgaben-result-count`}
              prefetch={false}
              aria-label={`Seite ${pageNumber}`}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-transparent px-2 text-sm tabular-nums text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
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
            href={`${navigation.nextHref}#aufgaben-result-count`}
            prefetch={false}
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
