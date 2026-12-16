"use client";

/**
 * REG-WAIT-01L — Canonical registration lifecycle drawer tab shell.
 *
 * Shared tab order, typography, and interaction grammar for:
 * Registrierungen · Warteliste · Archiv detail drawers.
 */

import { lazy, Suspense } from "react";
import { REGISTRATION_DRAWER_TAB_CONTENT_CLASS } from "./drawer-tab-layout";
import { cn } from "@/lib/cn";

export type RegistrationDrawerTab = "overview" | "history" | "email" | "internalComments";

export const REGISTRATION_DRAWER_TABS: RegistrationDrawerTab[] = [
  "overview",
  "history",
  "email",
  "internalComments",
];

export const REGISTRATION_DRAWER_TAB_LABELS: Record<RegistrationDrawerTab, string> = {
  overview: "Überblick",
  history: "Verlauf",
  email: "E-Mail",
  internalComments: "Interne Kommentare",
};

export { REGISTRATION_DRAWER_TAB_CONTENT_CLASS };

// Warm only the code on intent. Mounting a communication panel can create
// its thread, so keep the component unmounted until the tab is selected.
const loadEmail = () => import("@/components/admin/communications/EmailCommunicationPanel");
const loadComments = () => import("@/components/admin/communications/InternalCommentsPanel");

function UnavailablePanel() {
  return <p className="p-5" role="alert">Laden fehlgeschlagen. Bitte Seite neu laden.</p>;
}

export const EmailCommunicationPanel = lazy(() =>
  loadEmail().then(mod => ({ default: mod.EmailCommunicationPanel }),
    () => ({ default: UnavailablePanel })),
);
export const InternalCommentsPanel = lazy(() =>
  loadComments().then(mod => ({ default: mod.InternalCommentsPanel }),
    () => ({ default: UnavailablePanel })),
);

function prepareTab(tab: RegistrationDrawerTab) {
  if (tab === "email") void loadEmail().catch(() => {});
  if (tab === "internalComments") void loadComments().catch(() => {});
}

type TabStripProps = {
  activeTab: RegistrationDrawerTab;
  onTabChange: (tab: RegistrationDrawerTab) => void;
};

export function RegistrationDrawerTabStrip({ activeTab, onTabChange }: TabStripProps) {
  return (
    <div className="flex flex-shrink-0 border-b border-[var(--border)]">
      {REGISTRATION_DRAWER_TABS.map((tab) => (
        <button
          key={tab}
          type="button"
          aria-pressed={activeTab === tab}
          onPointerEnter={() => prepareTab(tab)}
          onFocus={() => prepareTab(tab)}
          onClick={() => onTabChange(tab)}
          className={cn(
            "flex-1 px-1 py-2.5 sm:px-4 text-xs font-semibold transition-colors",
            activeTab === tab
              ? "border-b-2 border-[var(--tenant-primary)] text-[var(--tenant-primary)]"
              : "text-[var(--muted)] hover:text-[var(--foreground)]",
          )}
        >
          {REGISTRATION_DRAWER_TAB_LABELS[tab]}
        </button>
      ))}
    </div>
  );
}

export function RegistrationDrawerTabBody({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex-1 overflow-y-auto">
      <Suspense fallback={<p role="status" className="p-5">Wird geladen …</p>}>
        {children}
      </Suspense>
    </div>
  );
}

function RegistrationDrawerPlaceholderTab({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div
      className={cn(
        REGISTRATION_DRAWER_TAB_CONTENT_CLASS,
        "flex min-h-[220px] flex-col items-center justify-center text-center",
      )}
    >
      <p className="text-sm font-semibold text-[var(--foreground)]">{title}</p>
      <p className="mt-2 max-w-sm text-sm text-[var(--text-2)]">{description}</p>
      <p className="mt-1.5 text-xs text-[var(--muted)]">
        Diese Funktion wird als nächster Schritt erweitert.
      </p>
    </div>
  );
}

/** UI-only placeholder — no backend, persistence, or composer controls. */
export function RegistrationEmailTabPlaceholder() {
  return (
    <RegistrationDrawerPlaceholderTab
      title="E-Mail"
      description="E-Mail-Kommunikation mit Bewerberinnen und Bewerbern wird hier gebündelt."
    />
  );
}

/** UI-only placeholder — no backend, persistence, or comment controls. */
export function RegistrationInternalCommentsTabPlaceholder() {
  return (
    <RegistrationDrawerPlaceholderTab
      title="Interne Kommentare"
      description="Interne Notizen, Fragen und Abstimmungen zum Eintrag werden hier gebündelt."
    />
  );
}
