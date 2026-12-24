"use client";

import { useState } from "react";
import { Copy, Check } from "lucide-react";

export default function DevelopmentTicket({ reference, kind, testId }: {
  reference?: string | null;
  kind?: string;
  testId?: string;
}) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    if (!reference) return;
    try {
      await navigator.clipboard.writeText(reference);
      setFeedback("Kopiert");
    } catch {
      setFeedback("Bitte Nummer manuell kopieren");
    }
    window.setTimeout(() => setFeedback(""), 2200);
  }
  return <span className="inline-flex flex-wrap items-center gap-2" data-testid={testId}>
    {kind}
    {reference && <button type="button" onClick={copy}
      className="inline-flex min-h-8 items-center gap-1 font-mono text-xs font-medium normal-case tracking-normal text-[var(--text-2)] hover:text-[var(--sce-primary)] hover:underline"
      aria-label={reference + " kopieren"} title={feedback || "Ticketnummer kopieren"}>
      {reference}{feedback === "Kopiert" ? <Check size={13}/> : <Copy size={13}/>}
    </button>}
    {kind && <a href="#record-summary" className="inline-flex min-h-10 items-center text-xs font-medium normal-case tracking-normal text-[var(--sce-primary)] hover:underline lg:hidden">Zusammenfassung ↓</a>}
    <span role="status" className={feedback.startsWith("Bitte") ? "text-xs" : "sr-only"}>{feedback}</span>
  </span>;
}
