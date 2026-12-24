"use client";

import type { InboxMailboxView } from "@/lib/communication/inbox/inbox-mailbox-constants";

type CommunicationInboxBulkToolbarProps = {
  selectedCount: number;
  mailbox: InboxMailboxView;
  canManage: boolean;
  busy: boolean;
  onArchive: () => void;
  onRestoreToInbox: () => void;
  onTrash: () => void;
  onRestoreFromTrash: () => void;
  onMarkRead: () => void;
  onMarkUnread: () => void;
  onStar: () => void;
  onUnstar: () => void;
  onClearSelection: () => void;
};

export function CommunicationInboxBulkToolbar({
  selectedCount,
  mailbox,
  canManage,
  busy,
  onArchive,
  onRestoreToInbox,
  onTrash,
  onRestoreFromTrash,
  onMarkRead,
  onMarkUnread,
  onStar,
  onUnstar,
  onClearSelection,
}: CommunicationInboxBulkToolbarProps) {
  if (selectedCount === 0) return null;

  return (
    <div
      className="flex max-h-[35%] shrink-0 flex-wrap items-center gap-2 overflow-y-auto border-b border-[var(--border)] bg-[var(--surface-2)]/50 px-3 py-2"
      role="toolbar"
      aria-label="Massenaktionen"
    >
      <span role="status" className="text-sm font-semibold tabular-nums text-[var(--foreground)]">
        {selectedCount} ausgewählt
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={onClearSelection}
        className="min-h-11 rounded-xl px-2 text-sm font-semibold text-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] underline-offset-2 hover:underline"
      >
        Auswahl aufheben
      </button>
      <div className="flex flex-wrap gap-1.5">
        {mailbox === "INBOX" && canManage ? (
          <>
            <BulkButton disabled={busy} onClick={onArchive} label="Archivieren" />
            <BulkButton disabled={busy} onClick={onTrash} label="Papierkorb" />
          </>
        ) : null}
        {mailbox === "ARCHIVE" && canManage ? (
          <>
            <BulkButton disabled={busy} onClick={onRestoreToInbox} label="Zurück in Posteingang" />
            <BulkButton disabled={busy} onClick={onTrash} label="Papierkorb" />
          </>
        ) : null}
        {mailbox === "TRASH" && canManage ? (
          <BulkButton disabled={busy} onClick={onRestoreFromTrash} label="Wiederherstellen" />
        ) : null}
        <BulkButton disabled={busy} onClick={onMarkRead} label="Als gelesen" />
        <BulkButton disabled={busy} onClick={onMarkUnread} label="Als ungelesen" />
        {mailbox !== "TRASH" ? (
          <>
            <BulkButton disabled={busy} onClick={onStar} label="Markieren" />
            <BulkButton disabled={busy} onClick={onUnstar} label="Markierung entfernen" />
          </>
        ) : null}
      </div>
    </div>
  );
}

function BulkButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="min-h-11 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium [overflow-wrap:anywhere] text-[var(--foreground)] hover:border-[var(--sce-primary)] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
    >
      {label}
    </button>
  );
}
