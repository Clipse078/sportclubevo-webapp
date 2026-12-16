"use client";

import { LayoutTemplate } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import {
  INBOX_WORKSPACE_DENSITIES,
  INBOX_WORKSPACE_DENSITY_LABELS,
  INBOX_WORKSPACE_LAYOUT_LABELS,
  INBOX_WORKSPACE_LAYOUTS,
  type InboxWorkspaceDensity,
  type InboxWorkspaceLayout,
} from "@/lib/communication/inbox/inbox-workspace-preferences";

type CommunicationInboxViewControlProps = {
  layout: InboxWorkspaceLayout;
  density: InboxWorkspaceDensity;
  onLayoutChange: (layout: InboxWorkspaceLayout, options?: { resetSplit?: boolean }) => void;
  onDensityChange: (density: InboxWorkspaceDensity) => void;
  onResetDefaults: () => void;
  persistError?: string | null;
};

export function CommunicationInboxViewControl({
  layout,
  density,
  onLayoutChange,
  onDensityChange,
  onResetDefaults,
  persistError,
}: CommunicationInboxViewControlProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  function closeMenu() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const items = Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? []);
    items.find(item => item.getAttribute("aria-checked") === "true")?.focus({ preventScroll: true });
    function onDocClick(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") return closeMenu();
      const index = items.findIndex(item => item === document.activeElement);
      if (index < 0) return;
      const next = event.key === "ArrowDown" ? (index + 1) % items.length
        : event.key === "ArrowUp" ? (index + items.length - 1) % items.length
        : event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : -1;
      if (next < 0) return;
      event.preventDefault();
      items[next]?.focus();
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative shrink-0" ref={rootRef} onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Ansicht und Dichte"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 text-xs font-medium text-[var(--text-2)] motion-safe:transition motion-reduce:transition-none hover:bg-[var(--surface-2)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
        data-testid="communication-inbox-view-control"
      >
        <LayoutTemplate className="h-3.5 w-3.5" aria-hidden />
        <span className="hidden sm:inline">Ansicht</span>
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Ansicht"
          className="absolute right-0 z-20 mt-1 w-56 max-w-[calc(100vw-4rem)] max-h-[55dvh] overflow-y-auto overscroll-contain rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2 shadow-lg"
        >
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Ansicht
          </p>
          <ul className="px-1">
            {INBOX_WORKSPACE_LAYOUTS.map((item) => (
              <li key={item}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={layout === item}
                  className={cn(
                    "flex min-h-11 w-full items-center rounded-md px-2 py-1.5 text-left text-xs font-medium motion-safe:transition motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
                    layout === item
                      ? "bg-[var(--surface-2)] text-[var(--foreground)]"
                      : "text-[var(--text-2)] hover:bg-[var(--surface-2)]/70",
                  )}
                  onClick={() => {
                    onLayoutChange(item, { resetSplit: item === layout });
                    closeMenu();
                  }}
                >
                  {INBOX_WORKSPACE_LAYOUT_LABELS[item]}
                </button>
              </li>
            ))}
          </ul>

          <p className="mt-2 px-3 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Dichte
          </p>
          <ul className="px-1">
            {INBOX_WORKSPACE_DENSITIES.map((item) => (
              <li key={item}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={density === item}
                  className={cn(
                    "flex min-h-11 w-full items-center rounded-md px-2 py-1.5 text-left text-xs font-medium motion-safe:transition motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
                    density === item
                      ? "bg-[var(--surface-2)] text-[var(--foreground)]"
                      : "text-[var(--text-2)] hover:bg-[var(--surface-2)]/70",
                  )}
                  onClick={() => {
                    onDensityChange(item);
                    closeMenu();
                  }}
                >
                  {INBOX_WORKSPACE_DENSITY_LABELS[item]}
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-2 border-t border-[var(--border)] px-1 pt-1">
            <button
              type="button"
              role="menuitem"
              className="flex min-h-11 w-full items-center rounded-md px-2 py-1.5 text-left text-xs font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
              onClick={() => {
                onResetDefaults();
                closeMenu();
              }}
            >
              Auf Standard zurücksetzen
            </button>
          </div>
        </div>
      ) : null}

      {persistError ? (
        <p
          className="absolute right-0 top-full z-10 mt-1 max-w-[16rem] rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] text-[var(--text-2)] shadow-sm"
          role="status"
          aria-live="polite"
        >
          {persistError}
        </p>
      ) : null}
    </div>
  );
}
