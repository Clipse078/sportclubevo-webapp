"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Search } from "lucide-react";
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
        <div className="sm:hidden">{viewOptionsSlot ?? (
          <WorkspaceListViewOptions
            onDensityChange={setDensity}
            onColumnsChange={setColumns}
          />
        )}</div>
      </div>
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
              <span className="sr-only">{t("fileTypeLabel")}</span>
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
    </div>
  );
}
