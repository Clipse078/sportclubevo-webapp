"use client";

import { Columns3, LayoutList } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import {
  persistWorkspaceListColumns,
  persistWorkspaceListDensity,
  readStoredWorkspaceListColumns,
  readStoredWorkspaceListDensity,
  type WorkspaceListColumnId,
  type WorkspaceListColumnPrefs,
  type WorkspaceListDensity,
} from "@/lib/workspace/ui/workspace-view-preferences";

import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { WorkspaceFloatingContextMenu } from "./WorkspaceFloatingContextMenu";

type Props = {
  onDensityChange?: (density: WorkspaceListDensity) => void;
  onColumnsChange?: (columns: WorkspaceListColumnPrefs) => void;
};

export function WorkspaceListViewOptions({ onDensityChange, onColumnsChange }: Props) {
  const t = useTranslations("Workspace.viewOptions");
  const controlId = useId();
  const [open, setOpen] = useState(false);
  const [density, setDensity] = useState<WorkspaceListDensity>(() =>
    readStoredWorkspaceListDensity(),
  );
  const [columns, setColumns] = useState<WorkspaceListColumnPrefs>(() =>
    readStoredWorkspaceListColumns(),
  );
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    onDensityChange?.(density);
  }, [density, onDensityChange]);

  useEffect(() => {
    onColumnsChange?.(columns);
  }, [columns, onColumnsChange]);

  function setDensityAndPersist(next: WorkspaceListDensity) {
    setDensity(next);
    persistWorkspaceListDensity(next);
  }

  function toggleColumn(id: WorkspaceListColumnId) {
    const next = { ...columns, [id]: !columns[id] };
    setColumns(next);
    persistWorkspaceListColumns(next);
  }

  const columnDefs: { id: WorkspaceListColumnId; label: string }[] = [
    { id: "modified", label: t("columnModified") },
    { id: "size", label: t("columnSize") },
    { id: "version", label: t("columnVersion") },
    { id: "uploadedBy", label: t("columnUploadedBy") },
  ];

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("menuAriaLabel")}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border)] px-2.5 text-xs font-medium text-[var(--text-2)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
      >
        <LayoutList className="h-3.5 w-3.5" aria-hidden />
        {t("triggerLabel")}
      </button>

      <WorkspaceFloatingContextMenu
        open={open}
        onOpenChange={setOpen}
        anchorRef={triggerRef}
        ariaLabel={t("menuAriaLabel")}
        presentation="dialog"
      >
        <div className="min-w-[12rem] px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            {t("densitySection")}
          </p>
          <div className="mt-2 flex gap-1">
            {(["comfortable", "compact"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={density === mode}
                onClick={() => {
                  setDensityAndPersist(mode);
                  setOpen(false);
                }}
                className={[
                  "flex min-h-11 flex-1 items-center justify-center rounded-md px-2 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-[var(--sce-color-focus)]",
                  density === mode
                    ? "bg-[var(--sce-color-surface-selected)] text-[var(--sce-color-accent-primary)]"
                    : "text-[var(--text-2)] hover:bg-[var(--surface-2)]",
                ].join(" ")}
              >
                {mode === "comfortable" ? t("densityComfortable") : t("densityCompact")}
              </button>
            ))}
          </div>

          <p className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            {t("columnsSection")}
          </p>
          <ul className="mt-2 space-y-1">
            {columnDefs.map((col) => (
              <li key={col.id}>
                <label htmlFor={controlId + "-" + col.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-1 text-xs text-[var(--text-2)] hover:bg-[var(--surface-2)]">
                  <SwitchThumb id={controlId + "-" + col.id} checked={columns[col.id]} onChange={() => toggleColumn(col.id)} aria-label={col.label} />
                  <Columns3 className="h-3 w-3 opacity-60" aria-hidden />
                  {col.label}
                </label>
              </li>
            ))}
          </ul>
        </div>
      </WorkspaceFloatingContextMenu>
    </div>
  );
}
