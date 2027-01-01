"use client";

import { Suspense, lazy, useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { WorkspaceDialogLoading } from "./WorkspaceDialogLoading";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, FolderInput, Layers, Link2, Search } from "lucide-react";
import { buildWorkspaceInternalLink } from "@/lib/workspace/internal-links";
import { discoverWorkspaceFiles, type WorkspaceFileFilter, type WorkspaceFileSort } from "@/lib/workspace/ui/workspace-list-discovery";

import type { WorkspaceDocumentListItemDto } from "@/lib/workspace/document-dto";
import type { WorkspaceFolderDto } from "@/lib/workspace/dto";
import type { DocumentInspectorWorkflowCapabilitiesDto } from "@/lib/workspace/document-inspector/document-inspector-dto";
import type { ContextualTaskCreateDialogProps } from "@/components/admin/aufgaben/contextual/ContextualTaskCreateDialog";
import {
  readStoredWorkspaceListColumns,
  readStoredWorkspaceListDensity,
  type WorkspaceListColumnPrefs,
  type WorkspaceListDensity,
} from "@/lib/workspace/ui/workspace-view-preferences";

import { WorkspaceDocumentRow } from "./WorkspaceDocumentRow";
import { WorkspaceListViewOptions } from "./WorkspaceListViewOptions";

import { WORKSPACE_BATCH_MOVE_LIMIT } from "@/lib/workspace/ui/workspace-batch-move";

const WorkspaceBatchMoveDialog = lazy(() => import("./WorkspaceBatchMoveDialog").then(module => ({ default: module.WorkspaceBatchMoveDialog })));

const BULK_LINK_LIMIT = 50;
const DOCUMENT_PAGE_SIZE = 10;
const EMPTY_SELECTED_IDS: string[] = [];

// CSS remains the first-paint authority; after hydration do not mount the
// metadata/accessory cells that are already hidden at this breakpoint.
// One listener per table (not per document) and a scalar stable snapshot.
function subscribeColumnTier(notify: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
}
function getColumnTier() {
  if (typeof window === "undefined") return 4;
  const width = window.innerWidth;
  return width >= 1280 ? 4 : width >= 1024 ? 3 : width >= 768 ? 2 : width >= 640 ? 1 : 0;
}
const getServerColumnTier = () => 4;

type BulkSelection = { scope: string; active: boolean; ids: string[]; status: "idle" | "pending" | "copied" | "failed" };

type WorkspaceDocumentTableProps = {
  documents: WorkspaceDocumentListItemDto[];
  selectedDocumentId?: string | null;
  onSelectDocument?: (id: string) => void;
  folders?: WorkspaceFolderDto[];
  currentFolderLabel?: string;
  workflowCapabilities?: DocumentInspectorWorkflowCapabilitiesDto;
  taskCreateDialogProps?: Omit<
    ContextualTaskCreateDialogProps,
    "open" | "onOpenChange"
  > | null;
  onCreateRequirement?: () => void;
  viewOptionsSlot?: React.ReactNode;
};

export function WorkspaceDocumentTable({
  documents,
  selectedDocumentId,
  onSelectDocument,
  folders = [],
  currentFolderLabel = "",
  workflowCapabilities = { canCreateTask: false, canCreateRequirement: false },
  taskCreateDialogProps = null,
  onCreateRequirement,
  viewOptionsSlot,
}: WorkspaceDocumentTableProps) {
  const t = useTranslations("Workspace.table");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<WorkspaceFileFilter>("all");
  const [sort, setSort] = useState<WorkspaceFileSort>("original");
  const filtered = useMemo(() => discoverWorkspaceFiles(documents, { query, filter, sort, locale }), [documents, query, filter, sort, locale]);
  const filterActive = query.trim() !== "" || filter !== "all";
  // All matching authorized documents are still searched, counted and
  // selectable. Render a finite page rather than mounting a folder's entire
  // action-heavy table on a narrow device. Page changes never change scope.
  const pageCount = Math.max(1, Math.ceil(filtered.length / DOCUMENT_PAGE_SIZE));
  const selectionPage = () => {
    const index = filtered.findIndex(document => document.id === selectedDocumentId);
    return index < 0 ? null : Math.floor(index / DOCUMENT_PAGE_SIZE);
  };
  const [page, setPage] = useState(() => ({ index: selectionPage() ?? 0, selected: selectedDocumentId }));
  if (page.selected !== selectedDocumentId) {
    setPage({ index: selectionPage() ?? Math.min(page.index, pageCount - 1), selected: selectedDocumentId });
  } else if (page.index >= pageCount) {
    setPage({ ...page, index: pageCount - 1 });
  }
  const pageIndex = Math.min(page.index, pageCount - 1);
  const pageStart = pageIndex * DOCUMENT_PAGE_SIZE;
  const pageEnd = Math.min(pageStart + DOCUMENT_PAGE_SIZE, filtered.length);
  const pageDocuments = filtered.slice(pageStart, pageEnd);
  function goToPage(index: number) {
    const target = Math.max(0, Math.min(index, pageCount - 1));
    setPage(current => current.index === target ? current : { ...current, index: target });
  }
  const eligible = useMemo(() => filtered.filter(document => document.status === "ACTIVE"), [filtered]);
  const scope = useMemo(() => JSON.stringify([query, filter, eligible.map(document => document.id).sort()]), [query, filter, eligible]);
  const [bulk, setBulk] = useState<BulkSelection>({ scope, active: false, ids: [], status: "idle" });
  // Scope changes (filter, refreshed ACL/list) invalidate the whole selection before rendering.
  if (bulk.active && bulk.scope !== scope) setBulk({ scope, active: true, ids: [], status: "idle" });
  const selectedIds = bulk.scope === scope ? bulk.ids : EMPTY_SELECTED_IDS;
  const selectedDocuments = useMemo(() => selectedIds.length === 0 ? [] :
    eligible.filter(document => selectedIds.includes(document.id)), [eligible, selectedIds]);
  const [bulkMove, setBulkMove] = useState<{ scope: string; documents: WorkspaceDocumentListItemDto[] } | null>(null);
  const showMove = bulk.active && folders.length > 0 && eligible.some(document => document.canEditDocument === true);
  const canMoveSelection = selectedDocuments.length >= 2 && selectedDocuments.length <= WORKSPACE_BATCH_MOVE_LIMIT &&
    selectedDocuments.every(document => document.canEditDocument === true && document.folderId === selectedDocuments[0]?.folderId);
  const busy = bulk.scope === scope && bulk.status === "pending";
  const actionClass = "inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] disabled:opacity-50";

  const toggleBulkDocument = useCallback((id: string) => {
    if (busy || !eligible.some(document => document.id === id)) return;
    setBulk(current => {
      if (current.scope !== scope || !current.active || current.status === "pending") return current;
      const ids = current.ids.includes(id) ? current.ids.filter(value => value !== id) :
        current.ids.length < BULK_LINK_LIMIT ? [...current.ids, id] : current.ids;
      return { ...current, ids, status: "idle" };
    });
  }, [busy, eligible, scope, setBulk]);

  async function copySelectedLinks() {
    if (!bulk.active || busy || bulk.scope !== scope || selectedDocuments.length === 0) return;
    const pending: BulkSelection = { ...bulk, status: "pending" };
    setBulk(pending);
    try {
      const links = selectedDocuments.map(document => `${window.location.origin}${buildWorkspaceInternalLink({ type: "document", documentId: document.id })}`);
      await navigator.clipboard.writeText(links.join("\n"));
      setBulk(current => current === pending ? { ...pending, status: "copied" } : current);
    } catch {
      setBulk(current => current === pending ? { ...pending, status: "failed" } : current);
    }
  }
  const [density, setDensity] = useState<WorkspaceListDensity>(() =>
    readStoredWorkspaceListDensity(),
  );
  const [columns, setColumns] = useState<WorkspaceListColumnPrefs>(() =>
    readStoredWorkspaceListColumns(),
  );
  const columnTier = useSyncExternalStore(subscribeColumnTier, getColumnTier, getServerColumnTier);
  const visibleColumns = useMemo<WorkspaceListColumnPrefs>(() => ({
    modified: columns.modified && columnTier >= 1,
    size: columns.size && columnTier >= 2,
    version: columns.version && columnTier >= 3,
    uploadedBy: columns.uploadedBy && columnTier >= 4,
  }), [columns, columnTier]);


  if (documents.length === 0) {
    return null;
  }

  const headerPy = density === "compact" ? "py-2" : "py-2.5";

  return (
    <div
      role="region"
      tabIndex={0}
      aria-label={t("tableAriaLabel")}
      className="min-w-0 max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-2">
        <label className="relative flex min-w-0 flex-1 basis-44 items-center">
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--muted)]" aria-hidden />
          <input type="search" value={query} onChange={event => { setQuery(event.target.value); goToPage(0); }}
            aria-label={t("searchInFolder")} placeholder={t("searchInFolder")}
            className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-sm focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]" />
        </label>
        <select value={filter} aria-label={t("fileTypeLabel")} onChange={event => { setFilter(event.target.value as WorkspaceFileFilter); goToPage(0); }}
          className="min-h-11 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm">
          <option value="all">{t("filterAll")}</option>
          <option value="pdf">PDF</option>
          <option value="image">{t("filterImages")}</option>
          <option value="other">{t("filterOther")}</option>
          <option value="unversioned">{t("filterUnversioned")}</option>
        </select>
        <select value={sort} aria-label={t("sortLabel")} onChange={event => { setSort(event.target.value as WorkspaceFileSort); goToPage(0); }}
          className="min-h-11 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm">
          <option value="original">{t("sortDefault")}</option>
          <option value="name">{t("sortName")}</option>
          <option value="modified">{t("sortNewest")}</option>
        </select>
        {eligible.length > 0 || bulk.active ? <button type="button" aria-pressed={bulk.active} disabled={busy}
          onClick={() => setBulk({ scope, active: !bulk.active, ids: [], status: "idle" })}
          className={`${actionClass} aria-pressed:border-[var(--sce-primary)] aria-pressed:text-[var(--sce-primary)]`}>
          <Layers className="h-4 w-4 shrink-0" aria-hidden />{t("bulkSelection")}
        </button> : null}
        <div>{viewOptionsSlot ?? (
          <WorkspaceListViewOptions
            onDensityChange={setDensity}
            onColumnsChange={setColumns}
          />
        )}</div>
      </div>
      {bulk.active ? <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-2" data-testid="workspace-bulk-selection">
        <p role="status" className="min-w-0 flex-1 basis-32 text-sm font-medium text-[var(--text-2)]">{t("bulkSelectedCount", { count: selectedDocuments.length })}</p>
        {eligible.length > 0 && eligible.length <= BULK_LINK_LIMIT ? <button type="button" disabled={busy || selectedDocuments.length === eligible.length}
          className={actionClass} onClick={() => setBulk({ scope, active: true, ids: eligible.map(document => document.id), status: "idle" })}>{t("bulkSelectVisible")}</button> : null}
        <button type="button" disabled={busy || selectedDocuments.length === 0} className={actionClass}
          onClick={() => setBulk({ scope, active: true, ids: [], status: "idle" })}>{t("bulkClear")}</button>
        <button type="button" disabled={busy || selectedDocuments.length === 0} onClick={() => void copySelectedLinks()}
          className={`${actionClass} border-[var(--sce-primary)] text-[var(--sce-primary)]`}>
          <Link2 className="h-4 w-4 shrink-0" aria-hidden />{t("bulkCopyLinks")}
        </button>
        {showMove ? <button type="button" disabled={busy || !canMoveSelection}
          onClick={() => setBulkMove({ scope, documents: [...selectedDocuments] })} className={actionClass}>
          <FolderInput className="h-4 w-4 shrink-0" aria-hidden />{t("bulkMove")}
        </button> : null}
        <p className="basis-full text-xs leading-relaxed text-[var(--text-2)]">{t("bulkLinkHint")}</p>
        {showMove && selectedDocuments.length > 0 && !canMoveSelection ? <p className="basis-full text-xs text-[var(--text-2)]">{t("bulkMoveLimit", { count: WORKSPACE_BATCH_MOVE_LIMIT })}</p> : null}
        {eligible.length > BULK_LINK_LIMIT ? <p className="basis-full text-xs text-[var(--text-2)]">{t("bulkLimit", { count: BULK_LINK_LIMIT })}</p> : null}
        {bulk.scope === scope && bulk.status === "copied" ? <p role="status" className="basis-full text-xs text-[var(--text-2)]">{t("bulkCopied", { count: selectedDocuments.length })}</p> : null}
        {bulk.scope === scope && bulk.status === "failed" ? <p role="alert" className="basis-full text-sm text-[var(--sce-danger)]">{t("bulkCopyFailed")}</p> : null}
      </div> : null}
      {filterActive ? <p role="status" className="px-4 py-2 text-xs text-[var(--text-2)]">{t("filteredCount", { count: filtered.length, total: documents.length })}</p> : null}
      {pageCount > 1 ? (
        <nav aria-label={t("paginationLabel")} className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-1.5" data-testid="workspace-document-pagination">
          <p role="status" className="min-w-0 text-xs font-medium tabular-nums text-[var(--text-2)]">
            {t("paginationRange", { first: pageStart + 1, last: pageEnd, total: filtered.length })}
          </p>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" aria-label={t("paginationPrevious")} onClick={() => goToPage(pageIndex - 1)} disabled={pageIndex === 0}
              className="inline-flex size-11 items-center justify-center rounded-lg border border-[var(--border)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] disabled:opacity-40">
              <ChevronLeft size={18} aria-hidden />
            </button>
            <button type="button" aria-label={t("paginationNext")} onClick={() => goToPage(pageIndex + 1)} disabled={pageIndex + 1 >= pageCount}
              className="inline-flex size-11 items-center justify-center rounded-lg border border-[var(--border)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] disabled:opacity-40">
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
        </nav>
      ) : null}
      {filtered.length === 0 ? (
        <div className="px-4 py-8 text-center">
          <p className="text-sm text-[var(--text-2)]">{t("noMatchingFiles")}</p>
          <button type="button" onClick={() => { setQuery(""); setFilter("all"); goToPage(0); }} className="mt-3 min-h-11 rounded-lg border border-[var(--border)] px-3 text-sm focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">{t("clearFilters")}</button>
        </div>
      ) : <table
        className="w-full border-collapse text-left"
        role="grid"
        aria-label={t("tableAriaLabel")}
        aria-rowcount={filtered.length + 1}
        data-density={density}
        data-workspace-column-tier={columnTier}
      >
        <thead>
          <tr aria-rowindex={1} className="border-b border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text-2)]">
            <th className={`w-10 pl-4 pr-2 ${headerPy}`}>
              <span className="sr-only">{t(bulk.active ? "bulkSelection" : "fileTypeLabel")}</span>
            </th>
            <th className={`px-2 ${headerPy}`}>{t("nameHeader")}</th>
            {visibleColumns.modified ? (
              <th className={`hidden px-4 sm:table-cell ${headerPy}`}>{t("modifiedHeader")}</th>
            ) : null}
            {visibleColumns.size ? (
              <th className={`hidden px-4 md:table-cell ${headerPy}`}>{t("sizeHeader")}</th>
            ) : null}
            {visibleColumns.version ? (
              <th className={`hidden px-4 lg:table-cell ${headerPy}`}>{t("versionHeader")}</th>
            ) : null}
            {visibleColumns.uploadedBy ? (
              <th className={`hidden px-4 xl:table-cell ${headerPy}`}>{t("uploadedByHeader")}</th>
            ) : null}
            <th className={`py-2 pl-2 pr-4 text-right ${headerPy}`}>
              <span className="sr-only">{t("actionsHeader")}</span>
            </th>
          </tr>
        </thead>

        <tbody>
          {pageDocuments.map((document, index) => (
            <WorkspaceDocumentRow
              key={document.id}
              document={document}
              rowIndex={pageStart + index + 2}
              isSelected={selectedDocumentId === document.id}
              bulkSelected={bulk.active && document.status === "ACTIVE" ? selectedIds.includes(document.id) : undefined}
              bulkDisabled={busy || (selectedIds.length >= BULK_LINK_LIMIT && !selectedIds.includes(document.id))}
              onToggleBulk={toggleBulkDocument}
              onSelect={onSelectDocument}
              folders={folders}
              currentFolderLabel={currentFolderLabel}
              density={density}
              columns={visibleColumns}
              showInlineRename={columnTier >= 1}
              workflowCapabilities={workflowCapabilities}
              taskCreateDialogProps={taskCreateDialogProps}
              onCreateRequirement={onCreateRequirement}
            />
          ))}
        </tbody>
      </table>}
      {bulkMove ? <Suspense fallback={<WorkspaceDialogLoading />}><WorkspaceBatchMoveDialog documents={bulkMove.documents} folders={folders}
        scopeValid={bulkMove.scope === scope && bulkMove.documents.every(document => eligible.some(current =>
          current.id === document.id && current.folderId === document.folderId && current.canEditDocument === true))}
        onClose={attempted => { setBulkMove(null); if (attempted) setBulk({ scope, active: true, ids: [], status: "idle" }); }}
      /></Suspense> : null}
    </div>
  );
}
