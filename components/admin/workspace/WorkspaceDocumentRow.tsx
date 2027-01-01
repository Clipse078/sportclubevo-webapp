"use client";

import { Pencil } from "lucide-react";
import { Suspense, memo, useId, useState } from "react";
import { WorkspaceDocumentRenameDialog } from "./WorkspaceDeferredDialogs";
import { WorkspaceDialogLoading } from "./WorkspaceDialogLoading";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { useTranslations } from "next-intl";

import type { WorkspaceDocumentListItemDto } from "@/lib/workspace/document-dto";
import { resolveWorkspaceFileType } from "@/lib/workspace/file-type-util";
import type { DocumentInspectorWorkflowCapabilitiesDto } from "@/lib/workspace/document-inspector/document-inspector-dto";
import type { ContextualTaskCreateDialogProps } from "@/components/admin/aufgaben/contextual/ContextualTaskCreateDialog";
import type { WorkspaceFolderDto } from "@/lib/workspace/dto";
import type { WorkspaceListColumnPrefs } from "@/lib/workspace/ui/workspace-view-preferences";
import type { WorkspaceListDensity } from "@/lib/workspace/ui/workspace-view-preferences";

import { WorkspaceDocumentActions } from "./WorkspaceDocumentActions";

import { WorkspaceFileIcon } from "./WorkspaceFileIcon";
import {
  formatWorkspaceDate,
  formatWorkspaceFileSize,
} from "./workspace-document-formatters";
import { WorkspaceVersionScanBadge } from "./WorkspaceVersionScanBadge";

type WorkspaceDocumentRowProps = {
  document: WorkspaceDocumentListItemDto;
  isSelected?: boolean;
  rowIndex?: number;
  /** Separate explicit multi-selection toggle; never changes inspector selection. */
  bulkSelected?: boolean;
  bulkDisabled?: boolean;
  onToggleBulk?: (id: string) => void;
  onSelect?: (id: string) => void;
  canManageAccess?: boolean;
  folders?: WorkspaceFolderDto[];
  currentFolderLabel?: string;
  density?: WorkspaceListDensity;
  columns?: WorkspaceListColumnPrefs;
  showInlineRename?: boolean;
  workflowCapabilities?: DocumentInspectorWorkflowCapabilitiesDto;
  taskCreateDialogProps?: Omit<
    ContextualTaskCreateDialogProps,
    "open" | "onOpenChange"
  > | null;
  onCreateRequirement?: () => void;
};

function renameAffordanceClass(isSelected: boolean): string {
  return [
    "pointer-coarse:opacity-100 opacity-0 transition-opacity duration-100",
    "group-hover:opacity-100 group-focus-within:opacity-100",
    isSelected ? "opacity-100" : "",
  ].join(" ");
}

function WorkspaceBulkRowSelection({ name, checked, disabled, onChange }: {
  name: string; checked: boolean; disabled: boolean; onChange: () => void;
}) {
  const t = useTranslations("Workspace.table");
  const id = useId();
  return <SwitchThumb id={id} checked={checked} disabled={disabled}
    aria-label={t("bulkSelectDocument", { name })} onChange={onChange}
    data-testid="workspace-bulk-document-toggle" />;
}

export const WorkspaceDocumentRow = memo(function WorkspaceDocumentRow({
  document,
  isSelected = false,
  rowIndex,
  bulkSelected,
  bulkDisabled = false,
  onToggleBulk,
  onSelect,
  canManageAccess = false,
  folders = [],
  currentFolderLabel = "",
  density = "comfortable",
  columns,
  showInlineRename = true,
  workflowCapabilities = { canCreateTask: false, canCreateRequirement: false },
  taskCreateDialogProps = null,
  onCreateRequirement,
}: WorkspaceDocumentRowProps) {
  const t = useTranslations("Workspace");
  const [renameOpen, setRenameOpen] = useState(false);
  const currentVersion = document.currentVersion;
  const mimeType = currentVersion?.mimeType ?? "application/octet-stream";
  const fileTypeInfo = resolveWorkspaceFileType(mimeType, currentVersion?.filename);

  const displayName = document.name;
  const cellPy = density === "compact" ? "py-1.5" : "py-2";
  const col = columns ?? {
    modified: true,
    size: true,
    version: true,
    uploadedBy: false,
  };

  function getCategoryLabel(): string {
    switch (fileTypeInfo.category) {
      case "pdf":
        return t("fileTypes.pdf");
      case "word":
        return t("fileTypes.word");
      case "excel":
        return t("fileTypes.excel");
      case "powerpoint":
        return t("fileTypes.powerpoint");
      case "image":
        return t("fileTypes.image");
      case "video":
        return t("fileTypes.video");
      case "audio":
        return t("fileTypes.audio");
      case "archive":
        return t("fileTypes.archive");
      case "text":
        return t("fileTypes.text");
      default:
        return t("fileTypes.unknown");
    }
  }

  function handleRowClick(event: React.MouseEvent) {
    const target = event.target as HTMLElement;
    if (target.closest("button") || target.closest('[role="menu"]')) return;
    onSelect?.(document.id);
  }

  function handleRowKeyDown(event: React.KeyboardEvent) {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect?.(document.id);
    }
  }

  return (
    <>
      <tr
        role="row"
        aria-rowindex={rowIndex}
        aria-selected={isSelected}
        tabIndex={0}
        data-row-selected={isSelected ? "true" : "false"}
        className={[
          "group cursor-pointer outline-none transition-colors duration-100",
          "border-t border-[var(--border)]",
          "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--sce-primary)]",
          isSelected
            ? "bg-[var(--surface-2)] shadow-[inset_3px_0_var(--sce-primary)]"
            : "hover:bg-[var(--surface-2)]",
        ].join(" ")}
        onClick={handleRowClick}
        onKeyDown={handleRowKeyDown}
      >
        <td className={`w-10 pl-4 pr-1 ${cellPy}`}>
          {bulkSelected !== undefined ? (
            <WorkspaceBulkRowSelection name={displayName} checked={bulkSelected}
              disabled={bulkDisabled} onChange={() => onToggleBulk?.(document.id)} />
          ) : <WorkspaceFileIcon category={fileTypeInfo.category} size="md" />}
        </td>

        <td className={`min-w-0 px-2 ${cellPy}`}>
          <div className="flex min-w-0 items-start gap-1">
            <div className="min-w-0 flex-1">
              <p
                className={[
                  "max-w-full truncate max-sm:whitespace-normal max-sm:[overflow-wrap:anywhere] group-focus-within:whitespace-normal group-focus-within:[overflow-wrap:anywhere] text-sm font-semibold leading-snug transition-colors duration-100",
                  isSelected
                    ? "text-[var(--sce-primary)]"
                    : "text-[var(--text)] group-hover:text-[var(--sce-primary)]",
                ].join(" ")}
                title={displayName.length > 36 ? displayName : undefined}
              >
                {displayName}
              </p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">{getCategoryLabel()}</p>
            </div>
            {document.canEditDocument && showInlineRename ? (
              <button
                type="button"
                aria-label={t("actions.rename")}
                title={t("actions.rename")}
                onClick={(event) => {
                  event.stopPropagation();
                  setRenameOpen(true);
                }}
                className={`mt-0.5 hidden size-9 shrink-0 sm:inline-flex sm:pointer-coarse:size-11 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] ${renameAffordanceClass(isSelected)}`}
                data-testid="workspace-row-rename"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden />
              </button>
            ) : null}
          </div>
        </td>

        {col.modified ? (
          <td className={`hidden whitespace-nowrap px-4 text-xs text-[var(--text-2)] sm:table-cell ${cellPy}`}>
            {formatWorkspaceDate(document.updatedAt)}
          </td>
        ) : null}

        {col.size ? (
          <td className={`hidden whitespace-nowrap px-4 text-xs tabular-nums text-[var(--text-2)] md:table-cell ${cellPy}`}>
            {currentVersion ? formatWorkspaceFileSize(currentVersion.sizeBytes) : "—"}
          </td>
        ) : null}

        {col.version ? (
          <td className={`hidden whitespace-nowrap px-4 text-xs tabular-nums text-[var(--muted)] lg:table-cell ${cellPy}`}>
            <div className="flex flex-col items-start gap-1">
              <span>{currentVersion ? `v${currentVersion.versionNumber}` : "—"}</span>
              {currentVersion?.scan && currentVersion.scan.contentAvailabilityReason !== "AVAILABLE" ? <WorkspaceVersionScanBadge scan={currentVersion.scan} compact /> : null}
            </div>
          </td>
        ) : null}

        {col.uploadedBy ? (
          <td className={`hidden whitespace-nowrap px-4 text-xs text-[var(--text-2)] xl:table-cell ${cellPy}`}>
            —
          </td>
        ) : null}

        <td className={`py-1.5 pl-2 pr-3 text-right ${cellPy}`} onClick={(e) => e.stopPropagation()}>
          <WorkspaceDocumentActions
            document={document}
            layout="row"
            isSelected={isSelected}
            canManageAccess={canManageAccess || document.canManageAccess}
            canEditDocument={document.canEditDocument}
            folders={folders}
            currentFolderLabel={currentFolderLabel}
            workflowCapabilities={workflowCapabilities}
            taskCreateDialogProps={taskCreateDialogProps}
            onCreateRequirement={onCreateRequirement}
          />
        </td>
      </tr>

      {document.canEditDocument && renameOpen ? (
        <Suspense fallback={<WorkspaceDialogLoading />}><WorkspaceDocumentRenameDialog
          open={renameOpen}
          onClose={() => setRenameOpen(false)}
          documentId={document.id}
          currentName={document.name}
        /></Suspense>
      ) : null}
    </>
  );
});
