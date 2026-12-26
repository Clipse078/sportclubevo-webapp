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
  const [state, setState] = useState<{ recipients: PreviewRecipient[] } | { error: string } | null>(null);

  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch("/api/communication/audience/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: request,
          signal: controller.signal,
        });
        const data = (await res.json()) as { recipients?: PreviewRecipient[]; error?: string };
        if (!controller.signal.aborted) {
          setState(res.ok
            ? { recipients: data.recipients ?? [] }
            : { error: data.error ?? "Empfängervorschau nicht verfügbar" });
        }
      } catch {
        if (!controller.signal.aborted) setState({ error: "Empfängervorschau nicht verfügbar" });
      }
    }
    void load();
    return () => controller.abort();
  }, [opened, request]);

  if (!opened) {
    return (
      <button type="button" className="fca-button-secondary min-h-11" onClick={() => setOpened(true)}>
        Personalisierung prüfen
      </button>
    );
  }
  if (!state) {
    return <p role="status" className="text-sm text-[var(--muted-foreground)]">Empfänger für Vorschau werden geladen…</p>;
  }
  if ("error" in state) {
    return <p role="alert" className="text-sm text-amber-700">{state.error}</p>;
  }
  if (state.recipients.length === 0) {
    return <p className="text-sm text-[var(--muted-foreground)]">Für diese Zielgruppe ist keine Person verfügbar.</p>;
  }
  return (
    <div className="space-y-2">
      <button type="button" className="fca-button-secondary min-h-11" onClick={() => {
        setOpened(false);
        setState(null);
      }}>
        Vorschau schliessen
      </button>
      <PersonalisationPreviewPanel
        subject={subject}
        bodyText={bodyText}
        contextRef={contextRef}
        audience={audience}
        recipients={state.recipients}
        communicationKind={communicationKind}
        purpose={purpose}
      />
    </div>
  );
}
