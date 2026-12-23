import Link from "next/link";
import { Mail, Paperclip } from "lucide-react";
import { CommunicationContentSurface } from "@/components/admin/communication/shared/CommunicationContentSurface";
import { CommunicationMessageCard } from "@/components/admin/communication/shared/CommunicationMessageCard";
import { formatMessageTimestamp, INBOX_CONVERSATION_STATUS_LABEL } from "@/lib/communication/inbox/inbox-display";
import type { InboxConversationMessage } from "@/components/admin/communication/inbox/inbox-workspace-types";

export type ContextEmailHistoryItem = {
  id: string; subject: string | null; status: string; lastMessageAt: string;
  mailboxOrganization: string;
  latestMessage: { direction: string; fromAddress: string | null; fromDisplayName: string | null; attachmentCount: number } | null;
};
export type ContextEmailThread = { id: string; subject: string | null; status: string; messages: InboxConversationMessage[]; beforeMessageId: string | null };
export type ContextEmailHistoryPanelProps = {
  baseHref: string;
  /** Context-specific authorization is completed on the server before rendering. */
  state: "ready" | "denied" | "unavailable";
  items?: ContextEmailHistoryItem[];
  nextCursor?: string | null;
  thread?: ContextEmailThread | null;
  threadUnavailable?: boolean;
  historyCursor?: string;
  messageCursor?: string;
};
const actionClass = "inline-flex min-h-11 min-w-0 items-center rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm font-medium text-[var(--foreground)] [overflow-wrap:anywhere] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]";
export function contextEmailHistoryHref(baseHref: string, values: Record<string, string | null | undefined> = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
  return baseHref + (params.size ? "?" + params.toString() : "") + "#context-email-history";
}

/** A real context-bound read workspace using the canonical inbox DTO and message card. */
export function ContextEmailHistoryPanel({
  baseHref, state, items = [], nextCursor, thread, threadUnavailable, historyCursor, messageCursor,
}: ContextEmailHistoryPanelProps) {
  const listHref = contextEmailHistoryHref(baseHref, { communicationCursor: historyCursor });
  return (
    <section id="context-email-history" aria-labelledby="context-email-history-heading" className="scroll-mt-24 min-w-0">
      <CommunicationContentSurface padded={false} className="overflow-hidden rounded-xl">
        <header className="sce-premium-section-header flex min-w-0 flex-wrap items-center gap-3 px-4 py-3">
          <Mail className="h-5 w-5 shrink-0 text-[var(--sce-primary)]" aria-hidden />
          <div className="min-w-0 flex-1 basis-40">
            <h2 id="context-email-history-heading" className="font-semibold text-[var(--foreground)]">Kommunikation</h2>
            <p className="text-xs text-[var(--text-2)]">Verknüpfte E-Mails · Kommunikationscenter</p>
          </div>
          {state === "ready" && <Link className={actionClass} href="/dashboard/communication/inbox">Kommunikationscenter öffnen</Link>}
        </header>
        <div className="min-w-0 space-y-3 p-4">
          {state === "denied" ? <p className="text-sm text-[var(--text-2)]">Für den E-Mail-Verlauf ist zusätzlich Zugriff auf das Kommunikationscenter erforderlich.</p>
            : state === "unavailable" ? <div role="status" className="space-y-2"><p className="text-sm">Der E-Mail-Verlauf konnte nicht geladen werden.</p><Link className={actionClass} href={listHref}>Erneut laden</Link></div>
            : thread ? <>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Link className={actionClass} href={listHref}>Zurück zum Verlauf</Link>
                <h3 className="min-w-0 flex-1 basis-40 font-semibold [overflow-wrap:anywhere]">{thread.subject || "(Kein Betreff)"}</h3>
                <span className="text-xs text-[var(--text-2)]">{INBOX_CONVERSATION_STATUS_LABEL[thread.status] ?? thread.status}</span>
              </div>
              {messageCursor && <Link className={actionClass} href={contextEmailHistoryHref(baseHref,{ communicationCursor: historyCursor, communicationThread: thread.id })}>Neueste Nachrichten</Link>}
              {thread.beforeMessageId && <Link className={actionClass} href={contextEmailHistoryHref(baseHref,{ communicationCursor: historyCursor, communicationThread: thread.id, communicationBefore: thread.beforeMessageId })}>Ältere Nachrichten</Link>}
              {thread.messages.length ? thread.messages.map(message => <CommunicationMessageCard key={message.id} message={message} />) : <p className="text-sm text-[var(--text-2)]">Keine Nachrichten im verknüpften Postfach.</p>}
            </> : <>
              {threadUnavailable && <p className="text-sm text-[var(--text-2)]" role="status">Diese Konversation ist nicht verfügbar.</p>}
              {items.length ? <ul className="divide-y divide-[var(--border)]" aria-label="Verknüpfte Konversationen">
                {items.map(item => <li key={item.id} className="min-w-0">
                  <Link href={contextEmailHistoryHref(baseHref,{ communicationCursor: historyCursor, communicationThread:item.id })} className="flex min-h-11 min-w-0 flex-wrap items-start gap-x-3 gap-y-1 rounded-lg px-2 py-3 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
                    <div className="min-w-0 flex-1 basis-36 [overflow-wrap:anywhere]">
                      <p className="font-medium text-[var(--foreground)]">{item.subject || "(Kein Betreff)"}</p>
                      {item.latestMessage && <p className="text-xs text-[var(--text-2)]">{item.latestMessage.direction === "OUTBOUND" ? "Ausgehend" : "Eingehend"}{item.latestMessage.fromAddress ? ` · ${item.latestMessage.fromAddress}` : ""}</p>}
                    </div>
                    <div className="min-w-0 max-w-full text-xs text-[var(--text-2)] [overflow-wrap:anywhere]">
                      <time dateTime={item.lastMessageAt}>{formatMessageTimestamp(item.lastMessageAt)}</time>
                      <p>{INBOX_CONVERSATION_STATUS_LABEL[item.status] ?? item.status}{item.mailboxOrganization === "ARCHIVED" ? " · Archiviert" : ""}</p>
                      {!!item.latestMessage?.attachmentCount && <p className="flex items-center gap-1"><Paperclip className="h-3.5 w-3.5" aria-hidden />{item.latestMessage.attachmentCount} Anhänge</p>}
                    </div>
                  </Link>
                </li>)}
              </ul> : <p className="text-sm text-[var(--text-2)]">Keine verknüpften E-Mails auf dieser Seite.</p>}
              <div className="flex flex-wrap gap-2">
                {historyCursor && <Link className={actionClass} href={contextEmailHistoryHref(baseHref)}>Neueste Konversationen</Link>}
                {nextCursor && <Link className={actionClass} href={contextEmailHistoryHref(baseHref,{ communicationCursor: nextCursor })}>Weitere Konversationen</Link>}
              </div>
            </>}
          {state === "ready" && <p className="text-xs text-[var(--text-2)] border-t border-[var(--border)] pt-3">Lesemodus. Versand aus diesem Profil ist noch nicht freigeschaltet.</p>}
        </div>
      </CommunicationContentSurface>
    </section>
  );
}
