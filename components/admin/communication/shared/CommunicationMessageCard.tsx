import { cn } from "@/lib/cn";
import type { SceStatusTone } from "@/lib/design-system/status-tone";
import { formatMessageTimestamp } from "@/lib/communication/inbox/inbox-display";
import type { InboxConversationMessage } from "@/components/admin/communication/inbox/inbox-workspace-types";
import { CommunicationAttachmentList } from "@/components/admin/communication/attachments/CommunicationAttachmentList";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";

/** Same message rendering for the central inbox and every authorized contextual read view. */
export function CommunicationMessageCard({ message, recordDelivery = false, recordContext = false }: { message: InboxConversationMessage; recordDelivery?: boolean; recordContext?: boolean }) {
  const outbound = message.direction === "OUTBOUND";
  // Keep all original text accessible. Fold only a trailing quoted block,
  // never unquoted lines or answers inserted between paragraphs.
  const body = message.bodyText ?? "";
  const lines = recordContext && !outbound && !message.bodyHtmlSanitized ? body.split("\n") : [];
  const quoteStart = lines.findIndex(line => line.startsWith(">"));
  let quoteEnd = quoteStart;
  while (quoteEnd >= 0 && quoteEnd < lines.length && (lines[quoteEnd].startsWith(">") || !lines[quoteEnd].trim())) quoteEnd++;
  let headerEnd = quoteStart;
  while (headerEnd > 0 && !lines[headerEnd-1].trim()) headerEnd--;
  const attribution = headerEnd > 0 && /(?:wrote|schrieb|a écrit|ha scritto)\s*:\s*$/i.test(lines[headerEnd-1])
    ? lines.slice(Math.max(0,headerEnd-3),headerEnd).findIndex(line=>/^(On |Am |Le |Il )/.test(line)) : -1;
  const start = attribution < 0 ? quoteStart : Math.max(0,headerEnd-3)+attribution;
  const fold = start > 0 && quoteEnd-quoteStart >= 3 && lines.slice(0,start).join("").trim().length > 0 &&
    !lines.slice(quoteEnd).some(line=>line.startsWith(">"));
  const timestamp = message.sentAt ?? message.receivedAt ?? message.createdAt;
  // Native attempts stay QUEUED after an ambiguous provider response.
  // Never imply an automatic retry or encourage a second submission.
  const outboundStatus = recordDelivery && message.status === "QUEUED"
    ? "Versand unbestätigt · Bitte nicht erneut senden"
    : ({DRAFT:"Entwurf",QUEUED:"In Warteschlange",SENDING:"Wird gesendet",SENT:"Versendet",DELIVERED:"Zugestellt",FAILED:"Versand fehlgeschlagen"} as Record<string,string>)[message.status];
  const outboundTone: SceStatusTone | undefined = ({
    DRAFT: "neutral", QUEUED: "waiting", SENDING: "progress",
    SENT: "waiting", DELIVERED: "success", FAILED: "danger",
  } as Record<string, SceStatusTone>)[message.status];
  return (
    <article
      className={cn(
        "min-w-0 rounded-xl border px-3 py-3 text-sm [overflow-wrap:anywhere]",
        recordContext ? (outbound ? "border-[#ebd7c5] bg-[#fff6ed]" : "border-[#cfdfef] bg-[#eff6fe]") : outbound ? "sm:ml-4 border-[var(--sce-primary)]/25 bg-[var(--surface-2)]/80" : "sm:mr-4 border-[var(--border)] bg-[var(--surface)]",
      )}
      aria-label={outbound ? "Ausgehende Nachricht" : "Eingehende Nachricht"}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className={cn("inline-flex shrink-0 items-center justify-center rounded-lg p-2",recordContext ? (outbound ? "bg-[#ffe5cf] text-[#914011]" : "bg-[#d9ebff] text-[#174b8d]") : "sce-premium-icon-tile")} aria-hidden="true">
          {outbound ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownLeft className="h-4 w-4" />}
        </span>
        <div className="min-w-0 flex-1 basis-32">
          <p className="font-medium text-[var(--foreground)]">{recordContext && (message.fromDisplayName?.trim() || message.fromAddress) ? message.fromDisplayName?.trim() || message.fromAddress : <>{outbound ? "Ausgehend" : "Eingehend"}{message.fromDisplayName?.trim() ? ` · ${message.fromDisplayName.trim()}` : ""}</>}{recordContext && <span className={cn("ms-2 inline-flex rounded-full px-2 py-0.5 text-xs font-medium",outbound ? "bg-[#ffe5cf] text-[#914011]" : "bg-[#d9ebff] text-[#174b8d]")}>{outbound ? "Ausgehend" : "Eingehend"}</span>}</p>
          {message.fromAddress && (!recordContext || message.fromDisplayName?.trim()) && <p className="text-xs text-[var(--text-2)]">{message.fromAddress}</p>}
        </div>
        {timestamp && <time className="text-xs text-[var(--text-2)]" dateTime={timestamp} title={timestamp}>{formatMessageTimestamp(timestamp)}</time>}
      </div>
      {message.toAddresses?.length ? <p className="mt-2 text-xs text-[var(--text-2)]">An: {message.toAddresses.join(", ")}</p> : null}
      {message.subject?.trim() ? <p className="mt-1 font-medium text-[var(--foreground)]">{message.subject.trim()}</p> : null}
      {recordContext && !outbound && message.status==="RECEIVED" && <span data-sce-status-tone="success" className="mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-medium">Antwort erhalten</span>}
      {outbound && outboundStatus ? <p className="mt-1 text-xs font-medium"><span data-sce-status-tone={outboundTone} className="inline-block max-w-full rounded-lg px-2 py-0.5">{outboundStatus}{message.status === "SENT" ? " · Keine Zustellbestätigung" : ""}</span></p> : null}
      {message.bodyHtmlSanitized ? (
        <div className="prose prose-sm mt-2 min-w-0 max-w-none text-[var(--foreground)] [overflow-wrap:anywhere] [&_img]:max-w-full [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_pre]:max-w-full [&_pre]:overflow-x-auto"
          dangerouslySetInnerHTML={{ __html: message.bodyHtmlSanitized }} />
      ) : (
        fold ? <div className="mt-2 whitespace-pre-wrap text-[var(--foreground)]">
          {lines.slice(0,start).join("\n").trimEnd()}
          <details className="my-2 text-sm text-[var(--text-2)]">
            <summary className="cursor-pointer py-2 font-medium">Zitierten Verlauf anzeigen</summary>
            {lines.slice(start,quoteEnd).join("\n")}
          </details>
          {lines.slice(quoteEnd).join("\n")}
        </div> : <p className="mt-2 whitespace-pre-wrap text-[var(--foreground)]">{message.bodyText}</p>
      )}
      {message.deliveryError ? <p className="mt-2 text-xs text-red-600">{message.deliveryError}</p> : null}
      {message.attachments?.length ? <CommunicationAttachmentList attachments={message.attachments} /> : null}
    </article>
  );
}
