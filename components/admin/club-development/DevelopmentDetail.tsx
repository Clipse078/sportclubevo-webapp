import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Section from "./SceClubDevelopmentSectionShell";

export function developmentHeader(kind: "Strategie" | "Ziel", org?: string | null) {
  const home = "/vereinsleitung/club-entwicklung" + (org ? "?orgEinheit=" + encodeURIComponent(org) : "");
  return {
    breadcrumbs: [{label:"Vereinsleitung",href:"/vereinsleitung"},{label:"Vereinsentwicklung",href:home},{label:kind}],
    headerActions: <Link href={home} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 text-sm text-[var(--text-2)] hover:bg-[var(--surface-2)]">
      <ArrowLeft size={16} aria-hidden /> Zurück zur Übersicht
    </Link>
  };
}

export default function DevelopmentDetail(props: {
  description: ReactNode;
  summary: ReactNode;
  system?: { creator?: string | null; created: Date | string; updated: Date | string };
  children: ReactNode;
  extra?: ReactNode;
}) {
  return (
      <div className="grid min-w-0 gap-6 [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]">
        <div className="min-w-0 space-y-4">
          <Section title="Beschreibung">{props.description}</Section>
          {props.children}
        </div>
        <aside id="record-summary" tabIndex={-1} className="min-w-0 scroll-mt-24 space-y-4 lg:border-l lg:border-[var(--border)]/60 lg:pl-5">
          <Section title="Zusammenfassung">
            <dl className="space-y-3 text-sm [&_dt]:mb-1 [&_dt]:text-[0.6875rem] [&_dt]:tracking-wide [&_dt]:font-semibold [&_dt]:uppercase [&_dt]:text-[var(--muted)] [&_select]:min-h-10 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:border-[var(--border)]">
              {props.summary}
            </dl>
            {props.system && <details className="mt-3 rounded-md border border-[var(--border)]/70 px-3 py-2">
              <summary className="cursor-pointer text-[0.6875rem] font-semibold uppercase tracking-wide text-[var(--muted)]">System &amp; Verlauf</summary>
              <dl className="mt-3 space-y-3 text-sm [&_dt]:text-xs [&_dt]:text-[var(--muted)]">
                <div><dt>Erstellt von</dt><dd>{props.system.creator || "—"}</dd></div>
                <div><dt>Erstellt am</dt><dd>{stamp(props.system.created)}</dd></div>
                <div><dt>Aktualisiert</dt><dd>{stamp(props.system.updated)}</dd></div>
              </dl>
            </details>}
          </Section>
          {props.extra}
        </aside>
      </div>
  );
}

function stamp(date: Date | string) {
  return new Date(date).toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zurich" });
}
