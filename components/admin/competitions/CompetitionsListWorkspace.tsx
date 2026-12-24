"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SceDensePagination } from "@/components/sce/dense/SceDensePagination";
import { CompetitionSceIcon } from "@/components/icons/domain-sce-icon-components";
import type { CompetitionListItem } from "@/lib/competitions/dto";
import { SceDenseSurface } from "@/components/sce/dense";
import { SceEmptyState } from "@/components/sce/feedback/SceEmptyState";
import CompetitionsOperationalToolbar from "./CompetitionsOperationalToolbar";
import CompetitionsTable from "./CompetitionsTable";

type Props = {
  competitions: CompetitionListItem[];
  page: number;
  pageCount: number;
  pageSize: number;
  totalItems: number;
  canSync: boolean;
  canManage?: boolean;
  canDelete?: boolean;
  initialSearch?: string;
  initialProvider?: string;
  initialIncludeArchived?: boolean;
  hasSearchFilter?: boolean;
};

export default function CompetitionsListWorkspace({
  competitions, page, pageCount, pageSize, totalItems, canSync,
  canManage = false,
  canDelete = false,
  initialSearch = "",
  initialProvider = "",
  initialIncludeArchived = false,
  hasSearchFilter = false,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const summary = useRef<HTMLParagraphElement>(null);
  const requested = useRef<number | null>(null);
  const [pending, navigate] = useTransition();
  const [debouncing, setDebouncing] = useState(false);
  const updating = debouncing || pending;

  useEffect(() => {
    if (requested.current === null || pending) return;
    if (requested.current === page) summary.current?.focus();
    requested.current = null;
  }, [page, pending]);

  function changePage(next: number) {
    if (updating || next < 1 || next > pageCount) return;
    const query = new URLSearchParams(params.toString());
    if (next === 1) query.delete("page");
    else query.set("page", String(next));
    requested.current = next;
    navigate(() => router.push(query.size ? pathname + "?" + query : pathname, { scroll: false }));
  }

  return (
    <SceDenseSurface
      feedbackSurfaceId="competitions-list"
      aria-label="Wettkämpfe"
      data-testid="competitions-dense-surface"
    >
      <CompetitionsOperationalToolbar
        initialSearch={initialSearch}
        initialProvider={initialProvider}
        initialIncludeArchived={initialIncludeArchived}
        canManage={canManage}
        canSync={canSync}
        onDebounce={setDebouncing}
        onFilter={href => {
          requested.current = null;
          navigate(() => router.replace(href, {scroll:false}));
        }}
      />

      <p role="status" ref={summary} tabIndex={-1}
        className="scroll-mt-28 px-4 py-2 text-sm font-medium tabular-nums text-[var(--text-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
        {updating ? "Wettkämpfe werden geladen…" :
          `${totalItems} ${totalItems === 1 ? "Wettkampf" : "Wettkämpfe"}${hasSearchFilter ? " in dieser Auswahl" : ""}`}
        {!updating && pageCount > 1 ? ` · Seite ${page} von ${pageCount}` : ""}
      </p>
      <div inert={updating} aria-busy={updating} className="min-w-0">
      {competitions.length === 0 ? (
        <SceEmptyState
          variant={hasSearchFilter ? "FILTERED_NO_RESULTS" : "NO_DATA"}
          icon={<CompetitionSceIcon className="h-10 w-10" />}
          title={hasSearchFilter ? "Keine Treffer" : "Keine Wettkämpfe vorhanden"}
          description={
            hasSearchFilter
              ? "Keine Wettkämpfe für diese Auswahl. Passe die Filter an."
              : canSync ? "Erstelle einen Wettkampf oder synchronisiere den Anbieter." : canManage ? "Erstelle einen Wettkampf." : "Noch keine Wettkämpfe vorhanden."
          }
          contained
        />
      ) : (
        <CompetitionsTable
          key={JSON.stringify([page, canManage, canDelete])}
          competitions={competitions}
          canManage={canManage}
          canDelete={canDelete}
        />
      )}
      <SceDensePagination
        page={page} pageCount={pageCount} pageSize={pageSize} totalItems={totalItems}
        onPageChange={changePage}
        className="[&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-[var(--sce-primary)]"
      />
      </div>
    </SceDenseSurface>
  );
}
