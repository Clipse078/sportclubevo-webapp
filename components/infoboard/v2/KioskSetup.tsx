"use client";

import { useState } from "react";
import Image from "next/image";
import type { InboardRow } from "@/lib/infoboard/types";

export function KioskSetup({ scheduleCount, board, matches, url, onActivated, onReview }: {
  scheduleCount?: number | null;
  board: InboardRow;
  matches: boolean;
  url: string;
  onActivated: (board: InboardRow) => void;
  onReview: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  async function activate() {
    if (!confirmed || busy || !matches || board.status !== "DRAFT") return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/infoboards/" + board.id, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE" }),
      });
      const result = await response.json();
      if (!response.ok || result.board?.id !== board.id || result.board.status !== "ACTIVE") {
        setError(result.error || "Aktivierung nicht bestätigt. Bitte prüfe die Übersicht.");
        return;
      }
      onActivated(result.board);
    } catch {
      setError("Verbindung unterbrochen. Prüfe den Status in der Übersicht.");
    } finally {
      setBusy(false);
    }
  }

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const QRCode = (await import("qrcode")).default;
      setCode(await QRCode.toDataURL(url, { width: 320, margin: 4 }));
    } catch {
      setError("QR-Code nicht verfügbar. Öffne die Kiosk-URL direkt.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-[var(--border)] p-5 text-sm">
      {!matches ? (
        <p>Die Kiosk-Adresse für deinen Verein konnte hier nicht bestätigt werden. Öffne die Vereinsdomain oder prüfe die Zuordnung mit der Administration.</p>
      ) : board.status === "DRAFT" ? (
        <>
          <h3 className="font-semibold">Vor der Freigabe</h3>
          <p>Dein Entwurf ist privat. Prüfe das Layout vor der Freigabe.</p>
          {board.templateType === "TAGESUEBERSICHT" && <p role="status">
            {scheduleCount == null ? "Terminprüfung nicht verfügbar. Prüfe die Vereinsplanung." :
              scheduleCount === 0 ? "Aktuell keine sichtbaren Termine. Prüfe in der Planung die Zeiten und die Freigabe für das Infoboard." :
              `Beim Öffnen im Tagesplan sichtbar · ${scheduleCount} ${scheduleCount === 1 ? "Termin" : "Termine"}`}
          </p>}
          <button className="fca-button-secondary" onClick={onReview}>Layout prüfen</button>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} />
            Diese Anzeige darf über die Kiosk-URL öffentlich sichtbar sein.
          </label>
          <button className="fca-button-primary" disabled={!confirmed || busy} onClick={activate}>Anzeige aktivieren</button>
        </>
      ) : board.status === "ACTIVE" ? (
        <>
          <h3 className="font-semibold">Anzeige am Gerät testen</h3>
          <p>Scanne den Code mit dem Smartphone und vergleiche Vereinsname und Tagesplan. Für den TV verwendest du die Kiosk-URL unten.</p>
          {code ? <Image unoptimized src={code} alt="QR-Code zur öffentlichen Anzeige" width={200} height={200} /> :
            <button className="fca-button-secondary" disabled={busy} onClick={generate}>QR-Code anzeigen</button>}
        </>
      ) : <p>Diese Anzeige ist deaktiviert. Du kannst sie in der Übersicht wieder aktivieren.</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
