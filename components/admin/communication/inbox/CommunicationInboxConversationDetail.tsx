"use client";

import { sceStatusTone } from "@/lib/design-system/status-tone";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import {
  formatPersonDisplayName,
  formatUserDisplayName,
  INBOX_CONTEXT_KIND_LABEL,
  INBOX_CONVERSATION_STATUS_LABEL,
  resolveInboxParticipantLabel,
} from "@/lib/communication/inbox/inbox-display";
import { INBOX_DETAIL_SCROLL_CLASS } from "@/lib/communication/inbox/inbox-workspace-layout-contract";
import { SCE_SURFACE_STANDARD_PANEL } from "@/lib/shell/sce-surface-system";
import type { InboxMailboxView } from "@/lib/communication/inbox/inbox-mailbox-constants";
import { CommunicationInboxConversationActionsToolbar } from "@/components/admin/communication/inbox/CommunicationInboxConversationActionsToolbar";
import { PersonalSignatureComposerField } from "@/components/admin/communication/personal-signature/PersonalSignatureComposerField";
import type {
  CommunicationInboxCapabilities,
  InboxConversationDetail,
  InboxConversationListItem,
} from "@/components/admin/communication/inbox/inbox-workspace-types";
import { CommunicationAttachmentPicker } from "@/components/admin/communication/attachments/CommunicationAttachmentPicker";
import { CommunicationMessageCard } from "@/components/admin/communication/shared/CommunicationMessageCard";
import { inboxReplyHasSendableAttachment } from "@/lib/communication/inbox/inbox-reply-composer-contract";

type CommunicationInboxConversationDetailProps = {
  selectedConversationId: string | null;
  listItem: InboxConversationListItem | null;
  detail: InboxConversationDetail | null;
  capabilities: CommunicationInboxCapabilities;
  mailbox: InboxMailboxView;
  loading: boolean;
  detailError: string | null;
  actionBusy: boolean;
  onRetryDetail: () => void;
  onToggleStar: () => void;
  onArchive: () => void;
  onRestoreToInbox: () => void;
  onTrash: () => void;
  onRestoreFromTrash: () => void;
  onMarkRead: () => void;
  onMarkUnread: () => void;
  showProcessingToolbar: boolean;
  replyDisabled: boolean;
  replyDraftElsewhere?: boolean;
  onOpenReplyDraft?: () => void;
  onClearReplyDraft?: () => void;
  replyUnconfirmed?: boolean;
  replyRecovered?: boolean;
  replyRecoveryNotice?: string | null;
  replySent?: boolean;
  replyRecipient?: string | null;
  repliesLockedInformOnly: boolean;
  replyText: string;
  onReplyTextChange: (value: string) => void;
  replyUseSignature: boolean;
  onReplyUseSignatureChange: (value: boolean) => void;
  replySignatureBody: string | null;
  onSendReply: () => void;
  onCheckReplyStatus?: () => void;
  replyCanRetry?: boolean;
  replySubmitting: boolean;
  replyError: string | null;
  replyAttachments: import("@/components/admin/communications/EmailAttachmentComposer").ComposerAttachment[];
  replyAttachmentError: string | null;
  onReplyAddAttachments: (files: File[]) => void;
  onReplyRemoveAttachment: (localId: string) => void;
  actionError: string | null;
  onBackToList: () => void;
  onResolve: () => void;
  onReopen: () => void;
  onAssignToMe: () => void;
  onUnassign: () => void;
  visible: boolean;
  hasAnyConversations: boolean;
  showDesktopBackButton?: boolean;
};

function resolveDetailParticipant(
  detail: InboxConversationDetail,
  listItem: InboxConversationListItem | null,
): { label: string; email: string | null } {
  const inbound = [...detail.messages]
    .reverse()
    .find((message) => message.direction === "INBOUND");
  const label =
    listItem?.participantLabel ??
    resolveInboxParticipantLabel({
      matchedPerson: detail.matchedPerson ?? null,
      matchedSponsorContact: detail.matchedSponsorContact ?? null,
      latestInbound: inbound
        ? {
            fromDisplayName: inbound.fromDisplayName ?? null,
            fromAddress: inbound.fromAddress,
          }
        : null,
    });
  const email =
    detail.matchedPerson?.email ??
    detail.matchedSponsorContact?.email ??
    inbound?.fromAddress ??
    listItem?.participantEmail ??
    null;
  return { label, email };
}

export function CommunicationInboxConversationDetailPane({
  selectedConversationId,
  listItem,
  detail,
  capabilities,
  mailbox,
  loading,
  detailError,
  actionBusy,
  onRetryDetail,
  onToggleStar,
  onArchive,
  onRestoreToInbox,
  onTrash,
  onRestoreFromTrash,
  onMarkRead,
  onMarkUnread,
  showProcessingToolbar,
  replyDisabled,
  replyDraftElsewhere = false,
  onOpenReplyDraft,
  onClearReplyDraft,
  replyUnconfirmed = false,
  replyRecovered = false,
  replyRecoveryNotice = null,
  replySent = false,
  replyRecipient = null,
  repliesLockedInformOnly,
  replyText,
  onReplyTextChange,
  replyUseSignature,
  onReplyUseSignatureChange,
  replySignatureBody,
  onSendReply,
  onCheckReplyStatus,
  replyCanRetry = false,
  replySubmitting,
  replyError,
  replyAttachments,
  replyAttachmentError,
  onReplyAddAttachments,
  onReplyRemoveAttachment,
  actionError,
  onBackToList,
  onResolve,
  onReopen,
  onAssignToMe,
  onUnassign,
  visible,
  hasAnyConversations,
  showDesktopBackButton = false,
}: CommunicationInboxConversationDetailProps) {
  const hasSelection = selectedConversationId != null;
  const detailMatchesSelection =
    detail != null && detail.id === selectedConversationId;
  const showLoadedDetail = detailMatchesSelection && !loading;
  const detailFocusRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!showLoadedDetail || !visible) return;
    detailFocusRef.current?.focus();
  }, [showLoadedDetail, visible, selectedConversationId]);

  const listPreviewLabel =
    listItem?.participantLabel ??
    (detailMatchesSelection ? resolveDetailParticipant(detail, listItem).label : null);
  const listPreviewSubject =
    listItem?.subject?.trim() ||
    (detailMatchesSelection ? detail.subject?.trim() || "(Kein Betreff)" : null);

  return (
    <section
      className={cn(
        SCE_SURFACE_STANDARD_PANEL,
        "flex h-full min-h-0 flex-col overflow-hidden",
        visible ? "flex" : "hidden lg:flex",
      )}
      aria-label="Konversationsdetail"
      data-inbox-detail-pane
    >
      {!hasSelection ? (
        <div className="flex flex-1 items-center justify-center px-6 py-10 text-center">
          {hasAnyConversations ? (
            <p className="text-sm text-[var(--text-2)]">Wählen Sie eine Konversation aus.</p>
          ) : (
            <p className="text-sm text-[var(--text-2)]">
              Sobald Konversationen vorhanden sind, öffnen Sie diese hier.
            </p>
          )}
        </div>
      ) : detailError && !detailMatchesSelection ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
          <p className="text-sm text-red-600" role="alert">
            {detailError}
          </p>
          <Button type="button" variant="secondary" onClick={onRetryDetail}>
            Erneut versuchen
          </Button>
        </div>
      ) : !showLoadedDetail ? (
        <div className="flex flex-1 flex-col px-4 py-6">
          <button
            type="button"
            className={cn(
              "mb-4 inline-flex items-center gap-1 self-start text-xs font-medium text-[var(--sce-primary)]",
              showDesktopBackButton ? "" : "lg:hidden",
            )}
            onClick={onBackToList}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            {showDesktopBackButton ? "Zurück zur Liste" : "Konversationen"}
          </button>
          {listPreviewLabel ? (
            <p className="text-sm font-semibold text-[var(--foreground)]">{listPreviewLabel}</p>
          ) : null}
          {listPreviewSubject ? (
            <p className="mt-1 text-sm text-[var(--text-2)]">{listPreviewSubject}</p>
          ) : null}
          <p className="mt-6 text-sm text-[var(--text-2)]" aria-live="polite">
            Konversation wird geladen …
          </p>
        </div>
      ) : (
        <>
          <header className="shrink-0 border-b border-[var(--border)] px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <button
                  type="button"
                  className={cn(
                    "mb-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--sce-primary)]",
                    showDesktopBackButton ? "" : "lg:hidden",
                  )}
                  onClick={onBackToList}
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                  {showDesktopBackButton ? "Zurück zur Liste" : "Konversationen"}
                </button>
                <p className="text-sm font-semibold text-[var(--foreground)]">
                  {resolveDetailParticipant(detail, listItem).label}
                </p>
                {resolveDetailParticipant(detail, listItem).email ? (
                  <p className="mt-0.5 truncate text-xs text-[var(--text-2)]">
                    {resolveDetailParticipant(detail, listItem).email}
                  </p>
                ) : null}
                <h2
                  ref={detailFocusRef}
                  tabIndex={-1}
                  className="mt-2 text-sm font-semibold text-[var(--foreground)] outline-none"
                >
                  {detail.subject?.trim() || "(Kein Betreff)"}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-2)]">
                  <span data-sce-status-tone={sceStatusTone(INBOX_CONVERSATION_STATUS_LABEL[detail.status] ?? detail.status)}>
                    {INBOX_CONVERSATION_STATUS_LABEL[detail.status] ?? detail.status}
                  </span>
                  <span aria-hidden>·</span>
                  <span>
                    {detail.assignedToUserId === capabilities.currentUserId
                      ? "Mir zugewiesen"
                      : detail.assignedToUser
                        ? formatUserDisplayName(detail.assignedToUser)
                        : "Nicht zugewiesen"}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {detail.matchedPerson ? (
                    <Link
                      href={`/dashboard/persons/${detail.matchedPerson.id}`}
                      className="text-xs font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline"
                    >
                      {formatPersonDisplayName(detail.matchedPerson)}
                    </Link>
                  ) : null}
                  {(detail.contextLinks ?? []).map((link) => (
                    <span
                      key={link.id}
                      className="rounded-md bg-[var(--surface-2)] px-2 py-0.5 text-[11px] text-[var(--text-2)]"
                    >
                      {INBOX_CONTEXT_KIND_LABEL[link.contextKind] ?? link.contextKind}
                    </span>
                  ))}
                </div>
              </div>
              {capabilities.canManage && detail.mailboxOrganization !== "TRASHED" ? (
                <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
                  {detail.status === "OPEN" ? (
                    <Button type="button" variant="secondary" onClick={onResolve}>
                      Als erledigt markieren
                    </Button>
                  ) : (
                    <Button type="button" variant="secondary" onClick={onReopen}>
                      Wieder öffnen
                    </Button>
                  )}
                  {detail.assignedToUserId === capabilities.currentUserId ? (
                    <Button type="button" variant="secondary" onClick={onUnassign}>
                      Zuweisung entfernen
                    </Button>
                  ) : (
                    <Button type="button" variant="secondary" onClick={onAssignToMe}>
                      Mir zuweisen
                    </Button>
                  )}
                </div>
              ) : null}
            </div>
            {actionError ? (
              <p className="mt-2 text-xs text-red-600" role="alert">
                {actionError}
              </p>
            ) : null}
          </header>

          {showProcessingToolbar ? (
            <CommunicationInboxConversationActionsToolbar
              mailbox={mailbox}
              starred={listItem?.starred ?? false}
              unread={listItem?.unread ?? false}
              canManage={capabilities.canManage}
              busy={actionBusy}
              onToggleStar={onToggleStar}
              onArchive={onArchive}
              onRestoreToInbox={onRestoreToInbox}
              onTrash={onTrash}
              onRestoreFromTrash={onRestoreFromTrash}
              onMarkRead={onMarkRead}
              onMarkUnread={onMarkUnread}
            />
          ) : null}

          <div
            className={cn(INBOX_DETAIL_SCROLL_CLASS, "space-y-3 p-4")}
            data-inbox-detail-scroll
          >
            {detail.messages.map((message) => <CommunicationMessageCard key={message.id} message={message} />)}

            {repliesLockedInformOnly ? (
              <div
                className="border-t border-[var(--border)] bg-[var(--surface-2)]/50 py-4 text-sm text-[var(--text-2)]"
                role="status"
                aria-live="polite"
                data-inbox-reply-section
              >
                <p className="font-medium text-[var(--foreground)]">Nur zur Information</p>
                <p>Antworten deaktiviert</p>
              </div>
            ) : null}

            {capabilities.canReply && !replyDisabled && !repliesLockedInformOnly && replyDraftElsewhere ? (
              <div className="space-y-2 border-t border-[var(--border)] pt-4 text-sm">
                <p>Ein Antwortentwurf gehört zu einer anderen Konversation.</p>
                <Button type="button" variant="secondary" className="min-h-11" onClick={onOpenReplyDraft}>
                  Entwurf öffnen
                </Button>
              </div>
            ) : null}

            {capabilities.canReply && !replyDisabled && !repliesLockedInformOnly && !replyDraftElsewhere ? (
              <div
                className="border-t border-[var(--border)] pt-4"
                data-inbox-reply-section
              >
                {replyRecipient !== null ? (
                  <p id="inbox-reply-recipient" className="mb-2 text-sm text-[var(--text-2)] [overflow-wrap:anywhere]">
                    {replyRecipient ? <>An <strong className="text-[var(--foreground)]">{replyRecipient}</strong></> : "Keine antwortfähige eingehende E-Mail vorhanden."}
                  </p>
                ) : null}
                {!replyRecovered ? (
                  <>
                    <label className="block text-xs font-medium text-[var(--text-2)]" htmlFor="inbox-reply">
                      Antwort
                    </label>
                    <textarea
                      id="inbox-reply"
                      aria-describedby={replyRecipient !== null ? "inbox-reply-recipient" : undefined}
                      value={replyText}
                      onChange={(event) => onReplyTextChange(event.target.value)}
                      rows={4}
                      readOnly={replySubmitting || replyUnconfirmed}
                      placeholder="Antwort verfassen …"
                      className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
                      data-inbox-reply-editor
                    />
                  </>
                ) : null}
                {replyUnconfirmed ? (
                  replyAttachments.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-xs text-[var(--text-2)]" aria-label="Anhänge der Anfrage">
                      {replyAttachments.map((attachment) => (
                        <li key={attachment.localId} className="[overflow-wrap:anywhere]">{attachment.filename}</li>
                      ))}
                    </ul>
                  ) : null
                ) : (
                  <>
                    <div className="mt-3" data-inbox-reply-signature>
                      <PersonalSignatureComposerField
                        checkboxId="inbox-reply-use-signature"
                        enabled={replyUseSignature}
                        onEnabledChange={onReplyUseSignatureChange}
                        signatureBody={replySignatureBody}
                        messageBody={replyText}
                        disabled={replySubmitting || replyUnconfirmed}
                        showPreview
                        previewHeadingId="inbox-reply-signature-preview"
                      />
                    </div>
                    <div data-inbox-reply-attachments>
                      <CommunicationAttachmentPicker
                        disabled={replySubmitting || replyUnconfirmed}
                        attachments={replyAttachments}
                        error={replyAttachmentError}
                        onAddFiles={onReplyAddAttachments}
                        onRemove={onReplyRemoveAttachment}
                      />
                    </div>
                  </>
                )}
                {replyError ? (
                  <p className="mt-2 text-xs text-red-600" role="alert">
                    {replyError}
                  </p>
                ) : null}
                {replyUnconfirmed ? (
                  <p className="mt-2 rounded-lg border border-[var(--border)] p-3 text-sm" role="status">
                    {replyRecovered
                      ? replyRecoveryNotice ?? "Für eine frühere Antwort ist der Versandstatus offen."
                      : replyCanRetry
                        ? "Noch keine Anfrage erfasst. Sie können die ursprüngliche Anfrage erneut senden."
                        : "Versand noch nicht bestätigt. Prüfen Sie den Status, bevor Sie erneut senden."}
                  </p>
                ) : null}
                {!replyUnconfirmed && replyRecoveryNotice ? <p className="mt-2 text-sm" role="status">{replyRecoveryNotice}</p> : null}
                {replySent ? <p className="mt-2 text-sm" role="status">Antwort gesendet.</p> : null}
                <div className="mt-2 flex flex-wrap justify-end gap-2" data-inbox-reply-send>
                  {onClearReplyDraft && !replySubmitting && !replyUnconfirmed && (replyText || replyAttachments.length > 0 || replyAttachmentError) ? (
                    <Button type="button" variant="secondary" className="min-h-11" onClick={onClearReplyDraft}>
                      Entwurf leeren
                    </Button>
                  ) : null}
                  {replyUnconfirmed && onCheckReplyStatus ? (
                    <Button type="button" variant={replyCanRetry ? "secondary" : "primary"} className="min-h-11"
                      onClick={onCheckReplyStatus} disabled={replySubmitting}>
                      {replySubmitting ? "Status wird geprüft …" : "Status prüfen"}
                    </Button>
                  ) : null}
                  {!replyUnconfirmed || replyCanRetry ? (
                    <Button
                      type="button"
                      onClick={onSendReply}
                      className="min-h-11"
                      disabled={
                        (!replyText.trim() &&
                          !inboxReplyHasSendableAttachment(replyAttachments)) ||
                        replySubmitting || (replyRecipient === "" && !replyUnconfirmed)
                      }
                    >
                      {replySubmitting ? "Anfrage läuft …" : replyCanRetry ? "Anfrage erneut senden" : "Antwort senden"}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
            {replyDisabled && !repliesLockedInformOnly ? (
              <p
                className="border-t border-[var(--border)] py-3 text-xs text-[var(--text-2)]"
                data-inbox-reply-section
              >
                Antworten ist im Papierkorb nicht verfügbar. Bitte zuerst wiederherstellen.
              </p>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
