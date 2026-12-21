/**
 * Context tab visual foundation (DS-02) — token-backed class recipes for SceContextTabs.
 * Product-wide tab migration: SCE-DESIGN-SYSTEM-03.
 */
import { cn } from "@/lib/cn";

export const SCE_CONTEXT_TABS_NAV_CLASS =
  "flex min-w-0 max-w-full items-stretch gap-2 overflow-x-clip border-b border-[var(--sce-color-border-standard)] sm:gap-3";

const SCE_CONTEXT_TAB_FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-focus-ring-color)] focus-visible:ring-inset";

export function sceContextTabClassName(isActive: boolean): string {
  return cn(
    "sce-ds2-secondary-nav-label inline-flex min-h-11 items-center -mb-px shrink-0 border-b-2 px-3 py-2.5 text-sm motion-safe:transition-colors sm:px-4",
    SCE_CONTEXT_TAB_FOCUS,
    isActive
      ? "border-[var(--sce-color-context-tab-active,var(--sce-color-accent-primary))] text-[var(--sce-color-context-tab-active,var(--sce-color-accent-primary))]"
      : "border-transparent text-[color-mix(in_srgb,var(--sce-color-text-primary)_78%,var(--sce-color-text-secondary)_22%)] hover:text-[var(--sce-color-text-primary)]",
  );
}

export function sceContextTabOverflowSummaryClassName(overflowActive: boolean): string {
  return cn(
    "sce-ds2-secondary-nav-label flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-md px-3 py-1.5 text-sm motion-safe:transition-colors marker:content-none [&::-webkit-details-marker]:hidden",
    SCE_CONTEXT_TAB_FOCUS,
    overflowActive
      ? "text-[var(--sce-color-context-tab-active,var(--sce-color-accent-primary))]"
      : "text-[color-mix(in_srgb,var(--sce-color-text-primary)_78%,var(--sce-color-text-secondary)_22%)] hover:text-[var(--sce-color-text-primary)]",
  );
}
