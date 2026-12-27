"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CommunicationInboxConversationDetailPane } from "@/components/admin/communication/inbox/CommunicationInboxConversationDetail";
import { CommunicationInboxConversationList } from "@/components/admin/communication/inbox/CommunicationInboxConversationList";
import { CommunicationInboxToolbar } from "@/components/admin/communication/inbox/CommunicationInboxToolbar";
import { CommunicationInboxWorkspaceLayout } from "@/components/admin/communication/inbox/CommunicationInboxWorkspaceLayout";
import { useCommunicationInboxWorkspacePreferences } from "@/components/admin/communication/inbox/useCommunicationInboxWorkspacePreferences";
import {
  INBOX_WORKSPACE_HEIGHT_CLASS,
  INBOX_WORKSPACE_HEIGHT_MOBILE_OVERRIDE,
} from "@/lib/communication/inbox/inbox-workspace-layout-contract";
import { inboxLayoutIsMasterDetailOnDesktop } from "@/lib/communication/inbox/inbox-workspace-preferences";
import { cn } from "@/lib/cn";
import { addLoadedConversations, loadedInboxSelection, mergeInboxPage } from "@/lib/communication/inbox/inbox-selection";
import { COMMUNICATION_INBOX_BULK_MAX_IDS, type InboxMailboxView } from "@/lib/communication/inbox/inbox-mailbox-constants";
import type {
  CommunicationInboxCapabilities,
  InboxConversationDetail,
  InboxConversationListItem,
  InboxQuickFilterId,
} from "@/components/admin/communication/inbox/inbox-workspace-types";
import {
  clearInboxReplyCheckpoint,
  createInboxReplyAttempt,
  inboxReplyCheckpointKey,
  inboxReplyOutcome,
  readInboxReplyCheckpoint,
  rememberInboxReplyCheckpoint,
  type InboxReplyAttempt,
  type InboxReplyCheckpoint,
} from "@/lib/communication/inbox/inbox-reply-attempt";
import { useCommunicationAttachmentUpload } from "@/components/admin/communication/attachments/use-communication-attachment-upload";

type CommunicationInboxWorkspaceProps = CommunicationInboxCapabilities & { tenantId?: string | null };

const MAILBOX_EMPTY_LABELS: Record<InboxMailboxView, string> = {
  INBOX: "Noch keine Konversationen",
  STARRED: "Noch keine markierten Konversationen",
  ARCHIVE: "Das Archiv ist leer",
  TRASH: "Der Papierkorb ist leer",
};

export default function CommunicationInboxWorkspace({
  currentUserId,
  tenantId,
  canReply,
  canManage,
  canSettings,
}: CommunicationInboxWorkspaceProps) {
  const [mailbox, setMailbox] = useState<InboxMailboxView>("INBOX");
  const [mailboxCounts, setMailboxCounts] = useState<Partial<Record<InboxMailboxView, number>>>(
    {},
  );
  const [filter, setFilter] = useState<InboxQuickFilterId>("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [conversations, setConversations] = useState<InboxConversationListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [requestedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const selectedIds = useMemo(
    () => loadedInboxSelection(conversations, requestedIds),
    [conversations, requestedIds],
  );
  const [detail, setDetail] = useState<InboxConversationDetail | null>(null);
  const [replyText, setReplyText] = useState("");
  const [signatureBody, setSignatureBody] = useState<string | null>(null);
  const [useReplySignature, setUseReplySignature] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [replyDraftConversationId, setReplyDraftConversationId] = useState<string | null>(null);
  const [replyUnconfirmed, setReplyUnconfirmed] = useState(false);
  const [replyCanRetry, setReplyCanRetry] = useState(false);
  const [replySentConversationId, setReplySentConversationId] = useState<string | null>(null);
  const replyAttempt = useRef<InboxReplyAttempt | null>(null);
  const [restoredReply, setRestoredReply] = useState<InboxReplyCheckpoint | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<{ conversationId: string; text: string } | null>(null);
  const replyStorageKey = tenantId && selectedId
    ? inboxReplyCheckpointKey(tenantId, currentUserId, selectedId)
    : null;
  const replyInFlight = useRef(false);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const bulkInFlight = useRef(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const {
    attachments: replyAttachments,
    error: replyAttachmentError,
    setError: setReplyAttachmentError,
    addFiles: addReplyAttachments,
    removeAttachment: removeReplyAttachment,
    readyAttachmentIds: replyAttachmentIds,
    hasUnreadyAttachments: replyAttachmentsPending,
    setAttachments: setReplyAttachments,
  } = useCommunicationAttachmentUpload("INBOX_REPLY");
  const [mobilePane, setMobilePane] = useState<"list" | "detail">("list");
  const {
    preference: workspacePreference,
    persistError: viewPersistError,
    setLayout: setWorkspaceLayout,
    setDensity: setWorkspaceDensity,
    setListSplitPercent,
    resetToDefaults: resetViewDefaults,
    persistListSplitPercent,
  } = useCommunicationInboxWorkspacePreferences();
  const selectedConversationRef = useRef<string | null>(null);
  selectedConversationRef.current = selectedId;

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(handle);
  }, [search]);

  useEffect(() => {
    async function loadSignaturePreference() {
      try {
        const res = await fetch("/api/communication/personal-signature");
        if (!res.ok) return;
        const data = (await res.json()) as {
          preference?: { bodyText?: string | null; useByDefault?: boolean };
        };
        const pref = data.preference;
        setSignatureBody(pref?.bodyText?.trim() || null);
        setUseReplySignature(Boolean(pref?.bodyText?.trim()) && pref?.useByDefault !== false);
      } catch {
        /* ignore */
      }
    }
    if (canReply) void loadSignaturePreference();
  }, [canReply]);

  useEffect(() => {
    if (
      inboxLayoutIsMasterDetailOnDesktop(workspacePreference.layout) &&
      selectedId != null
    ) {
      setMobilePane("detail");
    }
  }, [workspacePreference.layout, selectedId]);

  const loadMailboxCounts = useCallback(async () => {
    try {
      const res = await fetch("/api/communication/inbox/conversations?counts=1");
      if (!res.ok) return;
      const data = (await res.json()) as { counts?: Partial<Record<InboxMailboxView, number>> };
      if (data.counts) setMailboxCounts(data.counts);
    } catch {
      // Counts are optional.
    }
  }, []);

  const listRead = useRef<AbortController | null>(null);
  const loadList = useCallback(
    async (mode: "replace" | "append" = "replace", cursor?: string | null) => {
      listRead.current?.abort();
      const controller = new AbortController();
      listRead.current = controller;
      const { signal } = controller;
      if (mode === "append") {
        setLoadingMore(true);
      } else {
        setLoadingList(true);
      }
      setListError(null);
      try {
        const params = new URLSearchParams({ filter, mailbox });
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (cursor) params.set("cursor", cursor);
        const res = await fetch(`/api/communication/inbox/conversations?${params.toString()}`, { signal });
        if (signal.aborted) return;
        if (!res.ok) {
          setListError("Konversationen konnten nicht geladen werden.");
          if (mode === "replace") {
            setConversations([]);
            setNextCursor(null);
          }
          return;
        }
        const data = (await res.json()) as {
          items?: InboxConversationListItem[];
          nextCursor?: string | null;
        };
        if (signal.aborted) return;
        const items = data.items ?? [];
        if (mode === "replace") setSelectedIds(prev => loadedInboxSelection(items, prev));
        setNextCursor(data.nextCursor ?? null);
        setConversations(prev => mergeInboxPage(mode === "append" ? prev : [], items));
      } catch {
        if (signal.aborted) return;
        setListError("Konversationen konnten nicht geladen werden.");
      } finally {
        if (!signal.aborted) {
          setLoadingList(false);
          setLoadingMore(false);
        }
      }
    },
    [filter, debouncedSearch, mailbox],
  );

  const activeList = useRef<typeof loadList | null>(loadList);
  useEffect(() => {
    activeList.current = loadList;
    setBulkNotice(null);
    setConversations([]);
    setNextCursor(null);
    void loadList("replace");
    setSelectedIds(new Set());
    return () => {
      listRead.current?.abort();
      activeList.current = null;
    };
  }, [loadList]);

  useEffect(() => {
    void loadMailboxCounts();
  }, [loadMailboxCounts, mailbox]);

  const detailRead = useRef<AbortController | null>(null);
  const loadDetail = useCallback(async (conversationId: string) => {
    // A prior mutation may finish after the reader has opened another thread.
    if (selectedConversationRef.current !== conversationId) return;
    detailRead.current?.abort();
    const controller = new AbortController();
    detailRead.current = controller;
    const { signal } = controller;
    const current = () => !signal.aborted && selectedConversationRef.current === conversationId;
    setLoadingDetail(true);
    setDetailError(null);
    setActionError(null);
    try {
      const res = await fetch(`/api/communication/inbox/conversations/${conversationId}`, { signal });
      if (!current()) {
        return;
      }
      if (!res.ok) {
        setDetail(null);
        setDetailError("Die Konversation konnte nicht geladen werden.");
        return;
      }
      const data = (await res.json()) as { conversation?: InboxConversationDetail };
      if (!current()) {
        return;
      }
      const conversation = data.conversation ?? null;
      if (!conversation) {
        setDetail(null);
        setDetailError("Die Konversation konnte nicht geladen werden.");
        return;
      }
      setDetail(conversation);
      // Reading the message must not wait for the read receipt.
      setLoadingDetail(false);
      try {
        const receipt = await fetch(`/api/communication/inbox/conversations/${conversationId}/read`, {
          method: "POST",
        });
        if (receipt.ok && current()) {
          setConversations((prev) =>
            prev.map((item) =>
              item.id === conversationId && item.unread ? { ...item, unread: false } : item,
            ),
          );
        }
      } catch {
        // Detail remains visible; read state sync is best-effort.
      }
    } catch {
      if (!current()) {
        return;
      }
      setDetail(null);
      setDetailError("Die Konversation konnte nicht geladen werden.");
    } finally {
      if (current()) {
        setLoadingDetail(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setDetailError(null);
      setLoadingDetail(false);
      return;
    }
    setDetail(null);
    void loadDetail(selectedId);
    return () => detailRead.current?.abort();
  }, [selectedId, loadDetail]);

  const selectedConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  const repliesLockedInformOnly = useMemo(() => {
    if (!detail) return false;
    return detail.repliesAllowed === false;
  }, [detail]);

  const hasActiveFilters = filter !== "ALL" || debouncedSearch.length > 0;

  const emptyVariant = useMemo(() => {
    if (conversations.length > 0) return null;
    if (debouncedSearch) return "search" as const;
    if (filter !== "ALL") return "filter" as const;
    if (mailbox !== "INBOX") return "mailbox" as const;
    return "none" as const;
  }, [conversations.length, debouncedSearch, filter, mailbox]);

  function resetFilters() {
    setFilter("ALL");
    setSearch("");
  }

  async function refreshAfterMutation() {
    if (activeList.current !== loadList) {
      await loadMailboxCounts();
      return;
    }
    await loadList("replace");
    await loadMailboxCounts();
    if (selectedId) {
      await loadDetail(selectedId);
    }
  }

  const listChanging = loadingList || search.trim() !== debouncedSearch;

  async function postBulk(action: string) {
    if (bulkInFlight.current || activeList.current !== loadList || listChanging || loadingMore || !selectedIds.size ||
        selectedIds.size > COMMUNICATION_INBOX_BULK_MAX_IDS) return;
    bulkInFlight.current = true;
    setBulkNotice(null);
    setBulkBusy(true);
    setActionError(null);
    try {
      const res = await fetch("/api/communication/inbox/conversations/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationIds: [...selectedIds],
          action,
        }),
      });
      if (!res.ok) throw new Error("bulk");
      const result = (await res.json()) as { updatedCount: number; requestedCount: number };
      if (activeList.current === loadList) {
        setBulkNotice(`${result.updatedCount} von ${result.requestedCount} Konversationen aktualisiert.`);
        setSelectedIds(new Set());
      }
      await refreshAfterMutation();
    } catch {
      if (activeList.current === loadList) {
        setBulkNotice("Aktion nicht bestätigt. Bitte den aktuellen Stand prüfen.");
      }
    } finally {
      bulkInFlight.current = false;
      setBulkBusy(false);
    }
  }

  async function postOrganization(action: string) {
    if (!selectedId || !canManage) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await fetch(
        `/api/communication/inbox/conversations/${selectedId}/organization`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        },
      );
      if (!res.ok) {
        setActionError("Aktion fehlgeschlagen.");
        return;
      }
      await refreshAfterMutation();
    } catch {
      setActionError("Aktion fehlgeschlagen.");
    } finally {
      setActionBusy(false);
    }
  }

  async function postReadState(markAs: "read" | "unread") {
    if (!selectedId) return;
    setActionBusy(true);
    try {
      await fetch(`/api/communication/inbox/conversations/${selectedId}/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAs }),
      });
      setConversations((prev) =>
        prev.map((item) =>
          item.id === selectedId ? { ...item, unread: markAs === "unread" } : item,
        ),
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function toggleStar(conversationId: string, starred: boolean) {
    const res = await fetch(`/api/communication/inbox/conversations/${conversationId}/star`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ starred }),
    }).catch(() => null);
    if (activeList.current !== loadList) return;
    if (!res?.ok) {
      setBulkNotice("Markierung konnte nicht gespeichert werden.");
      return;
    }
    setConversations((prev) =>
      prev.map((item) => (item.id === conversationId ? { ...item, starred } : item)),
    );
    if (mailbox === "STARRED" && !starred) {
      setConversations((prev) => prev.filter((item) => item.id !== conversationId));
      setSelectedIds(prev => {
        const next = new Set(prev);
        next.delete(conversationId);
        return next;
      });
    }
    void loadMailboxCounts();
  }

  useEffect(() => {
    const checkpoint = canReply && replyStorageKey ? readInboxReplyCheckpoint(replyStorageKey) : null;
    setRestoredReply(checkpoint?.conversationId === selectedId &&
      checkpoint?.idempotencyKey !== replyAttempt.current?.idempotencyKey ? checkpoint : null);
  }, [canReply, replyStorageKey, selectedId]);

  const recoveredInThread = restoredReply !== null && restoredReply.conversationId === selectedId;
  const emailReplyTarget = detail?.channel === "EMAIL"
    ? detail.emailReplyTarget
    : undefined;
  const replyDraftElsewhere = replyDraftConversationId !== null && replyDraftConversationId !== selectedId;
  const replyDraftLocked = replySubmitting || replyUnconfirmed || recoveredInThread;

  function editReplyText(value: string) {
    if (!selectedId || replyDraftElsewhere || replyDraftLocked) return;
    setReplyDraftConversationId(value || replyAttachments.length ? selectedId : null);
    setReplyText(value);
    setReplySentConversationId(null);
    setReplyError(null);
  }

  function addAttachmentsToReply(files: File[]) {
    if (!selectedId || replyDraftElsewhere || replyDraftLocked || !files.length) return;
    setReplyDraftConversationId(selectedId);
    setReplySentConversationId(null);
    addReplyAttachments(files);
  }

  function removeAttachmentFromReply(localId: string) {
    if (replyDraftElsewhere || replyDraftLocked) return;
    removeReplyAttachment(localId);
    if (replyAttachments.length === 1 && !replyText) setReplyDraftConversationId(null);
  }

  function clearEditableReply() {
    if (replyDraftLocked || replyDraftElsewhere) return;
    setReplyDraftConversationId(null);
    setReplyText("");
    setReplyAttachments([]);
    setReplyError(null);
    setReplyAttachmentError(null);
  }

  async function submitReply(mode: "SEND" | "STATUS") {
    if (!selectedId || !canReply || replyInFlight.current || replyDraftElsewhere ||
        detail?.id !== selectedId || detail.repliesAllowed === false ||
        detail.mailboxOrganization === "TRASHED") return;
    const previous = replyAttempt.current;
    if (previous && previous.conversationId !== selectedId) return;
    const stored = replyStorageKey ? readInboxReplyCheckpoint(replyStorageKey) : null;
    const restored = !previous && stored?.conversationId === selectedId ? stored : null;
    if (restored) {
      setRestoredReply(restored);
      if (mode === "SEND") return;
    }
    if (mode === "STATUS" && !previous && !restored) return;
    if (mode === "SEND") {
      if (previous && !replyCanRetry) return;
      if (!replyText.trim() && replyAttachmentIds.length === 0) return;
      if (replyAttachmentsPending) {
        setReplyError("Bitte warten Sie, bis alle Anhänge hochgeladen sind, oder entfernen Sie fehlgeschlagene Anhänge.");
        return;
      }
      if (!previous && detail.channel === "EMAIL" && !emailReplyTarget) return;
    }
    const attempt = previous ?? (!restored ? createInboxReplyAttempt(selectedId, crypto.randomUUID(), {
      bodyText: replyText,
      includePersonalSignature: useReplySignature,
      attachmentIds: replyAttachmentIds,
      expectedInboundMessageId: emailReplyTarget?.id,
    }, emailReplyTarget?.address) : null);
    const checkpoint = attempt ?? restored;
    if (!checkpoint) return;
    const requestBody = mode === "STATUS"
      ? JSON.stringify({ operation: "STATUS", idempotencyKey: checkpoint.idempotencyKey })
      : attempt?.requestBody;
    if (!requestBody) return;
    if (attempt) {
      replyAttempt.current = attempt;
      setReplyDraftConversationId(selectedId);
    }
    if (mode === "SEND" && replyStorageKey) rememberInboxReplyCheckpoint(replyStorageKey, checkpoint);
    replyInFlight.current = true;
    setRecoveryNotice(null);
    setReplySubmitting(true);
    setReplySentConversationId(null);
    setReplyError(null);

    let outcome: ReturnType<typeof inboxReplyOutcome> = "unconfirmed";
    try {
      const res = await fetch(`/api/communication/inbox/conversations/${checkpoint.conversationId}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: requestBody,
      });
      outcome = inboxReplyOutcome(res.ok, res.status, await res.json().catch(() => null), Boolean(previous ?? restored));
    } catch {
      // Reuse the same request until the server confirms its result.
    } finally {
      replyInFlight.current = false;
      setReplySubmitting(false);
    }

    const unconfirmed = outcome === "unconfirmed" || outcome === "not-recorded";
    if (restored) {
      if (unconfirmed) {
        setRecoveryNotice({
          conversationId: checkpoint.conversationId,
          text: outcome === "not-recorded"
            ? "Der Versandstatus ist noch offen. Prüfen Sie ihn später erneut."
            : "Der Versand ist noch nicht bestätigt.",
        });
        return;
      }
      if (replyStorageKey) clearInboxReplyCheckpoint(replyStorageKey, checkpoint.idempotencyKey);
      setRestoredReply((current) => current?.idempotencyKey === checkpoint.idempotencyKey ? null : current);
      if (outcome === "sent") {
        setReplySentConversationId(checkpoint.conversationId);
        void refreshAfterMutation();
      } else {
        setRecoveryNotice({ conversationId: checkpoint.conversationId, text: "Die frühere Antwort wurde nicht gesendet." });
      }
      return;
    }
    setReplyUnconfirmed(unconfirmed);
    setReplyCanRetry(mode === "STATUS" && outcome === "not-recorded");
    if (unconfirmed) return;

    replyAttempt.current = null;
    if (replyStorageKey) clearInboxReplyCheckpoint(replyStorageKey, checkpoint.idempotencyKey);
    if (outcome === "sent") {
      setReplyDraftConversationId(null);
      setReplyText("");
      setReplyAttachments([]);
      setReplyAttachmentError(null);
      setReplySentConversationId(checkpoint.conversationId);
      void refreshAfterMutation();
      return;
    }
    if (outcome === "target-changed") {
      setReplyError("Das Antwortziel hat sich geändert. Bitte prüfen Sie den aktuellen Empfänger.");
      void loadDetail(checkpoint.conversationId);
      return;
    }
    if (outcome === "audience-changed") {
      setReplyError("Der Empfängerkreis hat sich geändert. Der Text bleibt hier erhalten. Bitte eine neue Nachricht öffnen.");
      return;
    }
    setReplyError(outcome === "failed"
      ? "Antwort konnte nicht gesendet werden. Der Entwurf bleibt erhalten."
      : "Antwort wurde abgelehnt. Prüfen Sie die Angaben und Ihre Berechtigung.");
  }

  async function updateStatus(status: "OPEN" | "RESOLVED") {
    if (!selectedId || !canManage) return;
    setActionError(null);
    const res = await fetch(`/api/communication/inbox/conversations/${selectedId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) {
      setActionError("Status konnte nicht aktualisiert werden.");
      return;
    }
    await refreshAfterMutation();
  }

  async function updateAssignment(assignedToUserId: string | null) {
    if (!selectedId || !canManage) return;
    setActionError(null);
    const res = await fetch(`/api/communication/inbox/conversations/${selectedId}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignedToUserId }),
    });
    if (!res.ok) {
      setActionError("Zuweisung konnte nicht aktualisiert werden.");
      return;
    }
    await refreshAfterMutation();
  }

  const capabilities: CommunicationInboxCapabilities = {
    currentUserId,
    canReply,
    canManage,
    canSettings,
  };

  const mailboxConversationCount = mailboxCounts[mailbox];
  const hasAnyConversationsInMailbox =
    (typeof mailboxConversationCount === "number" ? mailboxConversationCount : conversations.length) > 0;

  const isTrashed =
    selectedConversation?.mailboxOrganization === "TRASHED" ||
    detail?.mailboxOrganization === "TRASHED";

  return (
    <div
      className={cn(
        "flex flex-col gap-4",
        INBOX_WORKSPACE_HEIGHT_CLASS,
        INBOX_WORKSPACE_HEIGHT_MOBILE_OVERRIDE,
      )}
      data-communication-inbox-workspace
    >
      <CommunicationInboxToolbar
        mailbox={mailbox}
        onMailboxChange={(next) => {
          setMailbox(next);
          setSelectedId(null);
          setMobilePane("list");
        }}
        mailboxCounts={mailboxCounts}
        filter={filter}
        onFilterChange={setFilter}
        search={search}
        onSearchChange={setSearch}
        onResetFilters={resetFilters}
        hasActiveFilters={hasActiveFilters}
        layout={workspacePreference.layout}
        density={workspacePreference.density}
        onLayoutChange={setWorkspaceLayout}
        onDensityChange={setWorkspaceDensity}
        onResetViewDefaults={resetViewDefaults}
        viewPersistError={viewPersistError}
      />

      <CommunicationInboxWorkspaceLayout
        layout={workspacePreference.layout}
        listSplitPercent={workspacePreference.listSplitPercent}
        onListSplitPercentChange={setListSplitPercent}
        onSplitPersist={persistListSplitPercent}
        mobilePane={mobilePane}
        selectedId={selectedId}
        list={
        <CommunicationInboxConversationList
          mailbox={mailbox}
          conversations={conversations}
          selectedId={selectedId}
          selectedIds={selectedIds}
          currentUserId={currentUserId}
          canManage={canManage}
          bulkBusy={bulkBusy}
          loading={listChanging}
          bulkNotice={bulkNotice}
          listError={listError}
          emptyVariant={emptyVariant ?? "none"}
          mailboxEmptyLabel={MAILBOX_EMPTY_LABELS[mailbox]}
          onSelect={(conversationId) => {
            setSelectedId(conversationId);
            setMobilePane("detail");
          }}
          onToggleSelected={(conversationId, checked) => {
            if (bulkBusy || listChanging || loadingMore) return;
            setBulkNotice(null);
            setSelectedIds((prev) => {
              const next = new Set(prev);
              if (checked && next.size >= COMMUNICATION_INBOX_BULK_MAX_IDS) return prev;
              if (checked) next.add(conversationId);
              else next.delete(conversationId);
              return next;
            });
          }}
          onToggleStar={(conversationId, starred) => void toggleStar(conversationId, starred)}
          onSelectAll={(checked) => {
            if (bulkBusy || listChanging || loadingMore) return;
            setBulkNotice(null);
            setSelectedIds(prev => checked ? addLoadedConversations(conversations, prev) : new Set());
          }}
          onResetFilters={resetFilters}
          onBulkArchive={() => void postBulk("ARCHIVE")}
          onBulkRestoreToInbox={() => void postBulk("RESTORE_TO_INBOX")}
          onBulkTrash={() => void postBulk("TRASH")}
          onBulkRestoreFromTrash={() => void postBulk("RESTORE_FROM_TRASH")}
          onBulkMarkRead={() => void postBulk("MARK_READ")}
          onBulkMarkUnread={() => void postBulk("MARK_UNREAD")}
          onBulkStar={() => void postBulk("STAR")}
          onBulkUnstar={() => void postBulk("UNSTAR")}
          onClearSelection={() => {
            setSelectedIds(new Set());
            setBulkNotice(null);
          }}
          visible
          density={workspacePreference.density}
          nextCursor={nextCursor}
          onLoadMore={() => void loadList("append", nextCursor)}
          loadingMore={loadingMore}
        />
        }
        detail={
        <CommunicationInboxConversationDetailPane
          selectedConversationId={selectedId}
          listItem={selectedConversation}
          detail={detail}
          capabilities={capabilities}
          mailbox={mailbox}
          loading={loadingDetail}
          detailError={detailError}
          actionBusy={actionBusy}
          onRetryDetail={() => {
            if (selectedId) {
              void loadDetail(selectedId);
            }
          }}
          replyText={replyDraftElsewhere ? "" : replyText}
          onReplyTextChange={editReplyText}
          replyDraftElsewhere={replyDraftElsewhere}
          onOpenReplyDraft={() => {
            setSelectedId(replyDraftConversationId);
            setMobilePane("detail");
          }}
          onClearReplyDraft={clearEditableReply}
          replyUnconfirmed={!replyDraftElsewhere && (replyUnconfirmed || recoveredInThread)}
          replyRecovered={!replyDraftElsewhere && recoveredInThread}
          replyRecoveryNotice={recoveryNotice?.conversationId === selectedId ? recoveryNotice.text : null}
          replySent={selectedId !== null && selectedId === replySentConversationId}
          replyRecipient={!recoveredInThread && detail?.channel === "EMAIL"
            ? (replyUnconfirmed && !replyDraftElsewhere ? replyAttempt.current?.recipientAddress : null) ?? emailReplyTarget?.address ?? ""
            : null}
          replyUseSignature={useReplySignature}
          onReplyUseSignatureChange={setUseReplySignature}
          replySignatureBody={signatureBody}
          onSendReply={() => void submitReply("SEND")}
          onCheckReplyStatus={() => void submitReply("STATUS")}
          replyCanRetry={!replyDraftElsewhere && !recoveredInThread && replyCanRetry}
          replySubmitting={replySubmitting}
          replyError={replyDraftElsewhere ? null : replyError}
          replyAttachments={replyDraftElsewhere ? [] : replyAttachments}
          replyAttachmentError={replyAttachmentError}
          onReplyAddAttachments={addAttachmentsToReply}
          onReplyRemoveAttachment={removeAttachmentFromReply}
          actionError={actionError}
          replyDisabled={isTrashed || repliesLockedInformOnly}
          repliesLockedInformOnly={repliesLockedInformOnly}
          onBackToList={() => setMobilePane("list")}
          showDesktopBackButton={inboxLayoutIsMasterDetailOnDesktop(workspacePreference.layout)}
          onResolve={() => void updateStatus("RESOLVED")}
          onReopen={() => void updateStatus("OPEN")}
          onAssignToMe={() => void updateAssignment(currentUserId)}
          onUnassign={() => void updateAssignment(null)}
          onToggleStar={() => {
            if (!selectedId || !selectedConversation) return;
            void toggleStar(selectedId, !selectedConversation.starred);
          }}
          onArchive={() => void postOrganization("ARCHIVE")}
          onRestoreToInbox={() => void postOrganization("RESTORE_TO_INBOX")}
          onTrash={() => void postOrganization("TRASH")}
          onRestoreFromTrash={() => void postOrganization("RESTORE_FROM_TRASH")}
          onMarkRead={() => void postReadState("read")}
          onMarkUnread={() => void postReadState("unread")}
          showProcessingToolbar={selectedIds.size === 0}
          visible
          hasAnyConversations={hasAnyConversationsInMailbox}
        />
        }
      />
    </div>
  );
}
