"use client";

import { Search, Star, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { CommunicationInboxViewControl } from "@/components/admin/communication/inbox/CommunicationInboxViewControl";
import type { InboxMailboxView } from "@/lib/communication/inbox/inbox-mailbox-constants";
import type {
  InboxWorkspaceDensity,
  InboxWorkspaceLayout,
} from "@/lib/communication/inbox/inbox-workspace-preferences";
import {
  INBOX_MAILBOX_NAV_ITEMS,
  INBOX_QUICK_FILTERS,
  type InboxQuickFilterId,
} from "@/components/admin/communication/inbox/inbox-workspace-types";

type CommunicationInboxToolbarProps = {
  mailbox: InboxMailboxView;
  onMailboxChange: (mailbox: InboxMailboxView) => void;
  mailboxCounts: Partial<Record<InboxMailboxView, number>>;
  filter: InboxQuickFilterId;
  onFilterChange: (filter: InboxQuickFilterId) => void;
  search: string;
  onSearchChange: (value: string) => void;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
  layout: InboxWorkspaceLayout;
  density: InboxWorkspaceDensity;
  onLayoutChange: (layout: InboxWorkspaceLayout, options?: { resetSplit?: boolean }) => void;
  onDensityChange: (density: InboxWorkspaceDensity) => void;
  onResetViewDefaults: () => void;
  viewPersistError?: string | null;
};

export function CommunicationInboxToolbar({
  mailbox,
  onMailboxChange,
  mailboxCounts,
  filter,
  onFilterChange,
  search,
  onSearchChange,
  onResetFilters,
  hasActiveFilters,
  layout,
  density,
  onLayoutChange,
  onDensityChange,
  onResetViewDefaults,
  viewPersistError,
}: CommunicationInboxToolbarProps) {
  return (
    <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-4">
      <nav aria-label="Postfach">
        <div className="flex flex-wrap gap-1 lg:hidden">
          <label className="sr-only" htmlFor="inbox-mailbox-select">
            Postfach
          </label>
          <select
            id="inbox-mailbox-select"
            value={mailbox}
            onChange={(event) => onMailboxChange(event.target.value as InboxMailboxView)}
            className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
          >
            {INBOX_MAILBOX_NAV_ITEMS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
                {typeof mailboxCounts[item.id] === "number" ? ` (${mailboxCounts[item.id]})` : ""}
              </option>
            ))}
          </select>
        </div>
        <div
          className="hidden flex-wrap gap-1 lg:flex"
          role="tablist"
          aria-label="Postfachansichten"
        >
          {INBOX_MAILBOX_NAV_ITEMS.map((item) => {
            const active = mailbox === item.id;
            const count = mailboxCounts[item.id];
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onMailboxChange(item.id)}
                className={cn(
                  "min-h-11 rounded-xl border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
                  active
                    ? "border-[var(--sce-primary)] bg-[var(--surface-2)] font-semibold text-[var(--sce-primary)]"
                    : "border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)]/60",
                )}
              >
                {item.id === "STARRED" && <Star size={14} aria-hidden className="mr-1 inline-block" />}
                {item.label}
                {typeof count === "number" ? (
                  <span className="ml-1 tabular-nums text-[var(--text-2)]">({count})</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-2">
        <label className="relative block min-w-0 flex-1">
          <span className="sr-only">Konversationen durchsuchen</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-2)]"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Suchen …"
            className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-3 text-base sm:text-sm text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
          />
        </label>
        <CommunicationInboxViewControl
          layout={layout}
          density={density}
          onLayoutChange={onLayoutChange}
          onDensityChange={onDensityChange}
          onResetDefaults={onResetViewDefaults}
          persistError={viewPersistError}
        />
        </div>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
            Filter zurücksetzen
          </button>
        ) : null}
      </div>
      <div
        className="flex flex-wrap gap-1.5"
        role="group"
        aria-label="Konversationsfilter"
      >
        {INBOX_QUICK_FILTERS.map((item) => {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => onFilterChange(item.id)}
              className={cn(
                "min-h-11 rounded-xl border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
                active
                  ? "border-[var(--sce-primary)]/40 bg-[var(--surface-2)] text-[var(--sce-primary)]"
                  : "border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)]/60",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
