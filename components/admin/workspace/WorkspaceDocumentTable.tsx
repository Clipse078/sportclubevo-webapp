"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { FolderInput, Layers, Link2, Search } from "lucide-react";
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
import { WorkspaceBatchMoveDialog } from "./WorkspaceBatchMoveDialog";
import { WORKSPACE_BATCH_MOVE_LIMIT } from "@/lib/workspace/ui/workspace-batch-move";

const BULK_LINK_LIMIT = 50;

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
  const eligible = useMemo(() => filtered.filter(document => document.status === "ACTIVE"), [filtered]);
  const scope = useMemo(() => JSON.stringify([query, filter, eligible.map(document => document.id).sort()]), [query, filter, eligible]);
  const [bulk, setBulk] = useState<BulkSelection>({ scope, active: false, ids: [], status: "idle" });
  // Scope changes (filter, refreshed ACL/list) invalidate the whole selection before rendering.
  if (bulk.active && bulk.scope !== scope) setBulk({ scope, active: true, ids: [], status: "idle" });
  const selectedIds = bulk.scope === scope ? bulk.ids : [];
  const selectedDocuments = eligible.filter(document => selectedIds.includes(document.id));
  const [bulkMove, setBulkMove] = useState<{ scope: string; documents: WorkspaceDocumentListItemDto[] } | null>(null);
  const showMove = eligible.some(document => document.canEditDocument === true) && folders.length > 0;
  const canMoveSelection = selectedDocuments.length >= 2 && selectedDocuments.length <= WORKSPACE_BATCH_MOVE_LIMIT &&
    selectedDocuments.every(document => document.canEditDocument === true && document.folderId === selectedDocuments[0]?.folderId);
  const busy = bulk.scope === scope && bulk.status === "pending";
  const actionClass = "inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] disabled:opacity-50";

  function toggleBulkDocument(id: string) {
    if (busy || !eligible.some(document => document.id === id)) return;
    setBulk(current => {
      if (current.scope !== scope || !current.active || current.status === "pending") return current;
      const ids = current.ids.includes(id) ? current.ids.filter(value => value !== id) :
        current.ids.length < BULK_LINK_LIMIT ? [...current.ids, id] : current.ids;
      return { ...current, ids, status: "idle" };
    });
  }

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
          <input type="search" value={query} onChange={event => setQuery(event.target.value)}
            aria-label={t("searchInFolder")} placeholder={t("searchInFolder")}
            className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-9 pr-3 text-sm focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]" />
        </label>
        <select value={filter} aria-label={t("fileTypeLabel")} onChange={event => setFilter(event.target.value as WorkspaceFileFilter)}
          className="min-h-11 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm">
          <option value="all">{t("filterAll")}</option>
          <option value="pdf">PDF</option>
          <option value="image">{t("filterImages")}</option>
          <option value="other">{t("filterOther")}</option>
          <option value="unversioned">{t("filterUnversioned")}</option>
        </select>
        <select value={sort} aria-label={t("sortLabel")} onChange={event => setSort(event.target.value as WorkspaceFileSort)}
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
      {filtered.length === 0 ? (
        <div className="px-4 py-8 text-center">
          <p className="text-sm text-[var(--text-2)]">{t("noMatchingFiles")}</p>
          <button type="button" onClick={() => { setQuery(""); setFilter("all"); }} className="mt-3 min-h-11 rounded-lg border border-[var(--border)] px-3 text-sm focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">{t("clearFilters")}</button>
        </div>
      ) : <table
        className="w-full border-collapse text-left"
        role="grid"
        aria-label={t("tableAriaLabel")}
        data-density={density}
      >
        <thead>
          <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text-2)]">
            <th className={`w-10 pl-4 pr-2 ${headerPy}`}>
              <span className="sr-only">{t(bulk.active ? "bulkSelection" : "fileTypeLabel")}</span>
            </th>
            <th className={`px-2 ${headerPy}`}>{t("nameHeader")}</th>
            {columns.modified ? (
              <th className={`hidden px-4 sm:table-cell ${headerPy}`}>{t("modifiedHeader")}</th>
            ) : null}
            {columns.size ? (
              <th className={`hidden px-4 md:table-cell ${headerPy}`}>{t("sizeHeader")}</th>
            ) : null}
            {columns.version ? (
              <th className={`hidden px-4 lg:table-cell ${headerPy}`}>{t("versionHeader")}</th>
            ) : null}
            {columns.uploadedBy ? (
              <th className={`hidden px-4 xl:table-cell ${headerPy}`}>{t("uploadedByHeader")}</th>
            ) : null}
            <th className={`py-2 pl-2 pr-4 text-right ${headerPy}`}>
              <span className="sr-only">{t("actionsHeader")}</span>
            </th>
          </tr>
        </thead>

        <tbody>
          {filtered.map((document) => (
            <WorkspaceDocumentRow
              key={document.id}
              document={document}
              isSelected={selectedDocumentId === document.id}
              bulkSelected={bulk.active && document.status === "ACTIVE" ? selectedIds.includes(document.id) : undefined}
              bulkDisabled={busy || (selectedIds.length >= BULK_LINK_LIMIT && !selectedIds.includes(document.id))}
              onToggleBulk={toggleBulkDocument}
              onSelect={onSelectDocument}
              folders={folders}
              currentFolderLabel={currentFolderLabel}
              density={density}
              columns={columns}
              workflowCapabilities={workflowCapabilities}
              taskCreateDialogProps={taskCreateDialogProps}
              onCreateRequirement={onCreateRequirement}
            />
          ))}
        </tbody>
      </table>}
      {bulkMove ? <WorkspaceBatchMoveDialog documents={bulkMove.documents} folders={folders}
        scopeValid={bulkMove.scope === scope && bulkMove.documents.every(document => eligible.some(current =>
          current.id === document.id && current.folderId === document.folderId && current.canEditDocument === true))}
        onClose={attempted => { setBulkMove(null); if (attempted) setBulk({ scope, active: true, ids: [], status: "idle" }); }}
      /> : null}
    </div>
  );
}
