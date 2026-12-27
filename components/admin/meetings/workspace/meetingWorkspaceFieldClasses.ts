import {
  SCE_CD_SECTION_BODY_CLASS,
  SCE_CD_SECTION_HEADER_CLASS,
  SCE_CD_SECTION_SHELL_CLASS,
} from "@/components/admin/club-development/sce-club-development-surface-styles";

export const workspaceInputClass =
  "w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--sce-primary)]/30";

export const workspacePanelClass = SCE_CD_SECTION_SHELL_CLASS;

export const workspaceSectionHeaderClass = SCE_CD_SECTION_HEADER_CLASS;

export const workspaceSectionBodyClass = SCE_CD_SECTION_BODY_CLASS;

export const workspacePrimaryButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--sce-color-accent-primary)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--sce-color-accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] disabled:cursor-not-allowed disabled:border disabled:border-[var(--border)] disabled:bg-[var(--surface-2)] disabled:text-[var(--text-2)]";

export const workspaceGhostButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--text-2)] transition hover:bg-[var(--surface-2)]";
