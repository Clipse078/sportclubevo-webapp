"use client";

import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { Mail, Star } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatConversationTimestamp, formatMessageTimestamp, INBOX_CONVERSATION_STATUS_LABEL } from "@/lib/communication/inbox/inbox-display";
import { COMMUNICATION_INBOX_BULK_MAX_IDS, type InboxMailboxView } from "@/lib/communication/inbox/inbox-mailbox-constants";
import { INBOX_LIST_SCROLL_CLASS } from "@/lib/communication/inbox/inbox-workspace-layout-contract";
import { SCE_SURFACE_STANDARD_PANEL } from "@/lib/shell/sce-surface-system";
import { CommunicationInboxBulkToolbar } from "@/components/admin/communication/inbox/CommunicationInboxBulkToolbar";
import type { InboxWorkspaceDensity } from "@/lib/communication/inbox/inbox-workspace-preferences";
import type { InboxConversationListItem } from "@/components/admin/communication/inbox/inbox-workspace-types";

type CommunicationInboxConversationListProps = {
  mailbox: InboxMailboxView;
  conversations: InboxConversationListItem[];
  selectedId: string | null;
  selectedIds: Set<string>;
  currentUserId: string;
  canManage: boolean;
  bulkBusy: boolean;
  bulkNotice?: string | null;
  loading: boolean;
  listError: string | null;
  emptyVariant: "none" | "filter" | "search" | "mailbox";
  mailboxEmptyLabel: string;
  onSelect: (conversationId: string) => void;
  onToggleSelected: (conversationId: string, checked: boolean) => void;
  onToggleStar: (conversationId: string, starred: boolean) => void;
  onSelectAll: (checked: boolean) => void;
  onResetFilters: () => void;
  onBulkArchive: () => void;
  onBulkRestoreToInbox: () => void;
  onBulkTrash: () => void;
  onBulkRestoreFromTrash: () => void;
  onBulkMarkRead: () => void;
  onBulkMarkUnread: () => void;
  onBulkStar: () => void;
  onBulkUnstar: () => void;
  onClearSelection: () => void;
  visible: boolean;
  nextCursor: string | null;
  onLoadMore: () => void;
  loadingMore: boolean;
  density?: InboxWorkspaceDensity;
};

function assignmentHint(
  conversation: InboxConversationListItem,
  currentUserId: string,
): string | null {
  if (!conversation.assignedToUserId) {
    return "Nicht zugewiesen";
  }
  if (conversation.assignedToUserId === currentUserId) {
    return "Mir zugewiesen";
  }
  if (conversation.assignedToDisplayName) {
    return conversation.assignedToDisplayName;
  }
  return "Zugewiesen";
}

export function CommunicationInboxConversationList({
  mailbox,
  conversations,
  selectedId,
  selectedIds,
  currentUserId,
  canManage,
  bulkBusy,
  bulkNotice,
  loading,
  listError,
  emptyVariant,
  mailboxEmptyLabel,
  onSelect,
  onToggleSelected,
  onToggleStar,
  onSelectAll,
  onResetFilters,
  onBulkArchive,
  onBulkRestoreToInbox,
  onBulkTrash,
  onBulkRestoreFromTrash,
  onBulkMarkRead,
  onBulkMarkUnread,
  onBulkStar,
  onBulkUnstar,
  onClearSelection,
  visible,
  nextCursor,
  onLoadMore,
  loadingMore,
  density = "STANDARD",
}: CommunicationInboxConversationListProps) {
  const densityRow =
    density === "COMPACT" ? "py-2" : density === "SPACIOUS" ? "py-4" : "py-3";
  const densityAvatar =
    density === "COMPACT" ? 28 : density === "SPACIOUS" ? 36 : 32;
  const densityPreviewClamp =
    density === "COMPACT" ? "line-clamp-1" : density === "SPACIOUS" ? "line-clamp-3" : "line-clamp-2";

  const total = conversations.length;
  const allSelected = total > 0 && selectedIds.size === total;
  const partial = selectedIds.size > 0 && !allSelected;
  const blocked = bulkBusy || loading || loadingMore;
  const remaining = COMMUNICATION_INBOX_BULK_MAX_IDS - selectedIds.size;
  const exceedsLimit = total > COMMUNICATION_INBOX_BULK_MAX_IDS;

  return (
    <section
      className={cn(
        SCE_SURFACE_STANDARD_PANEL,
        "sce-premium-workspace flex h-full min-h-0 min-w-0 flex-col overflow-hidden",
        visible ? "flex" : "hidden lg:flex",
      )}
      aria-label="Konversationsliste"
      data-inbox-list-pane
      data-inbox-density={density}
    >
      <div className="sce-premium-section-header flex shrink-0 flex-wrap items-center justify-between gap-x-3 border-b border-[var(--border)] px-3 py-1">
        <div className="flex min-h-11 items-center gap-2">
          {!exceedsLimit && (
            <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
              <input
                type="checkbox"
                className="h-5 w-5 rounded border-[var(--border)] accent-[var(--sce-primary)] focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
                aria-label={allSelected ? "Geladene Konversationen abwählen" : "Alle geladenen Konversationen auswählen"}
                ref={node => { if (node) node.indeterminate = partial; }}
                checked={allSelected}
                disabled={blocked || !total}
                onChange={event => onSelectAll(event.target.checked)}
              />
            </label>
          )}
          <h2 className="text-sm font-semibold text-[var(--foreground)]">Konversationen</h2>
        </div>
        <span className="text-xs tabular-nums text-[var(--text-2)]" role="status">
          {loading ? "Lädt …" : `${total} geladen${nextCursor ? " · weitere verfügbar" : ""}`}
        </span>
        {exceedsLimit && (
          <div className="flex w-full flex-wrap items-center justify-between gap-x-2 text-xs">
            <span className="text-[var(--text-2)]">Max. {COMMUNICATION_INBOX_BULK_MAX_IDS} pro Aktion</span>
            {remaining > 0 && (
              <button
                type="button"
                className="min-h-11 font-semibold text-[var(--sce-primary)] hover:underline focus-visible:ring-2"
                disabled={blocked}
                onClick={() => onSelectAll(true)}
              >
                {selectedIds.size ? `Nächste ${remaining} hinzufügen` : `Erste ${remaining} auswählen`}
              </button>
            )}
          </div>
        )}
      </div>
      {bulkNotice && (
        <p className="px-3 py-2 text-sm text-[var(--foreground)]" role="status">{bulkNotice}</p>
      )}

      <CommunicationInboxBulkToolbar
        selectedCount={selectedIds.size}
        mailbox={mailbox}
        canManage={canManage}
        busy={blocked}
        onArchive={onBulkArchive}
        onRestoreToInbox={onBulkRestoreToInbox}
        onTrash={onBulkTrash}
        onRestoreFromTrash={onBulkRestoreFromTrash}
        onMarkRead={onBulkMarkRead}
        onMarkUnread={onBulkMarkUnread}
        onStar={onBulkStar}
        onUnstar={onBulkUnstar}
        onClearSelection={onClearSelection}
      />

      {listError ? (
        <p className="px-4 py-6 text-sm text-red-600" role="alert">
          {listError}
        </p>
      ) : null}

      <nav
        className={INBOX_LIST_SCROLL_CLASS}
        data-inbox-list-scroll
        aria-label="Konversationen"
      >
        <ul className="divide-y divide-[var(--border)]">
          {conversations.map((conversation) => {
            const selected = selectedId === conversation.id;
            const checked = selectedIds.has(conversation.id);
            const assignment = assignmentHint(conversation, currentUserId);
            return (
              <li key={conversation.id}>
                <div
                  className={cn(
                    "flex w-full min-w-0 items-start gap-1 px-2 transition-colors motion-reduce:transition-none",
                    densityRow,
                    selected
                      ? "border-l-2 border-l-[var(--sce-primary)] bg-[var(--surface-2)]"
                      : "border-l-2 border-l-transparent hover:bg-[var(--surface-2)]/70",
                    conversation.unread && !selected && !checked && "bg-[var(--surface)]",
                    checked && !selected && "bg-[var(--surface-2)]",
                  )}
                >
                  <label className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center">
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0 rounded border-[var(--border)] accent-[var(--sce-primary)] focus-visible:ring-2"
                      aria-label={`Konversation ${conversation.subject?.trim() || conversation.participantLabel} auswählen`}
                      checked={checked}
                      disabled={blocked || (!checked && remaining <= 0)}
                      onChange={(event) => {
                        event.stopPropagation();
                        onToggleSelected(conversation.id, event.target.checked);
                      }}
                      onClick={(event) => event.stopPropagation()}
                    />
                  </label>
                  <button
                    type="button"
                    className={cn(
                      "flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] focus-visible:ring-2",
                      conversation.starred && "text-[var(--sce-primary)]",
                    )}
                    aria-label={
                      conversation.starred
                        ? "Markierung entfernen"
                        : "Konversation markieren"
                    }
                    aria-pressed={conversation.starred}
                    disabled={blocked}
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggleStar(conversation.id, !conversation.starred);
                    }}
                  >
                    <Star
                      className={cn("h-4 w-4", conversation.starred && "fill-current")}
                      aria-hidden
                    />
                  </button>
                  <button
                    type="button"
                    aria-current={selected ? "true" : undefined}
                    className="min-h-11 min-w-0 flex-1 rounded-md text-left focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] focus-visible:ring-2 focus-visible:ring-inset"
                    onClick={() => onSelect(conversation.id)}
                  >
                    <div className="flex min-w-0 items-start gap-2">
                      <span className="sce-premium-avatar-frame mt-0.5 hidden shrink-0 rounded-full p-0.5 min-[400px]:inline-flex" aria-hidden>
                        <PersonAvatar name={conversation.participantLabel} size={densityAvatar} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                          <span
                            className={cn(
                              "min-w-0 [overflow-wrap:anywhere] text-sm text-[var(--foreground)]",
                              conversation.unread ? "font-semibold" : "font-medium",
                            )}
                          >
                            {conversation.participantLabel}
                            {conversation.unread ? (
                              <span className="sr-only">, ungelesen</span>
                            ) : null}
                            {conversation.starred ? (
                              <span className="sr-only">, markiert</span>
                            ) : null}
                          </span>
                          <time
                            className="shrink-0 text-xs tabular-nums text-[var(--text-2)]"
                            dateTime={conversation.lastMessageAt}
                            title={formatMessageTimestamp(conversation.lastMessageAt)}
                            aria-label={formatMessageTimestamp(conversation.lastMessageAt)}
                          >
                            {formatConversationTimestamp(conversation.lastMessageAt)}
                          </time>
                        </div>
                        {density !== "COMPACT" && conversation.participantEmail &&
                        conversation.participantEmail.toLowerCase() !== conversation.participantLabel.toLowerCase() ? (
                          <span className="block truncate text-xs text-[var(--text-2)]" title={conversation.participantEmail}>
                            {conversation.participantEmail}
                          </span>
                        ) : null}
                        <p
                          className={cn(
                            "mt-0.5 line-clamp-2 text-sm leading-snug [overflow-wrap:anywhere]",
                            conversation.unread
                              ? "font-medium text-[var(--foreground)]"
                              : "text-[var(--text-2)]",
                          )}
                        >
                          {conversation.subject?.trim() || "(Kein Betreff)"}
                        </p>
                        {conversation.previewText ? (
                          <p
                            className={cn(
                              "mt-1 [overflow-wrap:anywhere] text-xs text-[var(--text-2)]",
                              densityPreviewClamp,
                            )}
                          >
                            {conversation.previewText}
                          </p>
                        ) : null}
                        <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--text-2)]">
                          <span className="min-w-0 [overflow-wrap:anywhere]">{assignment}</span>
                          {conversation.status === "RESOLVED" ? (
                            <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-medium">
                              {INBOX_CONVERSATION_STATUS_LABEL.RESOLVED}
                            </span>
                          ) : null}
                          {conversation.unread ? (
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--sce-primary)]"
                              aria-hidden
                            />
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {!loading && conversations.length === 0 && !listError ? (
          <div className="px-4 py-8 text-center">
            {emptyVariant === "none" || emptyVariant === "mailbox" ? (
              <>
                <Mail className="mx-auto h-7 w-7 text-[var(--text-2)]" aria-hidden />
                <p className="mt-3 text-sm font-medium text-[var(--foreground)]">
                  {mailboxEmptyLabel}
                </p>
                {emptyVariant === "none" ? (
                  <p className="mt-1 text-xs text-[var(--text-2)]">
                    Eingehende Nachrichten erscheinen hier, sobald sie synchronisiert wurden.
                  </p>
                ) : null}
              </>
            ) : null}
            {emptyVariant === "filter" ? (
              <>
                <p className="text-sm font-medium text-[var(--foreground)]">
                  Keine passenden Konversationen
                </p>
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="mt-3 min-h-11 rounded-md px-2 text-xs font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
                >
                  Filter zurücksetzen
                </button>
              </>
            ) : null}
            {emptyVariant === "search" ? (
              <>
                <p className="text-sm font-medium text-[var(--foreground)]">
                  Keine Treffer für diese Suche
                </p>
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="mt-3 text-xs font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline"
                >
                  Suche zurücksetzen
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </nav>

      {nextCursor ? (
        <div className="shrink-0 border-t border-[var(--border)] p-3">
          <button
            type="button"
            disabled={blocked}
            onClick={onLoadMore}
            className="min-h-11 w-full rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)] disabled:opacity-60"
          >
            {loadingMore ? "Lädt …" : "Weitere Konversationen"}
          </button>
        </div>
      ) : null}
    </section>
  );
}
