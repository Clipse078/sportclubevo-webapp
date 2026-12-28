"use client";

import { RecordDocumentUpload } from "@/components/admin/shared/RecordDocumentUpload";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Paperclip, Plus, X } from "lucide-react";
import type { TaskDocumentReferenceDto } from "@/lib/tasks/task-document-reference-service";
import {
  linkTaskDocumentAction,
  listTaskDocumentVersionsForLinkAction,
  searchTaskDocumentLinkCandidatesAction,
  unlinkTaskDocumentReferenceAction,
} from "@/app/(admin)/dashboard/aufgaben/actions";
import { WorkspaceDocumentVersionReferencePicker } from "./WorkspaceDocumentVersionReferencePicker";

type Props = {
  taskId: string;
  references: TaskDocumentReferenceDto[];
  canLink: boolean;
};

function lifecycleLabel(lifecycle: string): string {
  if (lifecycle === "ARCHIVED") return "Archiviert";
  if (lifecycle === "TRASHED") return "Papierkorb";
  return "Aktiv";
}

export function TaskDocumentReferencesSection({ taskId, references, canLink }: Props) {
  const router = useRouter();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function linkDocument(input: { documentId: string; workspaceDocumentVersionId: string }) {
    startTransition(async () => {
      const result = await linkTaskDocumentAction(taskId, input);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setPickerOpen(false);
      router.refresh();
    });
  }

  function unlinkReference(referenceId: string) {
    startTransition(async () => {
      const result = await unlinkTaskDocumentReferenceAction(taskId, referenceId);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.refresh();
    });
  }

  const count = references.length;

  return (
    <section
      className="py-1"
      data-testid="task-document-references"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-2 text-sm font-semibold">
          <Paperclip size={16} aria-hidden="true" /> Dokumente <span className="font-normal">{count}</span>
        </p>
        {canLink ? (
          <button
            type="button"
            className="inline-flex min-h-10 items-center gap-1 text-sm text-[var(--sce-primary)] hover:underline"
            onClick={() => setPickerOpen((open) => !open)}
            data-testid="task-document-link-open"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Dokument verknüpfen
          </button>
        ) : null}
      </div>

      {canLink && <RecordDocumentUpload disabled={pending} onLink={async input => {
        const result = await linkTaskDocumentAction(taskId, input);
        if (!result.ok) throw new Error(result.message);
        router.refresh();
      }}/>}
      {count === 0 ? (
        <span className="sr-only">Noch keine Dokumente verknüpft.</span>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {references.map((ref) => {
            const presentation = ref.presentation;
            if (presentation.accessible === false) {
              return (
                <li
                  key={ref.referenceId}
                  className="flex items-center gap-2 rounded-md bg-[var(--surface-2)]/60 px-2 py-1.5 text-sm text-[var(--text-2)]"
                  data-testid={`task-document-row-restricted-${ref.referenceId}`}
                >
                  <FileText className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
                  <span>Dokument (kein Zugriff)</span>
                </li>
              );
            }

            if (presentation.accessible === "legacy_unresolved") {
              return (
                <li
                  key={ref.referenceId}
                  className="flex items-center gap-2 rounded-md bg-[var(--surface-2)]/40 px-2 py-1.5"
                  data-testid={`task-document-row-legacy-${ref.referenceId}`}
                >
                  <FileText className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-[var(--foreground)]">
                      {presentation.documentTitle}
                    </p>
                    <p className="text-xs text-[var(--muted)]">{presentation.message}</p>
                  </div>
                  {canLink ? (
                    <button
                      type="button"
                      className="rounded p-1 text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-red-300"
                      aria-label="Verknüpfung entfernen"
                      disabled={pending}
                      onClick={() => unlinkReference(ref.referenceId)}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </li>
              );
            }

            return (
              <li
                key={ref.referenceId}
                className="flex items-center gap-2 rounded-md bg-[var(--surface-2)]/40 px-2 py-1.5"
                data-testid={`task-document-row-${ref.referenceId}`}
              >
                <FileText className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <Link
                    href={presentation.canonicalWorkspaceUrl}
                    className="text-sm font-medium text-[var(--foreground)] hover:text-[var(--primary)]"
                    data-testid={`task-document-open-${ref.referenceId}`}
                  >
                    {presentation.documentTitle}
                  </Link>
                  <p className="text-xs text-[var(--muted)]">
                    Version {presentation.versionNumber} · {lifecycleLabel(presentation.documentLifecycle)}
                  </p>
                </div>
                {canLink ? (
                  <button
                    type="button"
                    className="rounded p-1 text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-red-300"
                    aria-label="Verknüpfung entfernen"
                    disabled={pending}
                    onClick={() => unlinkReference(ref.referenceId)}
                    data-testid={`task-document-unlink-${ref.referenceId}`}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {pickerOpen && canLink ? (
        <div className="mt-3">
          <WorkspaceDocumentVersionReferencePicker
            disabled={pending}
            searchAction={(q) => searchTaskDocumentLinkCandidatesAction(taskId, q)}
            listVersionsAction={(documentId) =>
              listTaskDocumentVersionsForLinkAction(taskId, documentId)
            }
            onConfirm={linkDocument}
            testIdPrefix="task-document"
          />
        </div>
      ) : null}

      {error ? (
        <p className="mt-2 text-xs text-red-300" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
