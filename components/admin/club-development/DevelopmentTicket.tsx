"use client";

import { useState } from "react";
import { Copy, Check, Flag, Target, Square } from "lucide-react";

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
  const hierarchy = kind === "Strategie" ? { Icon: Flag, ink: "#82330e", fill: "#f9ebe3" } :
    kind === "Ziel" ? { Icon: Target, ink: "#176783", fill: "#e6f3f7" } :
    kind === "Aufgabe" ? { Icon: Square, ink: "#4f5d72", fill: "#edf1f5" } : null;
  return <span className="inline-flex flex-wrap items-center gap-2" data-testid={testId}>
    {hierarchy ? <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold normal-case tracking-normal"
      style={{color:hierarchy.ink,backgroundColor:hierarchy.fill}}>
      <hierarchy.Icon size={14} data-icon-tone="inherit" aria-hidden/>{kind}
    </span> : kind}
    {reference && <button type="button" onClick={copy}
      className="inline-flex min-h-8 items-center gap-1 font-mono text-xs font-medium normal-case tracking-normal text-[var(--text-2)] hover:text-[var(--sce-primary)] hover:underline"
      aria-label={reference + " kopieren"} title={feedback || "Ticketnummer kopieren"}>
      {reference}{feedback === "Kopiert" ? <Check size={13}/> : <Copy size={13}/>}
    </button>}
    {kind && <a href="#record-summary" className="inline-flex min-h-10 items-center text-xs font-medium normal-case tracking-normal text-[var(--sce-primary)] hover:underline lg:hidden">Zusammenfassung ↓</a>}
    <span role="status" className={feedback.startsWith("Bitte") ? "text-xs" : "sr-only"}>{feedback}</span>
  </span>;
}
