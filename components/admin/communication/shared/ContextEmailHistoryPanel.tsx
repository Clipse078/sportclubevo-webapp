import Link from "next/link";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { containsReplyRoute } from "@/lib/communication/record-route-privacy";
import { RecordTimelineView, type CheckRecordMessages } from "./RecordTimelineView";
import { RecordAccessBoundary, RecordReplyDraftButton } from "@/components/admin/communication/shared/RecordMessageComposer";
import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Paperclip, LockKeyhole } from "lucide-react";
import { CommunicationContentSurface } from "@/components/admin/communication/shared/CommunicationContentSurface";
import { CommunicationMessageCard } from "@/components/admin/communication/shared/CommunicationMessageCard";
import { formatMessageTimestamp, INBOX_CONVERSATION_STATUS_LABEL } from "@/lib/communication/inbox/inbox-display";
import type { InboxConversationMessage } from "@/components/admin/communication/inbox/inbox-workspace-types";

export type ContextEmailHistoryItem = {
  id: string; subject: string | null; status: string; lastMessageAt: string;
  mailboxOrganization: string;
  latestMessage: { direction: string; fromAddress: string | null; fromDisplayName: string | null; toAddresses: string[] | null; status: string; attachmentCount: number } | null;
};
export type ContextEmailThread = { id: string; subject: string | null; status: string; messages: InboxConversationMessage[]; beforeMessageId: string | null };
export type ContextEmailHistoryPanelProps = {
  baseHref: string;
  contextLabel?: string;
  /** Context-specific authorization is completed on the server before rendering. */
  state: "ready" | "denied" | "unavailable";
  items?: ContextEmailHistoryItem[];
  nextCursor?: string | null;
  thread?: ContextEmailThread | null;
  threadUnavailable?: boolean;
  historyCursor?: string;
  messageCursor?: string;
  /** Undefined for legacy-only call sites; null indicates a recoverable read failure. */
  recordHistory?: { messages: InboxConversationMessage[]; beforeMessageId: string | null; invalidCursor: boolean } | null;
  recordCursor?: string;
  checkMessages?: CheckRecordMessages;
  legacyUnavailable?: boolean;
  composer?: (timeline: ReactNode) => ReactNode;
};
const statusClass = "inline-flex max-w-full items-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-xs font-medium [overflow-wrap:anywhere]";
const actionClass = "inline-flex min-h-11 min-w-0 items-center rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm font-medium text-[var(--foreground)] [overflow-wrap:anywhere] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]";
export function contextEmailHistoryHref(baseHref: string, values: Record<string, string | null | undefined> = {}) {
  const [pathname, query] = baseHref.split("?");
  const params = new URLSearchParams(query);
  for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
  return pathname + (params.size ? "?" + params.toString() : "") + "#context-email-history";
}

// Group only a visible, unambiguous external address on the authorized
// page. No lookup, composer selection, or inference of thread identity.
function historyAddress(message: InboxConversationMessage) {
  const value = message.direction === "INBOUND" ? message.fromAddress :
    message.direction === "OUTBOUND" && message.toAddresses?.length === 1 ? message.toAddresses[0] : null;
  const address = value?.trim().toLowerCase();
  return address && address.length <= 320 && !containsReplyRoute(address) &&
    /^[^\s@<>,;]+@[^\s@<>,;]+$/.test(address) ? address : null;
}

/** A real context-bound read workspace using the canonical inbox DTO and message card. */
export function ContextEmailHistoryPanel({
  baseHref, state, items = [], nextCursor, thread, threadUnavailable, historyCursor, messageCursor,
  recordHistory, recordCursor, legacyUnavailable, composer, checkMessages, contextLabel,
}: ContextEmailHistoryPanelProps) {
  const href = (values: Record<string, string | null | undefined> = {}) => contextEmailHistoryHref(baseHref, { recordBefore: recordCursor, ...values });
  const listHref = href({ communicationCursor: historyCursor });
  const recordHref = (before?: string | null) => href({
    communicationCursor: historyCursor, communicationThread: thread?.id,
    communicationBefore: messageCursor, recordBefore: before,
  });
  const timeline = state==="ready" && recordHistory !== undefined && (
    recordHistory === null ? <div role="status" className="space-y-2">
      <p className="text-sm">Der Nachrichtenverlauf konnte nicht geladen werden.</p>
      <Link className={actionClass} href={recordHref(recordCursor)}>Erneut laden</Link>
    </div> : recordHistory.invalidCursor ? <div role="status" className="space-y-2">
      <p className="text-sm">Diese Verlaufseite ist nicht verfügbar.</p>
      <Link className={actionClass} href={recordHref()}>Neueste Nachrichten</Link>
    </div> : <RecordTimelineView adaptive={!!contextLabel} key={JSON.stringify([baseHref, recordCursor])} latest={!recordCursor} checkMessages={checkMessages}
      navigation={<>
        {recordCursor && <Link className={actionClass} href={recordHref()}>Neueste Profilnachrichten</Link>}
        {recordHistory.beforeMessageId && <Link className={actionClass} href={recordHref(recordHistory.beforeMessageId)}>Ältere Profilnachrichten</Link>}
      </>}
      rows={(contextLabel ? [...recordHistory.messages].sort((a,b) =>
        (Date.parse(a.sentAt ?? a.receivedAt ?? a.createdAt ?? "") || 0) - (Date.parse(b.sentAt ?? b.receivedAt ?? b.createdAt ?? "") || 0)
      ) : recordHistory.messages).map(message => ({
        id: message.id, address:historyAddress(message), incoming: message.direction==="INBOUND", hasFiles: Boolean(message.attachments?.length),
        content: <>
          <CommunicationMessageCard message={message} recordDelivery recordContext={!!contextLabel} />
          {composer && message.direction==="INBOUND" && message.status==="RECEIVED" && message.fromAddress?.trim() &&
            /^record-inbound-[a-f0-9]{64}$/.test(message.id) &&
            <RecordReplyDraftButton messageId={message.id} address={message.fromAddress} subject={message.subject ?? null} />}
        </>,
      }))} />
  );
  return (
    <section id="context-email-history" aria-labelledby="context-email-history-heading" className="scroll-mt-24 min-w-0">
      <CommunicationContentSurface padded={false} className="overflow-hidden rounded-xl">
        <header className="sce-premium-section-header flex min-w-0 flex-wrap items-center gap-3 px-4 py-3">
          <ProductDomainSceIcon name="communication" size={20} />
          <div className="min-w-0 flex-1 basis-40">
            <h2 id="context-email-history-heading" className="font-semibold text-[var(--foreground)]">Kommunikation</h2>
            <p className="text-xs text-[var(--text-2)]">{contextLabel ? "Nachrichten und Antworten auf diesem Sponsorprofil" : recordHistory === undefined ? "Nachrichtenverlauf · E-Mail" : "Externe Nachrichten und Antworten"}</p>
          </div>
          {!!contextLabel && <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-[var(--text-2)] [overflow-wrap:anywhere]"><LockKeyhole className="size-4 shrink-0 text-[var(--sce-primary)]" aria-hidden />Nur Kontakte von {contextLabel}</span>}
          {state === "ready" && recordHistory === undefined && <Link className={actionClass} href="/dashboard/communication/inbox">Kommunikationscenter öffnen</Link>}
        </header>
        <div className="min-w-0 space-y-3 p-4">
          <RecordAccessBoundary key={JSON.stringify([baseHref, state, recordHistory !== undefined])}>
          {state==="ready" && (composer ? composer(timeline) : timeline)}
          {state === "ready" && recordHistory !== undefined && (legacyUnavailable || thread || items.length > 0 || threadUnavailable) &&
            <h3 className="border-t border-[var(--border)] pt-3 text-sm font-medium text-[var(--foreground)]">Frühere verknüpfte E-Mails</h3>}
          {state === "denied" ? <p className="text-sm text-[var(--text-2)]">Für den E-Mail-Verlauf ist zusätzlich Zugriff auf das Kommunikationscenter erforderlich.</p>
            : state === "unavailable" ? <div role="status" className="space-y-2"><p className="text-sm">Der E-Mail-Verlauf konnte nicht geladen werden.</p><Link className={actionClass} href={listHref}>Erneut laden</Link></div>
            : legacyUnavailable ? <div role="status" className="space-y-2"><p className="text-sm">Frühere verknüpfte E-Mails konnten nicht geladen werden.</p><Link className={actionClass} href={listHref}>Erneut laden</Link></div>
            : thread ? <>
              <div className="min-w-0 space-y-2">
                <Link className={actionClass} href={listHref}>Zurück zum Verlauf</Link>
                <div className="flex min-w-0 flex-wrap items-start gap-2">
                  <h3 className="min-w-0 flex-1 basis-full sm:basis-40 font-semibold [overflow-wrap:anywhere]">{thread.subject || "(Kein Betreff)"}</h3>
                  <span className={statusClass}>{INBOX_CONVERSATION_STATUS_LABEL[thread.status] ?? thread.status}</span>
                </div>
              </div>
              {messageCursor && <Link className={actionClass} href={href({ communicationCursor: historyCursor, communicationThread: thread.id })}>Neueste Nachrichten</Link>}
              {thread.beforeMessageId && <Link className={actionClass} href={href({ communicationCursor: historyCursor, communicationThread: thread.id, communicationBefore: thread.beforeMessageId })}>Ältere Nachrichten</Link>}
              {thread.messages.length ? thread.messages.map(message => <CommunicationMessageCard key={message.id} message={message} />) : <p className="text-sm text-[var(--text-2)]">Keine Nachrichten im verknüpften Postfach.</p>}
            </> : <>
              {threadUnavailable && <p className="text-sm text-[var(--text-2)]" role="status">Diese Konversation ist nicht verfügbar.</p>}
              {items.length ? <ul className="divide-y divide-[var(--border)]" aria-label="Verknüpfte Konversationen">
                {items.map(item => <li key={item.id} className="min-w-0">
                  <Link href={href({ communicationCursor: historyCursor, communicationThread:item.id })} className="flex min-h-11 min-w-0 flex-wrap items-start gap-x-3 gap-y-1 rounded-lg px-2 py-3 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
                    <div className="min-w-0 flex-1 basis-full sm:basis-36 [overflow-wrap:anywhere]">
                      <p className="line-clamp-2 font-medium text-[var(--foreground)]">{item.subject || "(Kein Betreff)"}</p>
                      {item.latestMessage && <div className="mt-1 flex min-w-0 items-start gap-2 text-xs text-[var(--text-2)]">
                        {item.latestMessage.direction === "OUTBOUND" ? <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> : <ArrowDownLeft className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />}
                        <p className="min-w-0 [overflow-wrap:anywhere]">
                          {item.latestMessage.direction === "OUTBOUND" ? `Ausgehend · An: ${item.latestMessage.toAddresses?.join(", ") || "Nicht erfasst"}` : `Eingehend · Von: ${item.latestMessage.fromAddress || "Nicht erfasst"}`}
                          {item.latestMessage.status === "FAILED" && <span className="ml-1 font-medium">· Versand fehlgeschlagen</span>}
                        </p>
                      </div>}
                    </div>
                    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5 sm:flex-col sm:items-end text-xs text-[var(--text-2)] [overflow-wrap:anywhere]">
                      <time dateTime={item.lastMessageAt}>{formatMessageTimestamp(item.lastMessageAt)}</time>
                      <span className={statusClass}>{INBOX_CONVERSATION_STATUS_LABEL[item.status] ?? item.status}{item.mailboxOrganization === "ARCHIVED" ? " · Archiviert" : ""}</span>
                      {!!item.latestMessage?.attachmentCount && <span className="flex items-center gap-1"><Paperclip className="h-3.5 w-3.5" aria-hidden />{item.latestMessage.attachmentCount} {item.latestMessage.attachmentCount === 1 ? "Anhang" : "Anhänge"}</span>}
                    </div>
                  </Link>
                </li>)}
              </ul> : recordHistory === undefined ? <p className="text-sm text-[var(--text-2)]">Noch keine verknüpften Nachrichten.</p> : null}
              <div className="flex flex-wrap gap-2">
                {historyCursor && <Link className={actionClass} href={href()}>Neueste Konversationen</Link>}
                {nextCursor && <Link className={actionClass} href={href({ communicationCursor: nextCursor })}>Weitere Konversationen</Link>}
              </div>
            </>}
          {state === "ready" && !composer && <p className="text-xs text-[var(--text-2)] border-t border-[var(--border)] pt-3">Lesemodus · Nachrichten aus diesem Profil können noch nicht versendet werden.</p>}
          </RecordAccessBoundary>
        </div>
      </CommunicationContentSurface>
    </section>
  );
}

