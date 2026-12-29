"use client";

import { Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { StockReportResult } from "./stock-report";

export function StockReportDownload({ exportAction, label = "Gesamtbestand exportieren (CSV)" }: {
  exportAction: () => Promise<StockReportResult>; label?: string;
}) {
  const active = useRef(true);
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);

  async function download() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setStatus(null);
    try {
      const result = await exportAction();
      if (!active.current) return;
      if (!result.ok) {
        setStatus({ error: true, text: result.reason === "limit"
          ? "Der Bestand überschreitet die Exportgrenze. Es wurden keine Teilzahlen exportiert."
          : "Der Bestand enthält widersprüchliche Angaben. Bitte den Artikelbestand prüfen." });
        return;
      }
      const revoke = URL.revokeObjectURL.bind(URL);
      const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      try { anchor.click(); }
      finally { anchor.remove(); setTimeout(() => revoke(url), 1000); }
      setStatus({ error: false, text: result.count === 0
        ? "Keine Artikel vorhanden. Leere CSV-Datei bereitgestellt."
        : result.count === 1 ? "CSV-Datei mit 1 Artikel bereitgestellt."
        : "CSV-Datei mit " + result.count + " Artikeln bereitgestellt." });
    } catch {
      if (active.current) setStatus({ error: true, text: "Export nicht verfügbar. Bitte erneut versuchen." });
    } finally {
      inFlight.current = false;
      if (active.current) setPending(false);
    }
  }

  return <div className="flex min-w-0 flex-wrap items-center gap-2">
    <button type="button" className="fca-button-secondary min-h-11 inline-flex items-center gap-2" disabled={pending}
      aria-busy={pending} onClick={download}>
      <Download size={17} aria-hidden/>{pending ? "Export wird erstellt…" : label}
    </button>
    {status && <p role={status.error ? "alert" : "status"} className="min-w-0 text-sm [overflow-wrap:anywhere]">{status.text}</p>}
  </div>;
}
