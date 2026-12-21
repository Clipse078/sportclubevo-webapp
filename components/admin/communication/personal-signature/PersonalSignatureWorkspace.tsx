"use client";

import { useCallback, useMemo, useState } from "react";
import { MAX_PERSONAL_SIGNATURE_LENGTH } from "@/lib/communication/personal-signature/personal-signature-constants";
import { previewMessageWithPersonalSignature } from "@/lib/communication/personal-signature/personal-signature-compose";
import type { PersonalSignatureContent } from "@/lib/communication/personal-signature/signature-content-types";
import {
  emptyPersonalSignatureContent,
  signatureContentToPlainText,
} from "@/lib/communication/personal-signature/signature-content";
import { PersonalSignatureEditor } from "@/components/admin/communication/personal-signature/PersonalSignatureEditor";
import { SwitchToggle } from "@/components/ui/SwitchToggle";

type Preference = {
  bodyText: string | null;
  contentJson?: PersonalSignatureContent | null;
  useByDefault: boolean;
  hasStoredPreference: boolean;
};

type Props = {
  initialPreference: Preference;
};

export default function PersonalSignatureWorkspace({ initialPreference }: Props) {
  const [contentJson, setContentJson] = useState<PersonalSignatureContent>(
    initialPreference.contentJson ?? emptyPersonalSignatureContent(),
  );
  const [useByDefault, setUseByDefault] = useState(initialPreference.useByDefault);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editorPending, setEditorPending] = useState(false);
  const [busy, setBusy] = useState(false);

  const bodyText = useMemo(() => signatureContentToPlainText(contentJson), [contentJson]);

  const preview = useMemo(
    () =>
      previewMessageWithPersonalSignature("Ihre Nachricht erscheint hier.", bodyText.trim() || null, {
        contentJson: bodyText.trim() ? contentJson : null,
      }),
    [bodyText, contentJson],
  );

  const save = useCallback(async () => {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const res = await fetch("/api/communication/personal-signature", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentJson, useByDefault }),
      });
      const data = (await res.json()) as { message?: string; error?: string; code?: string };
      if (!res.ok) {
        setError(data.message ?? data.error ?? "Speichern fehlgeschlagen.");
        return;
      }
      setStatus("Signatur gespeichert.");
    } catch {
      setError("Speichern fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }, [contentJson, useByDefault]);

  const remove = useCallback(async () => {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const res = await fetch("/api/communication/personal-signature", { method: "DELETE" });
      if (!res.ok) {
        setError("Signatur konnte nicht entfernt werden.");
        return;
      }
      setContentJson(emptyPersonalSignatureContent());
      setUseByDefault(true);
      setStatus("Signatur entfernt.");
    } catch {
      setError("Signatur konnte nicht entfernt werden.");
    } finally {
      setBusy(false);
    }
  }, []);

  const length = bodyText.length;
  const lengthInvalid = length > MAX_PERSONAL_SIGNATURE_LENGTH;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <p className="text-sm text-[var(--text-2)]">
        Lege fest, welche Signatur bei deinen Kommunikationsnachrichten verwendet werden soll.
        Die Signatur gehört dir persönlich und ändert nicht den Vereins-E-Mail-Absender.
      </p>

      <div className="space-y-2">
        <label htmlFor="personal-signature-body" className="block text-sm font-medium">
          Signatur
        </label>
        <PersonalSignatureEditor
          inputId="personal-signature-body"
          value={contentJson}
          onChange={(value) => { setContentJson(value); setStatus(null); }}
          onPending={setEditorPending}
          disabled={busy}
        />
        <p
          id="personal-signature-length"
          className={`text-xs ${lengthInvalid ? "text-red-600" : "text-[var(--text-2)]"}`}
        >
          {length} / {MAX_PERSONAL_SIGNATURE_LENGTH} Zeichen (Text)
        </p>
      </div>

      <SwitchToggle
        id="personal-signature-use-by-default"
        label="Signatur standardmässig verwenden"
        checked={useByDefault}
        onChange={(enabled) => { setUseByDefault(enabled); setStatus(null); }}
        disabled={busy}
      />

      <section
        aria-labelledby="personal-signature-preview-heading"
        className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/40 p-4"
      >
        <h2 id="personal-signature-preview-heading" className="text-sm font-semibold">
          Vorschau
        </h2>
        <p className="mt-3 whitespace-pre-wrap text-sm text-[var(--foreground)]">{preview.message}</p>
        {preview.signatureHtml ? (
          <>
            <p className="mt-3 text-xs text-[var(--text-2)]" aria-hidden>
              —
            </p>
            <div
              className="mt-1 text-sm text-[var(--foreground)]"
              dangerouslySetInnerHTML={{ __html: preview.signatureHtml }}
            />
          </>
        ) : preview.signature ? (
          <>
            <p className="mt-3 text-xs text-[var(--text-2)]" aria-hidden>
              —
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere] text-[var(--foreground)]">{preview.signature}</p>
          </>
        ) : (
          <p className="mt-3 text-sm text-[var(--text-2)]">Noch keine Signatur hinterlegt.</p>
        )}
      </section>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <p className="text-sm text-green-700" role="status">
          {status}
        </p>
      ) : null}

      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap [&>button]:min-h-11 [&>button]:whitespace-normal">
        <button
          type="button"
          disabled={busy || editorPending || lengthInvalid}
          onClick={() => void save()}
          className="rounded-lg bg-[var(--sce-primary)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy ? "Speichern …" : "Speichern"}
        </button>
        <button
          type="button"
          disabled={busy || editorPending}
          onClick={() => void remove()}
          className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-medium"
        >
          Signatur entfernen
        </button>
      </div>
    </div>
  );
}
