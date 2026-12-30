"use client";

import { FileText, Paperclip, Plus, X } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import type { ClubStrategyDocumentReferenceDto } from "@/lib/club-development/club-strategy-service";
import { CD_STRATEGY_AUTHORING_COPY } from "@/lib/club-development/product-copy";
import { WorkspaceDocumentVersionReferencePicker } from "@/components/admin/aufgaben/WorkspaceDocumentVersionReferencePicker";
import type { WorkspaceDocumentPickerOption } from "@/lib/workspace/document-access";

type Props = {
  references: ClubStrategyDocumentReferenceDto[];
  clubStrategyId: string | null;
  canManage: boolean;
  editing?: boolean;
  compact?: boolean;
  onReferencesChanged?: (references: ClubStrategyDocumentReferenceDto[]) => void;
};

type DocKind = "LEITBILD" | "STRATEGY_AGREED" | "SUPPORTING";

const KIND_OPTIONS: { value: DocKind; label: string }[] = [
  { value: "LEITBILD", label: CD_STRATEGY_AUTHORING_COPY.docKindLeitbild },
  { value: "STRATEGY_AGREED", label: CD_STRATEGY_AUTHORING_COPY.docKindStrategy },
  { value: "SUPPORTING", label: CD_STRATEGY_AUTHORING_COPY.docKindSupporting },
];

function kindLabel(kind: DocKind): string {
  return KIND_OPTIONS.find((k) => k.value === kind)?.label ?? kind;
}

async function searchDocuments(query: string) {
  const params = new URLSearchParams({ mode: "search", q: query });
  const res = await fetch(`/api/club-development/club-strategy/document-references?${params}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false as const, message: typeof data.error === "string" ? data.error : "Suche fehlgeschlagen." };
  }
  return { ok: true as const, options: (data.options ?? []) as WorkspaceDocumentPickerOption[] };
}

async function listVersions(documentId: string) {
  const params = new URLSearchParams({ mode: "versions", documentId });
  const res = await fetch(`/api/club-development/club-strategy/document-references?${params}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) return { ok: false as const };
  return {
    ok: true as const,
    currentVersionId: data.currentVersionId as string | null,
    versions: data.versions as {
      id: string;
      versionNumber: number;
      filename: string;
      createdAt: string;
    }[],
  };
}

export default function StrategyDocumentReferencesSection({
  references,
  clubStrategyId,
  canManage,
  editing = false,
  compact = false,
  onReferencesChanged,
}: Props) {
  const [rows, setRows] = useState(references);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [kind, setKind] = useState<DocKind>("SUPPORTING");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const manageLinks = canManage && editing && Boolean(clubStrategyId);

  useEffect(() => {
    setRows(references);
  }, [references]);

  useEffect(() => {
    onReferencesChanged?.(rows);
  }, [onReferencesChanged, rows]);

  async function refreshReferencesFromServer() {
    if (!clubStrategyId) return;
    const res = await fetch("/api/club-development/club-strategy?clubStrategyId=" + encodeURIComponent(clubStrategyId));
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.authoring?.id !== clubStrategyId) {
      setError("Dokumentliste konnte nicht aktualisiert werden. Bitte neu laden.");
      return;
    }
    setRows(data.authoring.documentReferences ?? []);
  }

  function linkDocument(input: { documentId: string; workspaceDocumentVersionId: string }) {
    if (!clubStrategyId || !manageLinks) return;
    startTransition(async () => {
      try {
        const res = await fetch("/api/club-development/club-strategy/document-references", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...input, kind, clubStrategyId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(typeof data.error === "string" ? data.error : "Verknüpfung fehlgeschlagen.");
          return;
        }
        setPickerOpen(false);
        setError(null);
        await refreshReferencesFromServer();
      } catch {
        setError("Dokument konnte nicht verknüpft oder aktualisiert werden. Bitte erneut laden.");
      }
    });
  }

  function unlinkReference(referenceId: string) {
    if (!clubStrategyId || !manageLinks) return;
    startTransition(async () => {
      try {
        const res = await fetch(
          `/api/club-development/club-strategy/document-references?referenceId=${encodeURIComponent(referenceId)}&clubStrategyId=${encodeURIComponent(clubStrategyId)}`,
          { method: "DELETE" },
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setError(typeof data.error === "string" ? data.error : "Entfernen fehlgeschlagen.");
          return;
        }
        setRows((prev) => prev.filter((row) => row.referenceId !== referenceId));
        setError(null);
      } catch {
        setError("Dokument konnte nicht entfernt werden. Bitte erneut laden.");
      }
    });
  }

  const wrapperClass = compact ? "space-y-2 border-t border-[var(--border)] pt-3" : "rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm";
  const Tag = compact ? "div" : "section";

  return (
    <Tag className={wrapperClass} data-testid="strategy-document-references">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-[var(--foreground)]">
          <Paperclip size={16} className="mr-2 inline" aria-hidden/>Dokumente · {rows.length}
        </h4>
        {manageLinks ? (
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm text-[var(--sce-primary)] hover:underline"
            disabled={pending}
            onClick={() => setPickerOpen((v) => !v)}
            data-testid="strategy-document-link-open"
          >
            <Plus className="h-3 w-3" aria-hidden />
            Dokument verknüpfen
          </button>
        ) : null}
      </div>

      {error ? (
        <p className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900" role="alert">
          {error}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="text-xs text-[var(--muted)]">{CD_STRATEGY_AUTHORING_COPY.documentsEmpty}</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((ref) => {
            const presentation = ref.presentation;
            return (
              <li
                key={ref.referenceId}
                className="flex flex-wrap items-center gap-2 rounded-md border border-[var(--border)]/60 bg-[var(--surface-2)]/30 px-2.5 py-1.5"
                data-testid={`strategy-doc-row-${ref.referenceId}`}
              >
                <span className="text-[9px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  {kindLabel(ref.kind)}
                </span>
                {presentation.accessible === false ? (
                  <span className="flex items-center gap-1.5 text-xs text-[var(--text-2)]">
                    <FileText className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden />
                    Dokument nicht verfügbar
                  </span>
                ) : presentation.accessible === "legacy_unresolved" ? (
                  <span className="text-xs text-[var(--foreground)]">{presentation.documentTitle}</span>
                ) : clubStrategyId ? (
                  <a
                    href={`/api/club-development/club-strategy/document-references?mode=download&clubStrategyId=${encodeURIComponent(clubStrategyId)}&referenceId=${encodeURIComponent(ref.referenceId)}`}
                    aria-label={`Datei herunterladen: ${presentation.documentTitle}, Version ${presentation.versionNumber}`}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 text-xs font-medium text-[var(--sce-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      {presentation.documentTitle} · v{presentation.versionNumber}
                    </span>
                  </a>
                ) : <span className="text-xs [overflow-wrap:anywhere]">{presentation.documentTitle} · v{presentation.versionNumber}</span>}
                {manageLinks ? (
                  <button
                    type="button"
                    className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-center rounded text-[var(--muted)] hover:text-rose-700 focus-visible:outline-2"
                    aria-label="Verknüpfung entfernen"
                    disabled={pending}
                    onClick={() => unlinkReference(ref.referenceId)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {manageLinks && pickerOpen ? (
        <div className="mt-2 space-y-2 rounded-lg border border-dashed border-[var(--border)] p-2.5">
          <label className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Kategorie
          </label>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as DocKind)}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-sm"
          >
            {KIND_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <WorkspaceDocumentVersionReferencePicker
            disabled={pending}
            searchAction={searchDocuments}
            listVersionsAction={listVersions}
            onConfirm={linkDocument}
            testIdPrefix="strategy-doc"
          />
        </div>
      ) : null}
    </Tag>
  );
}
