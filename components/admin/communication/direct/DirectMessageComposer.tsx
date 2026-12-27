"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { PersonalSignatureComposerField } from "@/components/admin/communication/personal-signature/PersonalSignatureComposerField";
import { previewMessageWithPersonalSignature } from "@/lib/communication/personal-signature/personal-signature-compose";
import { cn } from "@/lib/cn";
import { CommunicationAttachmentPicker } from "@/components/admin/communication/attachments/CommunicationAttachmentPicker";
import { useCommunicationAttachmentUpload } from "@/components/admin/communication/attachments/use-communication-attachment-upload";
import { CommunicationSenderSelector } from "@/components/admin/communication/sender/CommunicationSenderSelector";
import CommunicationAudienceSelector, {
  type CommunicationAudiencePreviewState,
} from "@/components/admin/communication/audience/CommunicationAudienceSelector";
import {
  buildCommunicationAudienceSpec,
  communicationAudienceSelectionIsEmpty,
  emptyCommunicationAudienceSelection,
  type CommunicationAudienceSelection,
} from "@/lib/communication/audience/communication-audience-selection";
import { PersonalisationFieldInsert } from "@/components/admin/communication/personalisation/PersonalisationFieldInsert";
import { PersonalisationComposerPreview } from "@/components/admin/communication/personalisation/PersonalisationComposerPreview";
import { insertPersonalisationAtSelection } from "@/lib/communication/personalisation/insert-personalisation-at-selection";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";

type DirectMessageMode = "MESSAGE" | "INFORM";

type Step = "recipients" | "content" | "options" | "review";

type Props = {
  tenantId: string;
  previewOnly?: boolean;
};

export default function DirectMessageComposer({ tenantId, previewOnly = false }: Props) {
  const router = useRouter();
  const subjectInputRef = useRef<HTMLInputElement>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const personalisationContextRef = useMemo(
    (): CommunicationContextRef => ({ kind: "DIRECT", tenantId }),
    [tenantId],
  );

  function insertPersonalisationToken(token: string, target: "subject" | "body") {
    insertPersonalisationAtSelection({
      element: target === "subject" ? subjectInputRef.current : bodyTextareaRef.current,
      currentValue: target === "subject" ? subject : bodyText,
      token,
      onValueChange: (next) => {
        if (target === "subject") setSubject(next);
        else setBodyText(next);
      },
    });
  }
  const [step, setStep] = useState<Step>("recipients");
  const [audienceSelection, setAudienceSelection] = useState<CommunicationAudienceSelection>(
    emptyCommunicationAudienceSelection(),
  );
  const [audiencePreview, setAudiencePreview] = useState<CommunicationAudiencePreviewState | null>(
    null,
  );
  const [largeAudienceConfirmed, setLargeAudienceConfirmed] = useState(false);
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [mode, setMode] = useState<DirectMessageMode>("MESSAGE");
  const [channels, setChannels] = useState({ inApp: true, push: true, email: false });
  const [emailSenderIdentityId, setEmailSenderIdentityId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signatureBody, setSignatureBody] = useState<string | null>(null);
  const [useSignature, setUseSignature] = useState(false);
  const {
    attachments,
    error: attachmentError,
    addFiles,
    removeAttachment,
    readyAttachmentIds,
    hasUnreadyAttachments,
  } = useCommunicationAttachmentUpload("DIRECT_MESSAGE");

  useEffect(() => {
    async function loadSignature() {
      try {
        const res = await fetch("/api/communication/personal-signature");
        if (!res.ok) return;
        const data = (await res.json()) as {
          preference?: { bodyText?: string | null; useByDefault?: boolean };
        };
        const pref = data.preference;
        setSignatureBody(pref?.bodyText?.trim() || null);
        setUseSignature(Boolean(pref?.bodyText?.trim()) && pref?.useByDefault !== false);
      } catch {
        /* ignore */
      }
    }
    void loadSignature();
  }, []);

  const steps: { id: Step; label: string }[] = useMemo(
    () => [
      { id: "recipients", label: "Empfänger" },
      { id: "content", label: "Nachricht" },
      { id: "options", label: "Optionen" },
      { id: "review", label: "Überprüfen" },
    ],
    [],
  );

  function validateStep(target: Step): string | null {
    if (target === "content" || target === "options" || target === "review") {
      if (communicationAudienceSelectionIsEmpty(audienceSelection)) {
        return "Bitte mindestens einen Empfänger auswählen.";
      }
      if (
        (audienceSelection.wholeOrganisation || (audiencePreview?.effective ?? 0) > 50) &&
        !largeAudienceConfirmed
      ) {
        return "Bitte bestätigen Sie den Versand an eine große Empfängergruppe.";
      }
      if (audiencePreview && audiencePreview.effective === 0) {
        return "Für diese Empfängerauswahl sind keine zustellbaren Personen verfügbar.";
      }
    }
    if (target === "options" || target === "review") {
      if (!bodyText.trim() && readyAttachmentIds.length === 0) {
        return "Bitte eine Nachricht oder mindestens einen Anhang eingeben.";
      }
      if (hasUnreadyAttachments) return "Bitte warten Sie, bis alle Anhänge hochgeladen sind.";
    }
    return null;
  }

  function goToStep(next: Step) {
    const validationError = validateStep(next);
    if (validationError) {
      setError(validationError);
      if (communicationAudienceSelectionIsEmpty(audienceSelection)) setStep("recipients");
      else if (!bodyText.trim()) setStep("content");
      return;
    }
    setError(null);
    setStep(next);
  }

  async function handleSend() {
    if (previewOnly || busy) return;
    const validationError = validateStep("review");
    if (validationError) {
      setError(validationError);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/communication/direct/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audienceSpec: buildCommunicationAudienceSpec(audienceSelection),
          subject: subject.trim() || null,
          bodyText,
          mode: mode === "INFORM" ? "INFORM" : "MESSAGE",
          channelIntent: channels,
          includePersonalSignature: useSignature,
          attachmentIds: readyAttachmentIds,
          emailSenderIdentityId,
        }),
      });
      const data = (await res.json()) as { error?: string; conversationIds?: string[] };
      if (!res.ok) {
        setError(data.error ?? "Senden fehlgeschlagen.");
        return;
      }
      const firstConversation = data.conversationIds?.[0];
      if (firstConversation) {
        router.push(`/dashboard/communication/inbox?conversation=${firstConversation}`);
      } else {
        router.push("/dashboard/communication/inbox");
      }
    } catch {
      setError("Senden fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {previewOnly && <p role="status" className="rounded-lg bg-[var(--surface-2)] p-3 text-sm">Vorschau · Versand auf STAGE gesperrt.</p>}
      <nav aria-label="Composer-Schritte" className="flex flex-wrap gap-2">
        {steps.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => goToStep(item.id)}
            aria-current={step === item.id ? "step" : undefined}
            className={cn(
              "min-h-11 max-w-full rounded-xl px-3 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
              step === item.id
                ? "bg-[var(--sce-primary)] text-white"
                : "bg-[var(--surface-2)] text-[var(--text-2)]",
            )}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {error ? (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}

      {step === "recipients" ? (
        <section aria-labelledby="dm-recipients-heading" className="space-y-4">
          <h2 id="dm-recipients-heading" className="text-base font-semibold">
            Empfänger
          </h2>
          <p className="text-sm text-[var(--text-2)]">
            Jede zustellbare Person erhält eine private Nachricht. Andere Empfänger sehen einander
            nicht.
          </p>
          <CommunicationAudienceSelector
            context="DIRECT"
            value={audienceSelection}
            onChange={setAudienceSelection}
            onPreviewChange={setAudiencePreview}
            requireLargeAudienceConfirm
            largeAudienceConfirmed={largeAudienceConfirmed}
            onLargeAudienceConfirmedChange={setLargeAudienceConfirmed}
            disabled={busy}
          />
          <div className="flex justify-end">
            <Button type="button" onClick={() => goToStep("content")}>
              Weiter
            </Button>
          </div>
        </section>
      ) : null}

      {step === "content" ? (
        <section aria-labelledby="dm-content-heading" className="space-y-4">
          <h2 id="dm-content-heading" className="text-base font-semibold">
            Nachricht
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-sm font-medium" htmlFor="dm-subject">
              Betreff (optional)
            </label>
            <PersonalisationFieldInsert
              contextRef={personalisationContextRef}
              disabled={busy}
              onInsert={(token) => insertPersonalisationToken(token, "subject")}
            />
          </div>
          <input
            id="dm-subject"
            ref={subjectInputRef}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="min-h-11 min-w-0 w-full rounded-xl border border-[var(--border)] px-3 py-2 text-base leading-relaxed sm:text-sm"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-sm font-medium" htmlFor="dm-body">
              Nachricht
            </label>
            <PersonalisationFieldInsert
              contextRef={personalisationContextRef}
              disabled={busy}
              onInsert={(token) => insertPersonalisationToken(token, "body")}
            />
          </div>
          <textarea
            id="dm-body"
            ref={bodyTextareaRef}
            rows={8}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            className="min-h-11 min-w-0 w-full rounded-xl border border-[var(--border)] px-3 py-2 text-base leading-relaxed sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
          />
          {!previewOnly && <CommunicationAttachmentPicker
            disabled={busy}
            attachments={attachments}
            error={attachmentError}
            onAddFiles={addFiles}
            onRemove={removeAttachment}
          />}
          <div className="flex flex-wrap justify-between gap-2 [&>button]:min-h-11 [&>button]:whitespace-normal">
            <Button type="button" variant="secondary" onClick={() => setStep("recipients")}>
              Zurück
            </Button>
            <Button type="button" onClick={() => goToStep("options")}>
              Weiter
            </Button>
          </div>
        </section>
      ) : null}

      {step === "options" ? (
        <section aria-labelledby="dm-options-heading" className="space-y-4">
          <h2 id="dm-options-heading" className="text-base font-semibold">
            Optionen
          </h2>
          <fieldset>
            <legend className="text-sm font-medium">Modus</legend>
            <div className="mt-2 space-y-2">
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border)] p-3">
                <input
                  type="radio"
                  name="dm-mode"
                  checked={mode === "MESSAGE"}
                  onChange={() => setMode("MESSAGE")}
                  className="mt-1"
                />
                <span>
                  <span className="block font-medium">Nachricht</span>
                  <span className="text-sm text-[var(--text-2)]">
                    Empfänger können direkt antworten.
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border)] p-3">
                <input
                  type="radio"
                  name="dm-mode"
                  checked={mode === "INFORM"}
                  onChange={() => setMode("INFORM")}
                  className="mt-1"
                />
                <span>
                  <span className="block font-medium">Nur informieren</span>
                  <span className="text-sm text-[var(--text-2)]">
                    Nur zur Information. Direkte Antworten sind deaktiviert.
                  </span>
                </span>
              </label>
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-medium">Kanäle</legend>
            <div className="mt-2 space-y-2 text-sm">
              {(
                [
                  ["inApp", "In-App"],
                  ["push", "Push"],
                  ["email", "E-Mail"],
                ] as const
              ).map(([key, label]) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
                  data-sce-binary-setting-row="true"
                >
                  <span>{label}</span>
                  <SwitchThumb
                    id={`direct-message-channel-${key}`}
                    checked={channels[key]}
                    onChange={(checked) =>
                      setChannels((c) => ({ ...c, [key]: checked }))
                    }
                    aria-label={`Kanal ${label}`}
                  />
                </div>
              ))}
            </div>
          </fieldset>
          <CommunicationSenderSelector
            value={emailSenderIdentityId}
            onChange={setEmailSenderIdentityId}
            showOnlyWhenEmail
            emailChannelEnabled={channels.email}
          />
          <PersonalSignatureComposerField
            checkboxId="dm-use-signature"
            enabled={useSignature}
            onEnabledChange={setUseSignature}
            signatureBody={signatureBody}
            messageBody={bodyText}
          />
          <div className="flex flex-wrap justify-between gap-2 [&>button]:min-h-11 [&>button]:whitespace-normal">
            <Button type="button" variant="secondary" onClick={() => setStep("content")}>
              Zurück
            </Button>
            <Button type="button" onClick={() => goToStep("review")}>
              Weiter
            </Button>
          </div>
        </section>
      ) : null}

      {step === "review" ? (
        <section aria-labelledby="dm-review-heading" className="space-y-4">
          <h2 id="dm-review-heading" className="text-base font-semibold">
            Überprüfen
          </h2>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="font-medium text-[var(--text-2)]">Empfänger</dt>
              <dd>
                {audiencePreview?.audienceSummary ??
                  "Ausgewählte Empfänger (Vorschau wird geladen …)"}
                {audiencePreview ? (
                  <span className="mt-1 block text-[var(--text-2)]">
                    {audiencePreview.effective} zustellbare Personen
                  </span>
                ) : null}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-[var(--text-2)]">Modus</dt>
              <dd>
                {mode === "INFORM" ? (
                  <>
                    Nur informieren
                    <span className="block text-[var(--text-2)]">Antworten deaktiviert</span>
                  </>
                ) : (
                  "Nachricht · Antworten erlaubt"
                )}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-[var(--text-2)]">Kanäle</dt>
              <dd>
                {[
                  channels.inApp && "In-App",
                  channels.push && "Push",
                  channels.email && "E-Mail",
                ]
                  .filter(Boolean)
                  .join(", ") || "Keine Kanäle"}
              </dd>
            </div>
            {subject.trim() ? (
              <div>
                <dt className="font-medium text-[var(--text-2)]">Betreff</dt>
                <dd>{subject}</dd>
              </div>
            ) : null}
            <div>
              <dt className="font-medium text-[var(--text-2)]">Nachricht</dt>
              <dd className="whitespace-pre-wrap">
                {
                  previewMessageWithPersonalSignature(
                    bodyText,
                    useSignature ? signatureBody : null,
                  ).combined
                }
              </dd>
            </div>
          </dl>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Personalisierungsvorschau</h3>
            <PersonalisationComposerPreview
              subject={subject}
              bodyText={bodyText}
              contextRef={personalisationContextRef}
              audienceSelection={audienceSelection}
              audienceContext="DIRECT"
              communicationKind="DIRECT_MESSAGE"
            />
          </div>
          <div className="flex flex-wrap justify-between gap-2 [&>button]:min-h-11 [&>button]:whitespace-normal">
            <Button type="button" variant="secondary" onClick={() => setStep("options")}>
              Zurück
            </Button>
            {!previewOnly && <Button type="button" onClick={handleSend} disabled={busy}>
              {busy ? "Senden …" : "Nachricht senden"}
            </Button>}
          </div>
        </section>
      ) : null}
    </div>
  );
}
