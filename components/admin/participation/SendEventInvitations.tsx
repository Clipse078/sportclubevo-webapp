"use client";

import { useState } from "react";
import { Mail } from "lucide-react";

type Preview = { count: number; skipped: number; alreadySent: number; version: string };

export function SendEventInvitations({ resourceKey }: { resourceKey: string }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const meeting = resourceKey.startsWith("meeting:");

  async function run(plan?: Preview) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/dashboard/event-invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resourceKey, action: plan ? "send" : "preview", version: plan?.version }),
      });
      if (!response.ok) {
        setPreview(null);
        setMessage(response.status === 409 ? "Die Auswahl hat sich geändert. Bitte erneut prüfen."
          : response.status === 403 ? "Keine Berechtigung zum Einladen."
          : response.status !== 404 ? "Anfrage fehlgeschlagen. Bitte erneut prüfen."
          : "Einladungen sind nur für freigegebene, bevorstehende Termine verfügbar.");
        return;
      }
      const data = await response.json();
      if (plan) {
        setPreview(null);
        setMessage(`Versand angenommen: ${data.sent} · Bereits versendet: ${data.alreadySent} · Übersprungen: ${data.skipped} · Fehler: ${data.failed}`);
      } else {
        setPreview(data);
      }
    } catch {
      setPreview(null);
      setMessage("Versandstatus unbekannt. Bitte erneut prüfen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={meeting && !preview ? "flex flex-wrap items-center justify-between gap-2 text-sm" : "my-3 space-y-2 text-sm"} aria-busy={busy}>
      {meeting && !preview && !message && (
        <p className="text-sm text-[var(--text-2)]">
          E-Mails werden erst nach deiner Bestätigung versendet.
        </p>
      )}
      {!preview ? (
        <button type="button" disabled={busy} onClick={() => run()}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 font-semibold hover:bg-[var(--sce-sand)]">
          <Mail aria-hidden size={16} />{busy ? "Bitte warten …" : "Einladungen senden"}
        </button>
      ) : (
        <div className="space-y-2 rounded-xl bg-[var(--sce-sand)] p-4">
          <p className="font-semibold">{meeting ? "Teilnehmende mit Status «Eingeladen»" : "Teilnahmegruppe ohne Rückmeldung"}</p>
          <p>{preview.count} mögliche Empfänger · {preview.alreadySent} bereits versendet · {preview.skipped} übersprungen</p>
          <p>Nur aktive SCE-Konten mit Zugriff erhalten eine persönliche E-Mail. {meeting ? "" : "Bei Junioren können auch berechtigte Eltern die Einladung erhalten."}</p>
          <div className="flex flex-wrap gap-2">
            {preview.count > 0 && <button type="button" disabled={busy} onClick={() => run(preview)}
              className="min-h-10 rounded-xl bg-[var(--sce-primary)] px-4 font-semibold text-white">
              {busy ? "Wird versendet …" : "Jetzt per E-Mail einladen"}
            </button>}
            <button type="button" disabled={busy} onClick={() => setPreview(null)} className="min-h-10 px-3">Schliessen</button>
          </div>
        </div>
      )}
      <p role="status" className="empty:hidden">{message}</p>
    </div>
  );
}
