/**
 * PR #1025 — Dokumentation workspace visual contract (white canvas under dark app chrome).
 * Scoped via {@link TenantDocumentationWhiteSurface} (`data-sce-theme="white"`).
 */

export const TENANT_DOCUMENTATION_WHITE_SURFACE_ATTR = {
  "data-sce-theme": "white",
  className: "sce-theme-white tenant-documentation-white-surface",
} as const;

/** Single-column reading on phones, with a persistent page tree at wider sizes. */
export const TENANT_DOCUMENTATION_WORKSPACE_ROOT_CLASS =
  "mx-auto grid w-full min-w-0 max-w-[90rem] grid-cols-1 items-start gap-4 md:grid-cols-[18rem_minmax(0,1fr)] lg:gap-6";

export const TENANT_DOCUMENTATION_SIDEBAR_CLASS =
  "min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 md:py-4 text-[var(--sce-color-text-primary)]";

export const TENANT_DOCUMENTATION_MAIN_CANVAS_CLASS =
  "min-w-0 w-full rounded-2xl border border-[var(--border)] bg-white px-4 py-5 sm:px-6 text-[var(--sce-color-text-primary)] lg:px-10";

/** Archiv / Papierkorb / manage-only routes — same light gutter as workspace shell. */
export const TENANT_DOCUMENTATION_MANAGE_ROUTE_ROOT_CLASS =
  "relative left-1/2 -mx-[50vw] flex min-h-[calc(100vh-3.5rem)] w-screen max-w-[100vw] border-t border-slate-200 bg-white";

export const TENANT_DOCUMENTATION_MANAGE_PAGE_CLASS =
  "mx-auto w-full max-w-3xl flex-1 bg-white px-4 py-6 text-slate-900 sm:px-6 lg:px-10";

export const TENANT_DOCUMENTATION_SECONDARY_BUTTON_CLASS =
  "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium !text-slate-900 hover:bg-slate-50 disabled:opacity-50";

export const TENANT_DOCUMENTATION_LIST_PANEL_CLASS =
  "divide-y divide-[var(--sce-color-border-standard)] rounded-lg border border-[var(--sce-color-border-standard)] bg-white";