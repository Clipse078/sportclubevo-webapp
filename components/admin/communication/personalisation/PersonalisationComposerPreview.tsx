"use client";

import { useEffect, useMemo, useState } from "react";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";
import type { PublicationPurpose } from "@/lib/communication/preferences/publication-purpose";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";
import {
  buildCommunicationAudienceSpec,
  communicationAudienceSelectionIsEmpty,
  type CommunicationAudienceSelection,
} from "@/lib/communication/audience/communication-audience-selection";
import { PersonalisationPreviewPanel } from "@/components/admin/communication/personalisation/PersonalisationPreviewPanel";

type PreviewRecipient = { personId: string; displayName: string };

type PreviewContextParam = "DIRECT" | "ORGANISATION" | "CAMPAIGN";

type Props = {
  subject: string;
  bodyText: string;
  contextRef: CommunicationContextRef;
  audienceSelection: CommunicationAudienceSelection;
  audienceContext: PreviewContextParam;
  previewKind?: string;
  communicationKind?: string;
  purpose?: PublicationPurpose;
};

export function PersonalisationComposerPreview({
  subject,
  bodyText,
  contextRef,
  audienceSelection,
  audienceContext,
  previewKind,
  communicationKind,
  purpose,
}: Props) {
  const audience = useMemo(
    () => buildCommunicationAudienceSpec(audienceSelection),
    [audienceSelection],
  );
  if (!bodyText.trim()) {
    return <p className="text-sm text-[var(--muted-foreground)]">Geben Sie eine Nachricht ein.</p>;
  }
  if (communicationAudienceSelectionIsEmpty(audienceSelection)) {
    return <p className="text-sm text-[var(--muted-foreground)]">Wählen Sie eine Zielgruppe.</p>;
  }

  const request = JSON.stringify({
    audienceSpec: audience, context: audienceContext, kind: previewKind, purpose, includeRecipientDetail: true,
  });
  return (
    <RecipientPreview
      key={JSON.stringify([request, contextRef, communicationKind])}
      request={request}
      audience={audience}
      subject={subject}
      bodyText={bodyText}
      contextRef={contextRef}
      communicationKind={communicationKind}
      purpose={purpose}
    />
  );
}

function RecipientPreview({
  request, audience, subject, bodyText, contextRef, communicationKind, purpose,
}: Pick<Props, "subject" | "bodyText" | "contextRef" | "communicationKind" | "purpose"> & {
  request: string;
  audience: CommunicationAudienceSpec;
}) {
  const [opened, setOpened] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (!opened) {
    return (
      <button type="button" className="fca-button-secondary min-h-11" onClick={() => setOpened(true)}>
        Personalisierung prüfen
      </button>
    );
  }
  return (
    <div className="space-y-2">
      <button type="button" className="fca-button-secondary min-h-11" onClick={() => setOpened(false)}>
        Vorschau schliessen
      </button>
      <RecipientPreviewResult
        key={attempt}
        request={request}
        audience={audience}
        subject={subject}
        bodyText={bodyText}
        contextRef={contextRef}
        communicationKind={communicationKind}
        purpose={purpose}
        onRetry={() => setAttempt(n => n + 1)}
      />
    </div>
  );
}

function RecipientPreviewResult({
  request, audience, subject, bodyText, contextRef, communicationKind, purpose, onRetry,
}: Pick<Props, "subject" | "bodyText" | "contextRef" | "communicationKind" | "purpose"> & {
  request: string;
  audience: CommunicationAudienceSpec;
  onRetry: () => void;
}) {
  const [state, setState] = useState<{ recipients: PreviewRecipient[]; hasMore: boolean } | { error: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch("/api/communication/audience/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: request,
          signal: controller.signal,
        });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) {
          setState({ error: res.status === 401 || res.status === 403
            ? "Kein Zugriff auf die Empfängervorschau."
            : "Empfängervorschau nicht verfügbar. Bitte erneut versuchen." });
          return;
        }
        if (!Array.isArray(data?.recipients) || !data.recipients.every((value: unknown) =>
          value && typeof value === "object" && "personId" in value && "displayName" in value &&
          typeof value.personId === "string" && value.personId && typeof value.displayName === "string")) {
          setState({ error: "Empfängervorschau konnte nicht geprüft werden." });
          return;
        }
        setState({ recipients: data.recipients, hasMore: data.hasMore === true });
      } catch {
        if (!controller.signal.aborted) setState({ error: "Empfängervorschau nicht verfügbar. Bitte erneut versuchen." });
      }
    }
    void load();
    return () => controller.abort();
  }, [request]);

  if (!state) {
    return <p role="status" className="text-sm text-[var(--muted-foreground)]">Empfänger für Vorschau werden geladen…</p>;
  }
  if ("error" in state) {
    return <div className="space-y-2">
      <p role="alert" className="text-sm text-amber-700">{state.error}</p>
      <button type="button" className="fca-button-secondary min-h-11" onClick={onRetry}>Erneut versuchen</button>
    </div>;
  }
  if (state.recipients.length === 0) {
    return <div className="space-y-2">
      <p role="status" className="text-sm text-[var(--muted-foreground)]">Für diese Zielgruppe ist keine Person verfügbar.</p>
      <button type="button" className="fca-button-secondary min-h-11" onClick={onRetry}>Empfänger erneut prüfen</button>
    </div>;
  }
  return (
    <>
      {state.hasMore && <p className="text-xs text-[var(--muted-foreground)]">
        Die Vorschau zeigt eine Auswahl von {state.recipients.length} Empfängern, nicht die gesamte Zielgruppe.
      </p>}
      <PersonalisationPreviewPanel
        subject={subject}
        bodyText={bodyText}
        contextRef={contextRef}
        audience={audience}
        recipients={state.recipients}
        communicationKind={communicationKind}
        purpose={purpose}
      />
    </>
  );
}
