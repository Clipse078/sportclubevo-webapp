"use client";

import Link from "next/link";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import CommunicationScheduleFields from "@/components/admin/communication/scheduling/CommunicationScheduleFields";
import {
  MITTEILUNG_PREFERENCES_NOTICE,
  MITTEILUNG_PUBLISH_NOTICE,
  MITTEILUNG_SAFEGUARDING_NOTICE,
  MITTEILUNG_KIND_LABEL,
} from "@/lib/communication/club/mitteilungen-display";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";
import CommunicationAudienceSelector, {
  type CommunicationAudiencePreviewState,
} from "@/components/admin/communication/audience/CommunicationAudienceSelector";
import {
  buildCommunicationAudienceSpec,
  communicationAudienceSelectionIsEmpty,
  emptyCommunicationAudienceSelection,
  inferCommunicationAudienceSelection,
  type CommunicationAudienceSelection,
} from "@/lib/communication/audience/communication-audience-selection";
import { PersonalSignatureComposerField } from "@/components/admin/communication/personal-signature/PersonalSignatureComposerField";
import { previewMessageWithPersonalSignature } from "@/lib/communication/personal-signature/personal-signature-compose";
import { CommunicationAttachmentPicker } from "@/components/admin/communication/attachments/CommunicationAttachmentPicker";
import { useCommunicationAttachmentUpload } from "@/components/admin/communication/attachments/use-communication-attachment-upload";
import { CommunicationSenderSelector } from "@/components/admin/communication/sender/CommunicationSenderSelector";
import { PersonalisationFieldInsert } from "@/components/admin/communication/personalisation/PersonalisationFieldInsert";
import { PersonalisationComposerPreview } from "@/components/admin/communication/personalisation/PersonalisationComposerPreview";
import { insertPersonalisationAtSelection } from "@/lib/communication/personalisation/insert-personalisation-at-selection";
import {
  hasSponsorAudience, readPublicationPurpose, isPublicationPurpose, PARTNER_DRAFT_NOTICE, publicationPurposeLabel, type PublicationPurpose,
} from "@/lib/communication/preferences/publication-purpose";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";

type TargetGroupOption = { id: string; name: string; status: string };

type TemplateOption = { id: string; name: string; kind: string };

type Props = {
  targetGroups: TargetGroupOption[];
  tenantTimezone?: string;
  communicationId?: string;
  initialKind?: "MESSAGE" | "ANNOUNCEMENT" | "ALERT";
  initialSubject?: string;
  initialBody?: string;
  initialAudienceSpec?: CommunicationAudienceSpec;
  initialPurpose?: PublicationPurpose | null;
  initialEmailSenderIdentityId?: string | null;
  readOnly?: boolean;
  requireExplicitAudience?: boolean;
  draftOnly?: boolean;
  templateOptions?: TemplateOption[];
  tenantId?: string;
  contextRef?: CommunicationContextRef;
};

function sectionHeading(id: string, title: string) {
  return (
    <h2 id={id} className="text-base font-semibold text-[var(--foreground)]">
      {title}
    </h2>
  );
}

export default function ClubCommunicationComposer({
  tenantTimezone = "Europe/Zurich",
  communicationId,
  initialKind = "ANNOUNCEMENT",
  initialSubject = "",
  initialBody = "",
  initialAudienceSpec,
  initialPurpose,
  initialEmailSenderIdentityId = null,
  readOnly = false,
  requireExplicitAudience = false,
  draftOnly = false,
  templateOptions = [],
  tenantId,
  contextRef: contextRefProp,
}: Props) {
  const router = useRouter();
  const subjectInputRef = useRef<HTMLInputElement>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const personalisationContextRef = useMemo((): CommunicationContextRef | null => {
    if (contextRefProp) return contextRefProp;
    if (tenantId) return { kind: "ORGANISATION", tenantId };
    return null;
  }, [contextRefProp, tenantId]);

  function insertPersonalisationToken(token: string, target: "subject" | "body") {
    insertPersonalisationAtSelection({
      element: target === "subject" ? subjectInputRef.current : bodyTextareaRef.current,
      currentValue: target === "subject" ? subject : bodyText,
      token,
      onValueChange: (next) => {
        if (target === "subject") setSubject(next);
        else setBodyText(next);
        setReviewConfirmed(false);
      },
    });
  }
  const initialAudienceSelection = useMemo(
    () =>
      initialAudienceSpec
        ? inferCommunicationAudienceSelection(initialAudienceSpec)
        : { ...emptyCommunicationAudienceSelection(), wholeOrganisation: !requireExplicitAudience },
    [initialAudienceSpec, requireExplicitAudience],
  );

  const [kind, setKind] = useState<"MESSAGE" | "ANNOUNCEMENT" | "ALERT">(initialKind);
  const [purpose, setPurpose] = useState<PublicationPurpose | undefined>(initialPurpose ?? undefined);
  const partnerDraft = purpose === "PARTNER_ADVERTISING";
  const previewDisabled = partnerDraft || (requireExplicitAudience && !purpose);
  const canDeliver = !draftOnly && !partnerDraft;
  const [subject, setSubject] = useState(initialSubject);
  const [bodyText, setBodyText] = useState(initialBody);
  const [audienceSelection, setAudienceSelection] =
    useState<CommunicationAudienceSelection>(initialAudienceSelection);
  const [audiencePreview, setAudiencePreview] = useState<CommunicationAudiencePreviewState | null>(
    null,
  );
  const [largeAudienceConfirmed, setLargeAudienceConfirmed] = useState(false);
  const [emailReady, setEmailReady] = useState<boolean | null>(null);
  const [emailSenderIdentityId, setEmailSenderIdentityId] = useState<string | null>(initialEmailSenderIdentityId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduledAtLocal, setScheduledAtLocal] = useState("");
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [signatureBody, setSignatureBody] = useState<string | null>(null);
  const [useSignature, setUseSignature] = useState(false);
  const {
    attachments,
    error: attachmentError,
    addFiles,
    removeAttachment,
    readyAttachmentIds,
    hasUnreadyAttachments,
  } = useCommunicationAttachmentUpload("CLUB_MESSAGE");

  useEffect(() => {
    async function loadSignaturePreference() {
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
    void loadSignaturePreference();
  }, []);

  useEffect(() => {
    async function loadEmailReadiness() {
      try {
        const res = await fetch("/api/communication/email/readiness");
        if (!res.ok) return;
        const data = (await res.json()) as { readiness?: { ready?: boolean } };
        setEmailReady(Boolean(data.readiness?.ready));
      } catch {
        setEmailReady(null);
      }
    }
    void loadEmailReadiness();
  }, []);

  function buildAudienceSpec(): CommunicationAudienceSpec {
    return buildCommunicationAudienceSpec(audienceSelection);
  }

  const audienceSummaryLabel = useMemo(() => {
    if (audiencePreview?.audienceSummary) return audiencePreview.audienceSummary;
    if (audienceSelection.wholeOrganisation) return "Gesamter Verein";
    if (communicationAudienceSelectionIsEmpty(audienceSelection)) {
      return "Keine Empfänger ausgewählt";
    }
    return "Empfängerauswahl";
  }, [audiencePreview?.audienceSummary, audienceSelection]);

  const compatibleTemplates = templateOptions.filter((t) => t.kind === kind);

  async function applyTemplate() {
    if (!selectedTemplateId) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/communication/templates/${selectedTemplateId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Vorlage konnte nicht geladen werden");
      const template = data.template as {
        kind: string;
        subject?: string | null;
        bodyText: string;
        audienceSpecJson?: CommunicationAudienceSpec;
        sponsorRestricted?: boolean;
        orchestrationMetaJson?: unknown;
      };
      if (template.sponsorRestricted || hasSponsorAudience(template.audienceSpecJson) || readPublicationPurpose(template.orchestrationMetaJson) === "PARTNER_ADVERTISING") {
        throw new Error("Sponsor-Vorlagen dürfen nur für Kampagnenentwürfe verwendet werden.");
      }
      if (template.kind !== kind) {
        throw new Error("Diese Vorlage passt nicht zur gewählten Mitteilungs-Art.");
      }
      setSubject(template.subject?.trim() || "");
      setBodyText(template.bodyText);
      updateAudienceSelection(template.audienceSpecJson
        ? inferCommunicationAudienceSelection(template.audienceSpecJson)
        : emptyCommunicationAudienceSelection());
      invalidateAudienceReview();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vorlage konnte nicht übernommen werden");
    } finally {
      setBusy(false);
    }
  }

  function invalidateAudienceReview() {
    setAudiencePreview(null);
    setLargeAudienceConfirmed(false);
    setReviewConfirmed(false);
  }

  function updateAudienceSelection(next: CommunicationAudienceSelection) {
    setAudienceSelection(next);
    const key = (selection: CommunicationAudienceSelection) =>
      communicationAudienceSelectionIsEmpty(selection) ? null : JSON.stringify(buildCommunicationAudienceSpec(selection));
    if (key(next) !== key(audienceSelection)) {
      invalidateAudienceReview();
    }
  }

  async function persistDraft(): Promise<string> {
    if (communicationAudienceSelectionIsEmpty(audienceSelection)) {
      throw new Error("Bitte wählen Sie eine Zielgruppe für den Entwurf.");
    }
    if (requireExplicitAudience && !purpose) throw new Error("Bitte wählen Sie den Zweck der Nachricht.");
    const audienceSpec = buildAudienceSpec();
    if (communicationId) {
      const res = await fetch(`/api/communication/club/${communicationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, bodyText, purpose, emailSenderIdentityId, audienceSpec, attachmentIds: readyAttachmentIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Entwurf konnte nicht gespeichert werden");
      return communicationId;
    }
    const res = await fetch("/api/communication/club", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        purpose,
        emailSenderIdentityId,
        subject,
        bodyText,
        audienceSpec,
        attachmentIds: readyAttachmentIds,
        includePersonalSignature: kind === "MESSAGE" ? useSignature : false,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Entwurf konnte nicht gespeichert werden");
    return data.id as string;
  }

  async function handleSend(publishMode: "draft" | "send" | "schedule") {
    setError(null);
    setBusy(true);
    try {
      if (publishMode !== "draft") {
        if (partnerDraft) throw new Error(PARTNER_DRAFT_NOTICE);
        if (requireExplicitAudience && !purpose) throw new Error("Bitte wählen Sie den Zweck der Nachricht.");
        if (draftOnly) throw new Error("Die Auslieferung ist in dieser Umgebung deaktiviert.");
        if (!audiencePreview) throw new Error("Bitte warten Sie auf die aktuelle Empfängervorschau.");
        if (!bodyText.trim() && readyAttachmentIds.length === 0) {
          throw new Error("Bitte geben Sie eine Nachricht oder mindestens einen Anhang ein.");
        }
        if (hasUnreadyAttachments) {
          throw new Error("Bitte warten Sie, bis alle Anhänge hochgeladen sind.");
        }
        if (communicationAudienceSelectionIsEmpty(audienceSelection)) {
          throw new Error("Bitte wählen Sie mindestens einen Empfänger.");
        }
        if (
          (audienceSelection.wholeOrganisation || (audiencePreview?.effective ?? 0) > 50) &&
          !largeAudienceConfirmed
        ) {
          throw new Error("Bitte bestätigen Sie den Versand an eine große Empfängergruppe.");
        }
        if (!reviewConfirmed) {
          throw new Error("Bitte bestätigen Sie die Zusammenfassung vor dem Senden.");
        }
      }

      if (publishMode === "draft") {
        const id = await persistDraft();
        router.push(`/dashboard/communication/mitteilungen/${id}`);
        router.refresh();
        return;
      }

      if (publishMode === "schedule") {
        const draftId = await persistDraft();
        const schedRes = await fetch(`/api/communication/schedules/${draftId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scheduledAtLocal, timezone: tenantTimezone }),
        });
        const schedData = await schedRes.json();
        if (!schedRes.ok) throw new Error(schedData.error ?? "Planung fehlgeschlagen");
        router.push(`/dashboard/communication/mitteilungen/${draftId}`);
        router.refresh();
        return;
      }

      if (communicationId) {
        await persistDraft();
        const pubRes = await fetch(`/api/communication/club/${communicationId}/publish`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            includePersonalSignature: kind === "MESSAGE" ? useSignature : false,
            emailSenderIdentityId,
          }),
        });
        const pubData = await pubRes.json();
        if (!pubRes.ok) throw new Error(pubData.error ?? "Versand fehlgeschlagen");
        router.push(`/dashboard/communication/mitteilungen/${communicationId}`);
        router.refresh();
        return;
      }

      const res = await fetch("/api/communication/club/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          purpose,
          subject,
          bodyText,
          audienceSpec: buildAudienceSpec(),
          attachmentIds: readyAttachmentIds,
          includePersonalSignature: kind === "MESSAGE" ? useSignature : false,
          emailSenderIdentityId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Versand fehlgeschlagen");
      router.push(`/dashboard/communication/mitteilungen/${data.id}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Aktion fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  const timingSummary = scheduleEnabled
    ? scheduledAtLocal
      ? `${scheduledAtLocal} (${tenantTimezone})`
      : "Bitte Datum und Uhrzeit wählen"
    : "Jetzt senden";

  if (readOnly) {
    return (
      <div className="space-y-4">
        <p className="whitespace-pre-wrap text-sm text-[var(--foreground)]">{bodyText}</p>
      </div>
    );
  }

  return (
    <form
      className="space-y-8"
      onSubmit={(e) => e.preventDefault()}
      aria-label="Nachricht bearbeiten"
    >
      <section aria-labelledby="mitteilung-inhalt-heading" className="space-y-4 min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 md:p-6">
        {sectionHeading("mitteilung-inhalt-heading", "Inhalt")}
        {compatibleTemplates.length > 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface-2)] p-4">
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-[var(--foreground)]">Vorlage (optional)</span>
              <select
                className="min-h-11 min-w-0 w-full max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                aria-label="Vorlage auswählen"
              >
                <option value="">Keine Vorlage</option>
                {compatibleTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!selectedTemplateId || busy}
                onClick={() => void applyTemplate()}
                className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm font-medium hover:bg-[var(--surface-1)]"
              >
                Vorlage übernehmen
              </button>
              <Link
                href="/dashboard/communication/vorlagen"
                className="rounded-lg px-3 py-1.5 text-sm text-[var(--sce-primary)] hover:underline"
              >
                Vorlagen verwalten
              </Link>
            </div>
          </div>
        ) : null}
        <div className="grid gap-4 md:grid-cols-3">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-[var(--foreground)]">Art</span>
            <select
              className="min-h-11 min-w-0 w-full max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
              value={kind}
              disabled={busy}
              onChange={(e) => {
                setKind(e.target.value as typeof kind);
                setSelectedTemplateId("");
                invalidateAudienceReview();
              }}
            >
              <option value="ANNOUNCEMENT">{MITTEILUNG_KIND_LABEL.ANNOUNCEMENT}</option>
              <option value="ALERT">{MITTEILUNG_KIND_LABEL.ALERT}</option>
              <option value="MESSAGE">{MITTEILUNG_KIND_LABEL.MESSAGE}</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-[var(--foreground)]">Zweck</span>
            <select
              className="min-h-11 min-w-0 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
              value={purpose ?? ""}
              disabled={busy}
              onChange={(e) => {
                const next = e.target.value;
                if (!isPublicationPurpose(next)) return;
                setPurpose(next);
                invalidateAudienceReview();
              }}
            >
              <option value="" disabled>Bitte wählen</option>
              <option value="CLUB_INFORMATION">{publicationPurposeLabel.CLUB_INFORMATION}</option>
              <option value="PARTNER_ADVERTISING">{publicationPurposeLabel.PARTNER_ADVERTISING}</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 flex flex-wrap items-center justify-between gap-2 font-medium text-[var(--foreground)]">
              Titel / Betreff
              {personalisationContextRef ? (
                <PersonalisationFieldInsert
                  contextRef={personalisationContextRef}
                  disabled={busy}
                  onInsert={(token) => insertPersonalisationToken(token, "subject")}
                />
              ) : null}
            </span>
            <input
              ref={subjectInputRef}
              className="min-h-11 min-w-0 w-full max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base leading-relaxed sm:text-sm"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setReviewConfirmed(false);
              }}
              placeholder={kind === "ALERT" ? "Pflicht bei Alarm" : "Kurzer Titel für die Mitteilung"}
            />
          </label>
        </div>
        <label className="block text-sm">
          <span className="mb-1 flex flex-wrap items-center justify-between gap-2 font-medium text-[var(--foreground)]">
            Nachricht
            {personalisationContextRef ? (
              <PersonalisationFieldInsert
                contextRef={personalisationContextRef}
                disabled={busy}
                onInsert={(token) => insertPersonalisationToken(token, "body")}
              />
            ) : null}
          </span>
          <textarea
            ref={bodyTextareaRef}
            aria-label="Nachricht"
            className="min-h-[160px] min-w-0 w-full max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base leading-relaxed sm:text-sm"
            value={bodyText}
            onChange={(e) => {
              setBodyText(e.target.value);
              setReviewConfirmed(false);
            }}
          />
        </label>
        <CommunicationAttachmentPicker
          disabled={busy}
          attachments={attachments}
          error={attachmentError}
          onAddFiles={addFiles}
          onRemove={removeAttachment}
        />
        {kind === "MESSAGE" ? (
          <PersonalSignatureComposerField
            checkboxId="mitteilung-use-signature"
            enabled={useSignature}
            onEnabledChange={(enabled) => {
              setUseSignature(enabled);
              setReviewConfirmed(false);
            }}
            signatureBody={signatureBody}
            messageBody={bodyText}
          />
        ) : null}
      </section>

      <section aria-labelledby="mitteilung-empfaenger-heading" className="space-y-4 min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 md:p-6">
        {sectionHeading("mitteilung-empfaenger-heading", "Empfänger")}
        <CommunicationAudienceSelector
          context="ORGANISATION"
          value={audienceSelection}
          onChange={updateAudienceSelection}
          onPreviewChange={setAudiencePreview}
          requireLargeAudienceConfirm={canDeliver}
          largeAudienceConfirmed={largeAudienceConfirmed}
          onLargeAudienceConfirmedChange={(confirmed) => {
            setLargeAudienceConfirmed(confirmed);
            setReviewConfirmed(false);
          }}
          disabled={busy || readOnly}
          previewKind={kind}
          previewPurpose={purpose}
          previewDisabled={previewDisabled}
        />
        {partnerDraft && <p role="status" className="text-sm font-medium">{PARTNER_DRAFT_NOTICE}</p>}
        <p className="text-xs text-[var(--text-2)]">{MITTEILUNG_PREFERENCES_NOTICE}</p>
        <p className="text-xs text-[var(--text-2)]">{MITTEILUNG_SAFEGUARDING_NOTICE}</p>
      </section>

      {!partnerDraft && <section aria-labelledby="mitteilung-kanaele-heading" className="space-y-3 min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 md:p-6">
        {sectionHeading("mitteilung-kanaele-heading", "Kanäle")}
        <ul className="flex flex-wrap gap-2 text-sm">
          {["In-App", "Push", "E-Mail (wenn verfügbar)"].map(channel => (
            <li key={channel} className="rounded-lg bg-[var(--surface-2)] px-3 py-1.5">{channel}</li>
          ))}
        </ul>
        <p className="text-xs text-[var(--text-2)]">
          E-Mail-Versand bereit:{" "}
          {emailReady === null ? "…" : emailReady ? "Ja" : "Nein — Absender prüfen"}
        </p>
        <CommunicationSenderSelector
          value={emailSenderIdentityId}
          onChange={(id) => {
            setEmailSenderIdentityId(id);
            setReviewConfirmed(false);
          }}
          emailChannelEnabled
        />
      </section>}

      {canDeliver && <section aria-labelledby="mitteilung-zeitpunkt-heading" className="min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 md:p-6">
        {sectionHeading("mitteilung-zeitpunkt-heading", "Zeitpunkt")}
        <div className="mt-4">
          <CommunicationScheduleFields
            tenantTimezone={tenantTimezone}
            scheduledAtLocal={scheduledAtLocal}
            onScheduledAtLocalChange={(value) => {
              setScheduledAtLocal(value);
              setReviewConfirmed(false);
            }}
            scheduleEnabled={scheduleEnabled}
            onScheduleEnabledChange={(enabled) => {
              setScheduleEnabled(enabled);
              setReviewConfirmed(false);
            }}
          />
        </div>
      </section>}

      <section
        aria-labelledby="mitteilung-review-heading"
        className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/30 p-4 md:p-6"
      >
        {sectionHeading("mitteilung-review-heading", "Überprüfen")}
        <dl className="grid gap-3 text-sm md:grid-cols-2">
          <div>
            <dt className="text-[var(--text-2)]">Titel</dt>
            <dd className="font-medium">{subject.trim() || "—"}</dd>
          </div>
          <div>
            <dt className="text-[var(--text-2)]">Art</dt>
            <dd>{MITTEILUNG_KIND_LABEL[kind]}</dd>
          </div>
          <div>
            <dt className="text-[var(--text-2)]">Zweck</dt>
            <dd>{purpose ? publicationPurposeLabel[purpose] : "—"}</dd>
          </div>
          <div className="md:col-span-2">
            <dt className="text-[var(--text-2)]">Nachricht</dt>
            <dd className="whitespace-pre-wrap">
              {kind === "MESSAGE"
                ? previewMessageWithPersonalSignature(
                    bodyText,
                    useSignature ? signatureBody : null,
                  ).combined.trim() || "—"
                : bodyText.trim() || "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-2)]">Empfänger</dt>
            <dd>{audienceSummaryLabel}</dd>
          </div>
          <div>
            <dt className="text-[var(--text-2)]">Zielpersonen (Vorschau)</dt>
            <dd>
              {audiencePreview
                ? `${audiencePreview.effective} Personen (In-App)`
                : "Keine aktuelle Vorschau"}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-2)]">Kanäle</dt>
            <dd>{partnerDraft ? "Gesperrt" : "In-App, Push, E-Mail (wenn bereit)"}</dd>
          </div>
          <div>
            <dt className="text-[var(--text-2)]">Absender (E-Mail)</dt>
            <dd>{emailSenderIdentityId ? "Ausgewählter Vereinsabsender" : "Standard / SportClubEvo-Fallback"}</dd>
          </div>
          <div>
            <dt className="text-[var(--text-2)]">Zeitpunkt</dt>
            <dd>{canDeliver ? timingSummary : "Entwurf"}</dd>
          </div>
        </dl>
        {canDeliver && <p className="text-xs text-[var(--text-2)]">{MITTEILUNG_PUBLISH_NOTICE}</p>}
        {personalisationContextRef && !previewDisabled ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[var(--foreground)]">Personalisierungsvorschau</h3>
            <PersonalisationComposerPreview
              subject={subject}
              bodyText={bodyText}
              contextRef={personalisationContextRef}
              audienceSelection={audienceSelection}
              audienceContext="ORGANISATION"
              previewKind={kind}
              communicationKind={kind}
              purpose={purpose}
            />
          </div>
        ) : null}
        {canDeliver && <label className="flex min-h-11 items-center gap-2 text-sm">
          <NativeSwitch
            checked={reviewConfirmed}
            disabled={!audiencePreview}
            onChange={(e) => setReviewConfirmed(e.target.checked)}
          />
          <span>Ich habe Inhalt, Empfänger, Kanäle und Zeitpunkt geprüft.</span>
        </label>}
        {draftOnly && !partnerDraft && <p className="text-sm font-medium">Auslieferung deaktiviert. Vorschau und Entwurf bleiben verfügbar.</p>}
      </section>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap [&>button]:min-h-11 [&>button]:whitespace-normal">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSend("draft")}
          className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium"
        >
          Entwurf speichern
        </button>
        {canDeliver && (scheduleEnabled ? (
          <button
            type="button"
            disabled={busy || !scheduledAtLocal || !audiencePreview}
            onClick={() => void handleSend("schedule")}
            className="rounded-lg bg-[var(--sce-primary)] px-4 py-2 text-sm font-semibold text-white"
          >
            Mitteilung planen
          </button>
        ) : (
          <button
            type="button"
            disabled={busy || !audiencePreview}
            onClick={() => void handleSend("send")}
            className="rounded-lg bg-[var(--sce-primary)] px-4 py-2 text-sm font-semibold text-white"
          >
            Mitteilung senden
          </button>
        ))}
      </div>
    </form>
  );
}
