import { sceStatusTone } from "@/lib/design-system/status-tone";
import Link from "next/link";
import { Plus, FileText, Sparkles } from "lucide-react";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { redirect } from "next/navigation";
import { getCommunicationTemplates } from "@/lib/communication/queries";
import { PageShell } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";

const CATEGORY_LABELS: Record<string, string> = {
  GENERAL: "Allgemein", MATCH_INVITATION: "Spieleinladung", MEETING_FOLLOWUP: "Meeting Nachfass",
  INITIATIVE_UPDATE: "Initiativupdate", TARGET_PROGRESS: "Zielfortschritt",
  TOURNAMENT_REMINDER: "Turniererinnerung", GOVERNANCE_FOLLOWUP: "Governance Nachfass",
  SPONSOR_OUTREACH: "Sponsorenansprache", PARENT_COMMUNICATION: "Elterninformation",
};

const STATUS_CLASSES: Record<string, string> = {
  DRAFT: "border-amber-200 bg-amber-50 text-amber-700",
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-700",
  ARCHIVED: "border-slate-200 bg-slate-50 text-[var(--text-2)]",
};

const STATUS_LABELS: Record<string, string> = { DRAFT: "Entwurf", ACTIVE: "Aktiv", ARCHIVED: "Archiviert" };

type PageProps = { searchParams?: Promise<{ status?: string }> };

export default async function TemplatesPage({ searchParams }: PageProps) {
  const session = await getRequestAuthSession();
  if (!session?.user) redirect("/login");

  const params = (await searchParams) ?? {};
  const templates = await getCommunicationTemplates();

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Kommunikation"
        title="Vorlagen"
        description="Deterministische Kommunikationsvorlagen mit Variablen für kontextbewusste Clubkommunikation."
        breadcrumbs={[
          { label: "Vereinsleitung", href: "/vereinsleitung" },
          { label: "Vorlagen" },
        ]}
        headerActions={
          <Link href="/vereinsleitung/templates/new" className="fca-button-primary">
            <Plus className="h-4 w-4" />
            Neue Vorlage
          </Link>
        }
      >

      {params.status === "saved" ? (
        <div className="rounded-[20px] border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-medium text-emerald-800">Vorlage gespeichert.</div>
      ) : null}

      {templates.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-10 w-10" />}
          heading="Noch keine Vorlagen"
          description="Erstelle die erste kontextbewusste Kommunikationsvorlage mit Variablen für deinen Club."
          action={
            <Link href="/vereinsleitung/templates/new" className="fca-button-primary">
              <Plus className="h-4 w-4" />
              Erste Vorlage erstellen
            </Link>
          }
        />
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4 [overflow-wrap:anywhere] xl:grid-cols-2">
          {templates.map((t) => (
            <Link key={t.id} href={`/vereinsleitung/templates/${t.id}`}
              className="block VEREINSLEITUNG_PANEL_CLASS transition hover:-translate-y-[1px] hover:shadow-[0_16px_34px_rgba(15,23,42,0.06)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-[var(--sce-primary)]" />
                    <p className="text-[1.02rem] leading-snug font-semibold text-[var(--foreground)]">{t.title}</p>
                  </div>
                  <p className="mt-1.5 text-sm leading-6 text-[var(--text-2)]">{t.subject}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-2)]">{CATEGORY_LABELS[t.category] ?? t.category}</span>
                    {t.moduleKey ? <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700">{t.moduleKey}</span> : null}
                  </div>
                </div>
                <span data-sce-status-tone={sceStatusTone(STATUS_LABELS[t.status] ?? t.status)} className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_CLASSES[t.status] ?? STATUS_CLASSES.DRAFT}`}>{STATUS_LABELS[t.status] ?? t.status}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
      </ListPagePattern>
    </PageShell>
  );
}
