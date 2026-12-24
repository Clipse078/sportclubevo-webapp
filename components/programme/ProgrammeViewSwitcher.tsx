"use client";

import Link from "next/link";
import { cn } from "@/lib/cn";
import type { ProgrammeUrlState } from "@/lib/programme-engine/programme-url";
import { buildProgrammeHref } from "@/lib/programme-engine/programme-url";

type Props = {
  basePath: string;
  viewHrefs?: Record<ProgrammeUrlState["view"], string>;
  urlState: ProgrammeUrlState;
};

export default function ProgrammeViewSwitcher({ basePath, urlState, viewHrefs }: Props) {
  const listeHref = viewHrefs?.liste ?? buildProgrammeHref(basePath, urlState, { view: "liste" });
  const kalenderHref = viewHrefs?.kalender ?? buildProgrammeHref(basePath, urlState, { view: "kalender" });

  return (
    <div
      role="tablist"
      aria-label="Programmansicht"
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        event.currentTarget.querySelectorAll<HTMLAnchorElement>('[role="tab"]').forEach((tab) => {
          tab.tabIndex = tab.getAttribute("aria-selected") === "true" ? 0 : -1;
        });
      }}
      onKeyDown={(event) => {
        if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
        const keys = ["Home", "End", "ArrowLeft", "ArrowRight", " "];
        if (!keys.includes(event.key)) return;
        const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>('[role="tab"]'));
        const index = tabs.findIndex((tab) => tab === event.target);
        if (index < 0) return;
        event.preventDefault();
        if (event.key === " ") {
          tabs[index]?.click();
          return;
        }
        const destination = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
          (index + (event.key === "ArrowLeft" ? -1 : 1) + tabs.length) % tabs.length;
        tabs.forEach((tab, i) => { tab.tabIndex = i === destination ? 0 : -1; });
        tabs[destination]?.focus();
      }}
      className="inline-flex max-w-full bg-[var(--surface)] flex-wrap rounded-xl border border-[var(--border)] p-0.5"
      data-testid="programme-view-switcher"
    >
      <Link
        href={listeHref}
        role="tab"
        prefetch={false}
        tabIndex={urlState.view === "liste" ? 0 : -1}
        aria-selected={urlState.view === "liste"}
        data-testid="programme-view-liste"
        className={cn(
          "inline-flex min-h-11 items-center justify-center rounded-lg px-3 py-1.5 text-sm font-semibold motion-safe:transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]",
          urlState.view === "liste"
            ? "bg-[var(--surface-2)] text-[var(--foreground)] shadow-sm ring-1 ring-inset ring-[var(--sce-primary)] [[data-sce-theme=white]_&]:bg-[linear-gradient(115deg,var(--surface),var(--sce-primary-light))] forced-colors:bg-none! forced-colors:underline"
            : "text-[var(--text-2)] hover:text-[var(--foreground)]",
        )}
      >
        Liste
      </Link>
      <Link
        href={kalenderHref}
        role="tab"
        prefetch={false}
        tabIndex={urlState.view === "kalender" ? 0 : -1}
        aria-selected={urlState.view === "kalender"}
        data-testid="programme-view-kalender"
        className={cn(
          "inline-flex min-h-11 items-center justify-center rounded-lg px-3 py-1.5 text-sm font-semibold motion-safe:transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]",
          urlState.view === "kalender"
            ? "bg-[var(--surface-2)] text-[var(--foreground)] shadow-sm ring-1 ring-inset ring-[var(--sce-primary)] [[data-sce-theme=white]_&]:bg-[linear-gradient(115deg,var(--surface),var(--sce-primary-light))] forced-colors:bg-none! forced-colors:underline"
            : "text-[var(--text-2)] hover:text-[var(--foreground)]",
        )}
      >
        Kalender
      </Link>
    </div>
  );
}
