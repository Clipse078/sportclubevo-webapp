"use client";

import { useActionState } from "react";
import { DOCUMENTATION_PAGE_TEMPLATES } from "@/lib/tenant-documentation/page-templates";
import { Plus } from "lucide-react";
import { createInitialDocumentationPageAction } from "@/app/(admin)/dashboard/dokumentation/actions";

export function DocumentationInitialPageForm() {
  const [error, action, pending] = useActionState(createInitialDocumentationPageAction, null);
  return (
    <form action={action} className="mx-auto mt-5 flex max-w-lg flex-col gap-3 text-left">
      <label className="text-sm font-medium" htmlFor="first-documentation-title">Seitentitel</label>
      <input name="title" id="first-documentation-title" required maxLength={120} disabled={pending}
        placeholder="z. B. Vereinshandbuch" className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base" />
      <label className="text-sm font-medium" htmlFor="first-documentation-template">Seitenvorlage</label>
      <select name="templateId" id="first-documentation-template" defaultValue="blank" disabled={pending}
        className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-white px-3 text-base">
        {DOCUMENTATION_PAGE_TEMPLATES.map(template => <option key={template.id} value={template.id}>{template.label}</option>)}
      </select>
      <p className="text-xs text-[var(--text-2)]">Erstellt einen Entwurf. Die bestehenden Dokumentationsrechte gelten weiterhin.</p>
      {error && <p role="alert" className="text-sm text-[var(--sce-color-text-primary)]">{error}</p>}
      <button type="submit" disabled={pending} className="fca-button-primary inline-flex min-h-11 items-center justify-center gap-2 self-start">
        <Plus size={16} aria-hidden="true" />{pending ? "Wird erstellt …" : "Erste Seite erstellen"}
      </button>
    </form>
  );
}
