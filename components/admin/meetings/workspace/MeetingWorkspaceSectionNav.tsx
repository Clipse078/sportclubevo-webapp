"use client";

import { useMemo, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import {
  SCE_CONTEXT_TABS_NAV_CLASS,
  sceContextTabClassName,
} from "@/lib/design-system/sce-context-tabs-foundation";
import {
  buildMeetingWorkspaceTabNavigationConfig,
  type MeetingWorkspaceTabId,
} from "@/lib/nav/meeting-workspace-tab-config";
import {
  MeetingWorkspaceSectionsProvider,
  useMeetingWorkspaceSections,
} from "./MeetingWorkspaceSectionsContext";

type Counts = {
  traktanden: number;
  beschluesse: number;
  pendenzenOpen: number;
  teilnehmer: number;
};

type InnerProps = {
  children: ReactNode;
};

function MeetingWorkspaceSectionNavLinks() {
  const { highlightedSection, navigateToSection, hrefForSection, registerSectionNav, counts } =
    useMeetingWorkspaceSections();

  const config = useMemo(() => {
    const { tabs } = buildMeetingWorkspaceTabNavigationConfig(counts);
    return { tabs: ["traktanden","teilnehmer","beschluesse"].flatMap(key =>
      tabs.filter(t => t.key === key).map(t => ({...t, label: key === "beschluesse" ? "Protokoll" : key === "teilnehmer" ? "Teilnehmende (" + counts.teilnehmer + ")" : t.label}))
    ) };
  }, [counts]);

  const current = highlightedSection === "details" || highlightedSection === "pendenzen" ? "beschluesse" : highlightedSection;

  function onNavClick(event: MouseEvent<HTMLAnchorElement>, tab: MeetingWorkspaceTabId) {
    event.preventDefault();
    navigateToSection(tab);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const tabs = config.tabs;
    const index = tabs.findIndex((t) => t.key === current);
    const focusLink = (tab: MeetingWorkspaceTabId) => {
      document.getElementById(`meeting-workspace-nav-${tab}`)?.focus();
    };
    if (event.key === "ArrowRight") {
      event.preventDefault();
      const next = tabs[(index + 1) % tabs.length];
      if (next) {
        navigateToSection(next.key);
        focusLink(next.key);
      }
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      const prev = tabs[(index - 1 + tabs.length) % tabs.length];
      if (prev) {
        navigateToSection(prev.key);
        focusLink(prev.key);
      }
    }
  }

  return (
    <nav
      data-meeting-workspace-section-nav
      ref={(el) => registerSectionNav(el)}
      aria-label="Sitzungsbereiche"
      data-testid="meeting-workspace-section-nav"
      className={cn(
        SCE_CONTEXT_TABS_NAV_CLASS,
        "sticky z-20 gap-1 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/95 p-1 backdrop-blur-sm",
      )}
      style={{ top: "var(--sce-global-app-header-offset, 0px)" }}
      onKeyDown={event => { if ((event.target as HTMLElement).tagName !== "SELECT") onKeyDown(event); }}
    >
      <select
        aria-label="Sitzungsbereich"
        className="min-h-11 w-full min-w-0 rounded-lg bg-[var(--surface)] px-3 text-sm font-semibold md:hidden"
        value={current}
        onChange={event => navigateToSection(event.target.value as MeetingWorkspaceTabId)}
      >
        {config.tabs.map(tab=><option key={tab.key} value={tab.key}>{tab.label}</option>)}
      </select>
      {config.tabs.map((tab) => {
        const isCurrent = tab.key === current;
        return (
          <Link
            key={tab.key}
            id={`meeting-workspace-nav-${tab.key}`}
            href={hrefForSection(tab.key)}
            aria-current={isCurrent ? "location" : undefined}
            className={cn(sceContextTabClassName(isCurrent), "hidden! md:inline-flex! min-h-11 shrink-0 rounded-xl border-0! px-3 font-sans! text-sm! font-semibold! normal-case! tracking-normal! no-underline", isCurrent ? "bg-white! text-[var(--sce-primary)]! shadow-sm" : "text-[var(--text-2)]!")}
            onClick={(event) => onNavClick(event, tab.key)}
            data-testid={`meeting-workspace-tab-${tab.key}`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

function MeetingWorkspaceSectionNavInner({ children }: InnerProps) {
  return (
    <section className="min-w-0 space-y-4">
      <h2 className="sr-only">Sitzungsbereiche</h2>
      <MeetingWorkspaceSectionNavLinks />
      <div className="min-w-0">{children}</div>
    </section>
  );
}

type Props = InnerProps & {
  counts: Counts;
};

export default function MeetingWorkspaceSectionNav({ counts, children }: Props) {
  return (
    <MeetingWorkspaceSectionsProvider counts={counts}>
      <MeetingWorkspaceSectionNavInner>{children}</MeetingWorkspaceSectionNavInner>
    </MeetingWorkspaceSectionsProvider>
  );
}