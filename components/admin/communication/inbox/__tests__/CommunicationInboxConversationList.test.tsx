// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CommunicationInboxConversationList } from "../CommunicationInboxConversationList";

it("allows reading during bulk work but prevents changes to selection and stars", () => {
  const select = vi.fn();
  const toggle = vi.fn();
  const noop = () => {};
  render(<CommunicationInboxConversationList
    mailbox="INBOX" visible selectedId={null} selectedIds={new Set(["abc"])}
    currentUserId="viewer" canManage={false} bulkBusy loading={false}
    listError={null} emptyVariant="none" mailboxEmptyLabel="Leer"
    conversations={[{
      id: "abc", subject: "Training", participantLabel: "Anna Muster",
      participantEmail: null, previewText: null, assignedToUserId: null,
      assignedToDisplayName: null, starred: false, unread: false, status: "OPEN",
      lastMessageAt: "2026-12-01T09:00:00Z", mailboxOrganization: "INBOX",
    }]}
    onSelect={select} onToggleStar={toggle} onToggleSelected={toggle} onSelectAll={toggle}
    onResetFilters={noop} onBulkArchive={noop} onBulkRestoreToInbox={noop}
    onBulkTrash={noop} onBulkRestoreFromTrash={noop} onBulkMarkRead={noop}
    onBulkMarkUnread={noop} onBulkStar={noop} onBulkUnstar={noop} onClearSelection={noop}
    nextCursor={null} loadingMore={false} onLoadMore={noop}
  />);
  expect(screen.queryByText("Archivieren")).toBeNull();
  for (const checkbox of screen.getAllByRole("checkbox")) expect(checkbox).toBeDisabled();
  expect(screen.getByRole("button", { name: "Konversation markieren" })).toBeDisabled();
  fireEvent.click(screen.getByText("Training"));
  expect(select).toHaveBeenCalledWith("abc");
  expect(toggle).not.toHaveBeenCalled();
});
