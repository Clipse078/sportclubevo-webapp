// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { formatConversationTimestamp } from "@/lib/communication/inbox/inbox-display";
import { CommunicationInboxConversationList } from "../CommunicationInboxConversationList";

import { addLoadedConversations, loadedInboxSelection, mergeInboxPage } from "@/lib/communication/inbox/inbox-selection";
import { COMMUNICATION_INBOX_BULK_MAX_IDS as limit } from "@/lib/communication/inbox/inbox-mailbox-constants";

afterEach(cleanup);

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
  expect(screen.getByRole("button", { name: "Auswahl aufheben" })).toBeDisabled();
  for (const selectionSwitch of screen.getAllByRole("switch")) expect(selectionSwitch).toBeDisabled();
  expect(screen.getByRole("button", { name: "Alle geladenen Konversationen auswählen" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Konversation markieren" })).toBeDisabled();
  fireEvent.click(screen.getByText("Training"));
  expect(select).toHaveBeenCalledWith("abc");
  expect(toggle).not.toHaveBeenCalled();
});

it("retains manual picks within the server limit and drops stale conversations", () => {
  const rows = Array.from({ length: limit + 5 }, (_, i) => ({ id: String(i) }));
  const picks = new Set(["hidden", String(limit + 4)]);
  const result = addLoadedConversations(rows, picks);
  expect(result.size).toBe(limit);
  expect(result.has("hidden")).toBe(false);
  expect(result.has(String(limit + 4))).toBe(true);
  expect(result.has(String(limit - 1))).toBe(false);
  expect(loadedInboxSelection(rows.slice(0, 2), result)).toEqual(new Set(["0", "1"]));
  expect(picks.size).toBe(2);
});

it("refreshes an overlapping row without duplicating or auto-selecting newly loaded threads", () => {
  const rows = mergeInboxPage([{ id: "a", unread: true }], [
    { id: "a", unread: false }, { id: "b", unread: true },
  ]);
  expect(rows).toEqual([{ id: "a", unread: false }, { id: "b", unread: true }]);
  expect(loadedInboxSelection(rows, new Set(["a"]))).toEqual(new Set(["a"]));
});

it("shows partial loaded selection and announces when more results are available", () => {
  const selectAll = vi.fn();
  const noop = () => {};
  render(<CommunicationInboxConversationList
    mailbox="INBOX" visible selectedId={null} selectedIds={new Set(["a"])}
    currentUserId="viewer" canManage={false} bulkBusy={false} loading={false}
    listError={null} emptyVariant="none" mailboxEmptyLabel="Leer"
    conversations={["a", "b"].map(id => ({
      id, subject: id, participantLabel: "Kontakt", participantEmail: null, previewText: null,
      assignedToUserId: null, assignedToDisplayName: null, starred: false, unread: false,
      status: "OPEN", lastMessageAt: "2026-12-01T09:00:00Z", mailboxOrganization: "INBOX",
    }))}
    onSelect={noop} onToggleStar={noop} onToggleSelected={noop} onSelectAll={selectAll}
    onResetFilters={noop} onBulkArchive={noop} onBulkRestoreToInbox={noop}
    onBulkTrash={noop} onBulkRestoreFromTrash={noop} onBulkMarkRead={noop}
    onBulkMarkUnread={noop} onBulkStar={noop} onBulkUnstar={noop} onClearSelection={noop}
    nextCursor="more" loadingMore={false} onLoadMore={noop}
  />);
  expect(screen.getByText("2 geladen · weitere verfügbar")).toBeTruthy();
  const selectLoaded = screen.getByRole("button", { name: "Alle geladenen Konversationen auswählen" });
  expect(selectLoaded).toHaveAttribute("aria-pressed", "mixed");
  fireEvent.click(selectLoaded);
  expect(selectAll).toHaveBeenCalledWith(true);
});

it("shows the day on older conversations instead of a misleading time-only label", () => {
  const now = new Date(2026, 11, 23, 10, 0);
  expect(formatConversationTimestamp(new Date(2026, 11, 23, 9, 15).toISOString(), now)).toBe("09:15");
  expect(formatConversationTimestamp(new Date(2026, 11, 21, 9, 15).toISOString(), now)).toMatch(/21\.12/);
  expect(formatConversationTimestamp(new Date(2025, 11, 21, 9, 15).toISOString(), now)).toMatch(/2025/);
  expect(formatConversationTimestamp("invalid", now)).toBe("");
});
