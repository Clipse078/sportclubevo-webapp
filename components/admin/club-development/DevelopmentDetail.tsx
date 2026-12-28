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
  children: ReactNode;
  extra?: ReactNode;
}) {
  return (
      <div className="grid min-w-0 gap-5 [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,1fr)_minmax(16rem,19rem)]">
        <div className="min-w-0 space-y-4">
          <Section title="Beschreibung">{props.description}</Section>
          {props.children}
        </div>
        <aside id="record-summary" tabIndex={-1} className="min-w-0 scroll-mt-24 space-y-4">
          <Section title="Zusammenfassung">
            <dl className="space-y-4 text-sm [&_dt]:mb-1 [&_dt]:text-xs [&_dt]:font-semibold [&_dt]:uppercase [&_dt]:text-[var(--text-2)] [&_select]:min-h-10 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:border-[var(--border)]">
              {props.summary}
            </dl>
          </Section>
          {props.extra}
        </aside>
      </div>
  );
}
