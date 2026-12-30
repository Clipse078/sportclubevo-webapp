"use client";
import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";

type DownloadResult = { ok: false } | { ok: true; csv: string; filename: string };
export function InventoryReportDownload({ load, disabled }: { load: () => Promise<DownloadResult>; disabled?: boolean }) {
  const [pending, setPending] = useState(false);
  const active = useRef(true);
  const inFlight = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const [message, setMessage] = useState("");
  async function download() {
    if (inFlight.current || disabled) return;
    inFlight.current = true;
    setPending(true);
    setMessage("");
      try {
        const result = await load();
        if (!active.current) return;
        if (!result.ok) { setMessage("Kein vollständiger Export verfügbar. Ansicht aktualisieren."); return; }
        const href = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = href;
        link.download = result.filename;
        document.body.appendChild(link);
        try { link.click(); } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(href), 1000); }
        setMessage("CSV-Download vorbereitet.");
      } catch { if (active.current) setMessage("Download nicht möglich. Bitte Berechtigungen und Bestand prüfen."); }
      finally { inFlight.current = false; if (active.current) setPending(false); }
  }
  return <div className="min-w-0">
    <button type="button" disabled={disabled || pending} aria-busy={pending} onClick={download} className="fca-button-secondary min-h-11 gap-2">
      <Download size={17} aria-hidden/>{pending ? "Export wird erstellt …" : "CSV exportieren"}
    </button>
    {message && <p className="mt-1 text-xs" role="status">{message}</p>}
  </div>;
}
