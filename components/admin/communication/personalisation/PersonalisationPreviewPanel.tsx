"use client";

import { useEffect, useRef, useState } from "react";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";
import type { PublicationPurpose } from "@/lib/communication/preferences/publication-purpose";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";

type PreviewRecipient = { personId: string; displayName: string };

type PreviewResult = {
  renderedSubject: string | null;
  renderedBodyText: string;
  contextSummary: string | null;
  blocksSend: boolean;
  warnings: string[];
};

type Props = {
  subject: string;
  bodyText: string;
  contextRef: CommunicationContextRef;
  audience?: CommunicationAudienceSpec;
  recipients: PreviewRecipient[];
  communicationKind?: string;
  purpose?: PublicationPurpose;
};

export function PersonalisationPreviewPanel({
  subject,
  bodyText,
  contextRef,
  audience,
  recipients,
  communicationKind,
  purpose,
}: Props) {
  const [selection, setSelection] = useState(recipients[0]?.personId ?? "");
  const selectedId = recipients.some((person) => person.personId === selection)
    ? selection : recipients[0]?.personId ?? "";
  const request = JSON.stringify({
    subject, bodyText, contextRef, audience, subjectPersonId: selectedId, communicationKind, purpose,
  });
  const [requestState, setRequestState] = useState<{
    key: string; busy: boolean; result: PreviewResult | null; error: string | null;
  }>({ key: request, busy: false, result: null, error: null });
  if (requestState.key !== request) {
    setRequestState({ key: request, busy: false, result: null, error: null });
  }
  const result = requestState.key === request ? requestState.result : null;
  const busy = requestState.key === request && requestState.busy;
  const error = requestState.key === request ? requestState.error : null;
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => () => activeRequest.current?.abort(), [request]);

  async function runPreview() {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setRequestState({ key: request, busy: true, result: null, error: null });
    let next: PreviewResult | null = null;
    let failure: string | null = null;
    try {
      const res = await fetch("/api/communication/personalisation/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: request,
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        failure = res.status === 401 || res.status === 403
          ? "Kein Zugriff auf diese Personalisierungsvorschau."
          : "Personalisierungsvorschau nicht verfügbar. Bitte erneut versuchen.";
      } else if (typeof data?.renderedBodyText !== "string" ||
        typeof data.blocksSend !== "boolean" || data.error ||
        (data.renderedSubject !== null && typeof data.renderedSubject !== "string") ||
        (data.contextSummary !== null && typeof data.contextSummary !== "string") ||
        !Array.isArray(data.subjectDiagnostics) || !Array.isArray(data.bodyDiagnostics)) {
        failure = "Personalisierungsvorschau konnte nicht geprüft werden.";
      } else {
        const mapDiagnostic = (d: { labelDe: string; messageDe?: string; outcome: string }) =>
          d.messageDe ? `${d.labelDe}: ${d.messageDe}` : d.labelDe;
        const warnings = [
          ...(data.subjectDiagnostics ?? [])
            .filter((d: { outcome: string }) => d.outcome !== "RESOLVED")
            .map(mapDiagnostic),
          ...(data.bodyDiagnostics ?? [])
            .filter((d: { outcome: string }) => d.outcome !== "RESOLVED")
            .map(mapDiagnostic),
        ];
        next = {
          renderedSubject: data.renderedSubject,
          renderedBodyText: data.renderedBodyText,
          contextSummary: data.contextSummary,
          blocksSend: data.blocksSend,
          warnings,
        };
      }
    } catch {
      failure = "Personalisierungsvorschau nicht verfügbar. Bitte erneut versuchen.";
    }
    if (!controller.signal.aborted) {
      setRequestState({ key: request, busy: false, result: next, error: failure });
    }
  }

  if (recipients.length === 0) return null;

  return (
    <div className="rounded-lg border border-[var(--border)] p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <label className="flex max-w-full flex-wrap items-center gap-2 text-sm font-medium">
          Vorschau für
          <select
            className="min-h-11 max-w-full rounded-md border border-[var(--border)] px-2 py-1 text-sm"
            value={selectedId}
            onChange={(e) => setSelection(e.target.value)}
          >
            {recipients.map((r) => (
              <option key={r.personId} value={r.personId}>{r.displayName}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy || !selectedId}
          className="fca-button-secondary min-h-11"
          onClick={() => void runPreview()}
        >
          Vorschau aktualisieren
        </button>
      </div>
      {result?.contextSummary ? (
        <p className="mb-2 text-xs text-[var(--muted-foreground)]">
          Kontext: {result.contextSummary}
        </p>
      ) : null}
      {result ? (
        <div className="space-y-2 text-sm">
          {result.renderedSubject ? (
            <p>
              <span className="font-medium">Betreff: </span>
              {result.renderedSubject}
            </p>
          ) : null}
          <pre className="whitespace-pre-wrap rounded-md bg-[var(--muted)] p-3 [overflow-wrap:anywhere]">
            {result.renderedBodyText}
          </pre>
          {result.warnings.length > 0 ? (
            <ul className="list-disc pl-5 text-amber-700">
              {result.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          ) : null}
          {result.blocksSend ? (
            <p className="text-red-600">Versand würde blockiert (fehlende/kritische Felder).</p>
          ) : null}
        </div>
      ) : error ? (
        <p role="alert" className="text-sm text-amber-700">{error}</p>
      ) : (
        <p role="status" className="text-sm text-[var(--muted-foreground)]">
          {busy ? "Personalisierungsvorschau wird geladen…" : "Wählen Sie einen Empfänger und aktualisieren Sie die Vorschau."}
        </p>
      )}
    </div>
  );
}
