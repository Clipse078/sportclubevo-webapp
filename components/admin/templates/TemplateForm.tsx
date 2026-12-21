"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { TEMPLATE_VARIABLES, renderTemplate, buildSampleContext } from "@/lib/communication/variables";

type TemplateFormProps = {
  mode: "create" | "edit";
  templateId?: string;
  defaultValues?: {
    title?: string;
    subject?: string;
    bodyMarkdown?: string;
    category?: string;
    moduleKey?: string;
    status?: string;
  };
};

const CATEGORIES = [
  { value: "GENERAL", label: "Allgemein" },
  { value: "MATCH_INVITATION", label: "Spieleinladung" },
  { value: "MEETING_FOLLOWUP", label: "Meeting Nachfass" },
  { value: "INITIATIVE_UPDATE", label: "Initiativupdate" },
  { value: "TARGET_PROGRESS", label: "Zielfortschritt" },
  { value: "TOURNAMENT_REMINDER", label: "Turniererinnerung" },
  { value: "GOVERNANCE_FOLLOWUP", label: "Governance Nachfass" },
  { value: "SPONSOR_OUTREACH", label: "Sponsorenansprache" },
  { value: "PARENT_COMMUNICATION", label: "Elterninformation" },
] as const;

const MODULE_KEYS = [
  { value: "", label: "Kein Modul" },
  { value: "events", label: "Events" },
  { value: "meetings", label: "Meetings" },
  { value: "targets", label: "Ziele" },
  { value: "initiatives", label: "Initiativen" },
] as const;

export default function TemplateForm({ mode, templateId, defaultValues }: TemplateFormProps) {
  const fieldId = useId();
  const router = useRouter();
  const [title, setTitle] = useState(defaultValues?.title ?? "");
  const [subject, setSubject] = useState(defaultValues?.subject ?? "");
  const [bodyMarkdown, setBodyMarkdown] = useState(defaultValues?.bodyMarkdown ?? "");
  const [category, setCategory] = useState(defaultValues?.category ?? "GENERAL");
  const [moduleKey, setModuleKey] = useState(defaultValues?.moduleKey ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ subject: string; body: string } | null>(null);

  const availableVars = TEMPLATE_VARIABLES.filter(
    (v) => !v.moduleKey || v.moduleKey === moduleKey,
  );

  function insertVariable(key: string) {
    setBodyMarkdown((prev) => prev + `{{${key}}}`);
  }

  function handlePreview() {
    const ctx = buildSampleContext();
    setPreview({
      subject: renderTemplate(subject, ctx),
      body: renderTemplate(bodyMarkdown, ctx),
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim() || !subject.trim() || !bodyMarkdown.trim()) {
      setError("Titel, Betreff und Inhalt sind erforderlich.");
      return;
    }
    setLoading(true);
    try {
      const url = mode === "edit" ? `/api/templates/${templateId}` : "/api/templates";
      const method = mode === "edit" ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, subject, bodyMarkdown, category, moduleKey: moduleKey || null }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error ?? "Fehler beim Speichern.");
        return;
      }
      router.push("/vereinsleitung/templates?status=saved");
      router.refresh();
    } catch {
      setError("Netzwerkfehler.");
    } finally {
      setLoading(false);
    }
  }

  const fieldClass = "w-full min-h-11 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-base sm:text-sm text-[var(--foreground)] placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-[var(--sce-color-focus)]";
  const labelClass = "mb-1.5 block text-sm font-semibold text-[var(--foreground)]";

  return (
    <form onSubmit={handleSubmit} className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
      {error ? <div role="alert" className="rounded-[20px] border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-medium text-rose-700">{error}</div> : null}

      <section className="min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
        <h3 className="mb-5 text-[1.05rem] font-semibold text-[var(--foreground)]">Vorlage</h3>
        <div className="grid gap-4 md:grid-cols-2 [&>div]:min-w-0">
          <div className="md:col-span-2">
            <label htmlFor={fieldId + "-title"} className={labelClass}>Titel *</label>
            <input id={fieldId + "-title"} type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z.B. Spieleinladung E4" className={fieldClass} required />
          </div>
          <div>
            <label htmlFor={fieldId + "-category"} className={labelClass}>Kategorie</label>
            <select id={fieldId + "-category"} value={category} onChange={(e) => setCategory(e.target.value)} className={fieldClass}>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={fieldId + "-moduleKey"} className={labelClass}>Modul-Kontext</label>
            <select id={fieldId + "-moduleKey"} value={moduleKey} onChange={(e) => setModuleKey(e.target.value)} className={fieldClass}>
              {MODULE_KEYS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label htmlFor={fieldId + "-subject"} className={labelClass}>Betreff *</label>
            <input id={fieldId + "-subject"} type="text" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="z.B. Einladung: {{event.title}} am {{event.date}}" className={fieldClass} required />
          </div>
        </div>
      </section>

      <section className="min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-[1.05rem] font-semibold text-[var(--foreground)]"><label htmlFor={fieldId + "-body"}>Inhalt (Markdown)</label></h3>
          <button type="button" onClick={handlePreview} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)]">
            <Sparkles className="h-3.5 w-3.5" />Vorschau
          </button>
        </div>
        <textarea id={fieldId + "-body"} value={bodyMarkdown} onChange={(e) => setBodyMarkdown(e.target.value)} rows={12} placeholder="Schreibe den Inhalt in Markdown. Verwende {{variable.key}} für dynamische Inhalte." className={`${fieldClass} font-mono leading-relaxed`} required />

        <div className="mt-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">Verfügbare Variablen</p>
          <div className="flex flex-wrap gap-1.5">
            {availableVars.slice(0, 16).map((v) => (
              <button key={v.key} type="button" onClick={() => insertVariable(v.key)}
                className="min-h-11 min-w-0 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs font-mono text-[var(--text-2)] hover:border-[var(--sce-primary)]/30 hover:bg-[var(--sce-primary)]/5 hover:text-[var(--sce-primary)]"
                title={v.label}>
                {`{{${v.key}}}`}
              </button>
            ))}
          </div>
        </div>
      </section>

      {preview ? (
        <section className="rounded-[18px] border border-emerald-200 bg-emerald-50/50 p-4 sm:p-6">
          <h3 className="mb-4 text-[1.05rem] font-semibold text-emerald-800">Vorschau (Beispieldaten)</h3>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">Betreff</p>
          <p className="mb-5 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--foreground)]">{preview.subject}</p>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">Inhalt</p>
          <pre className="whitespace-pre-wrap rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-4 font-sans text-sm leading-7 text-[var(--foreground)]">{preview.body}</pre>
        </section>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between [&>button]:min-h-11">
        <button type="button" onClick={() => router.back()} className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)]">Abbrechen</button>
        <button type="submit" disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[var(--sce-primary)] px-6 py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60 hover:bg-[var(--sce-primary-hover)]">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {mode === "create" ? "Vorlage erstellen" : "Änderungen speichern"}
        </button>
      </div>
    </form>
  );
}
