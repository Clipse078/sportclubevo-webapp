import { SCE_WORKSPACE_FEATURE_CARD_CLASS } from "@/lib/sce/workspace/sce-workspace-layout";

/** Shared functional panel for Vereinsleitung modules (DS-10R2). */
export const VEREINSLEITUNG_PANEL_CLASS = `${SCE_WORKSPACE_FEATURE_CARD_CLASS} min-w-0 [overflow-wrap:anywhere]`;

export const VEREINSLEITUNG_INNER_ROW_CLASS =
  "flex min-h-11 min-w-0 flex-wrap items-start justify-between gap-3 rounded-[var(--sce-radius-control)] border border-[var(--border)] bg-[var(--surface-2)] p-3 motion-safe:transition-colors hover:bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]";

export const VEREINSLEITUNG_SECONDARY_CHROME_LINK =
  "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm font-medium text-[var(--text-2)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]";

export const VEREINSLEITUNG_MUTED_BADGE_CLASS =
  "rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--text-2)]";
