"use client";

/**
 * COMM-01B — Shared internal comments workspace for registration lifecycle drawers.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Lock, MoreHorizontal } from "lucide-react";
import { CommunicationSceIcon } from "@/components/icons/domain-sce-icon-components";
import type { CommunicationTargetType } from "@prisma/client";
import { cn } from "@/lib/cn";
import { formatDateTimeCompact } from "@/lib/tenant-runtime/formatters";
import type { EnrichedInternalComment } from "@/lib/communication/comment-enrichment";
import { REGISTRATION_DRAWER_TAB_CONTENT_CLASS } from "@/components/admin/registrations/drawer-tab-layout";
import { CoordinatorAvatar } from "@/components/admin/registrations/WaitingListCoordinatorPicker";
import { CommentBody } from "./CommentBody";
import { InternalCommentComposer } from "./InternalCommentComposer";

type Props = {
  tenantSlug: string;
  targetType: CommunicationTargetType;
  targetId: string;
  canEdit: boolean;
  currentUserId: string | null;
  locale?: string;
  timezone?: string;
  enabled?: boolean;
};

type ThreadResponse = { thread?: { id: string } };
type CommentsResponse = { comments?: EnrichedInternalComment[]; nextCursor?: string | null };
type CommentResponse = { comment?: EnrichedInternalComment };

function CommentActionsMenu({
  onEdit,
  onDelete }: {
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="rounded-md p-1 text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
        aria-label="Kommentar-Aktionen"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-[80] mt-1 min-w-[140px] overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1 shadow-[var(--shadow-lg)]">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onEdit();
            }}
            className="block w-full px-3 py-2 text-left text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)]"
          >
            Bearbeiten
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
            className="block w-full px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
          >
            Löschen
          </button>
        </div>
      ) : null}
    </div>
  );
}

function CommentItem({
  comment,
  canEdit,
  currentUserId,
  locale,
  timezone,
  onEdit,
  onDelete }: {
  comment: EnrichedInternalComment;
  canEdit: boolean;
  currentUserId: string | null;
  locale: string;
  timezone: string;
  onEdit: (comment: EnrichedInternalComment) => void;
  onDelete: (comment: EnrichedInternalComment) => void;
}) {
  const isAuthor = !!currentUserId && comment.authorUserId === currentUserId;
  const showActions = canEdit && isAuthor && !comment.isDeleted;

  return (
    <article className="border-b border-[var(--border)] py-4 last:border-b-0">
      <div className="flex items-start gap-3">
        <CoordinatorAvatar name={comment.authorDisplayName} compact />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                {comment.authorDisplayName}
              </p>
              <p className="text-[0.7rem] text-[var(--muted)]">
                {formatDateTimeCompact(comment.createdAt, { locale, timezone })}
                {comment.isEdited ? " · bearbeitet" : ""}
              </p>
            </div>
            {showActions ? (
              <CommentActionsMenu
                onEdit={() => onEdit(comment)}
                onDelete={() => onDelete(comment)}
              />
            ) : null}
          </div>

          <div className="mt-2">
            {comment.isDeleted ? (
              <p className="text-sm italic text-[var(--muted)]">Kommentar gelöscht</p>
            ) : (
              <CommentBody body={comment.body ?? ""} mentions={comment.mentions} />
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export function InternalCommentsPanel(props: Props) {
  if (props.enabled === false) return null;
  // A late response must never replace a different record's comments or draft.
  const key = JSON.stringify([props.tenantSlug, props.targetType, props.targetId, props.currentUserId, props.canEdit]);
  return <CommentsForTarget key={key} {...props} />;
}

function CommentsForTarget({
  tenantSlug,
  targetType,
  targetId,
  canEdit,
  currentUserId,
  locale = "de-CH",
  timezone = "Europe/Zurich",
}: Props) {
  const [threadId, setThreadId] = useState<string | null>(null);
  const [comments, setComments] = useState<EnrichedInternalComment[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [earlierError, setEarlierError] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingComment, setEditingComment] = useState<EnrichedInternalComment | null>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

  const latestRead = useRef(0);
  const loadComments = useCallback(
    async (resolvedThreadId: string, signal?: AbortSignal, before?: string) => {
      const read = ++latestRead.current;
      const res = await fetch(
        `/api/tenants/${encodeURIComponent(tenantSlug)}/communications/threads/${encodeURIComponent(resolvedThreadId)}/comments${before ? `?before=${encodeURIComponent(before)}` : ""}`,
        { cache: "no-store", signal },
      );
      const payload = (await res.json()) as CommentsResponse & { error?: string };
      if (!res.ok) {
        throw new Error(payload.error ?? "Kommentare konnten nicht geladen werden.");
      }
      if (!Array.isArray(payload.comments)) throw new Error("Kommentare konnten nicht geladen werden.");
      if (!signal?.aborted && read === latestRead.current) {
        const page = payload.comments;
        setComments(current => before ? [...page.filter(item => !current?.some(existing => existing.id === item.id)), ...(current ?? [])] : page);
        setNextCursor(payload.nextCursor ?? null);
      }
    },
    [tenantSlug],
  );

  const loadThread = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const getRes = await fetch(
        `/api/tenants/${encodeURIComponent(tenantSlug)}/communications/threads?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`,
        { cache: "no-store", signal },
      );

      let resolvedThreadId: string | null = null;

      if (getRes.ok) {
        const getPayload = (await getRes.json()) as ThreadResponse;
        resolvedThreadId = getPayload.thread?.id ?? null;
        if (!resolvedThreadId) throw new Error("Kommentare konnten nicht geladen werden.");
      } else if (getRes.status !== 404) {
        throw new Error("Kommentare konnten nicht geladen werden.");
      }

      if (signal?.aborted) return;
      if (!resolvedThreadId) {
        setThreadId(null);
        setComments([]);
        return;
      }

      setThreadId(resolvedThreadId);
      await loadComments(resolvedThreadId, signal);
    } catch (loadError) {
      if (signal?.aborted) return;
      setError(loadError instanceof Error ? loadError.message : "Kommentare konnten nicht geladen werden.");
      setComments([]);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [loadComments, targetId, targetType, tenantSlug]);

  useEffect(() => {
    const controller = new AbortController();
    void loadThread(controller.signal);
    return () => controller.abort();
  }, [loadThread]);

  useEffect(() => {
    if (!comments?.length || targetType === "PERSON") return;
    listEndRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }, [comments?.length, targetType]);

  const mutateComment = async (
    method: "POST" | "PATCH" | "DELETE",
    payload?: { body: string; mentionedUserIds: string[] },
    commentId?: string,
  ) => {
    // Opening an empty conversation is read-only, even for editors.
    let destination = threadId;
    if (!destination && method === "POST" && canEdit) {
      const created = await fetch(
        "/api/tenants/" + encodeURIComponent(tenantSlug) + "/communications/threads",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetType, targetId }),
        },
      );
      const result = (await created.json()) as ThreadResponse;
      if (!created.ok || !result.thread?.id) throw new Error("Thread konnte nicht erstellt werden.");
      destination = result.thread.id;
      setThreadId(destination);
    }
    if (!destination || !canEdit) throw new Error("Keine Berechtigung.");

    const url =
      method === "POST"
        ? `/api/tenants/${encodeURIComponent(tenantSlug)}/communications/threads/${encodeURIComponent(destination)}/comments`
        : `/api/tenants/${encodeURIComponent(tenantSlug)}/communications/threads/${encodeURIComponent(destination)}/comments/${encodeURIComponent(commentId ?? "")}`;

    const res = await fetch(url, {
      method,
      headers: method === "DELETE" ? undefined : { "Content-Type": "application/json" },
      body:
        method === "DELETE"
          ? undefined
          : JSON.stringify({
              body: payload?.body,
              mentionedUserIds: payload?.mentionedUserIds ?? [] }) });

    const responsePayload = (await res.json()) as (CommentsResponse | CommentResponse) & {
      error?: string;
    };

    if (!res.ok) {
      throw new Error(responsePayload.error ?? "Kommentar konnte nicht gespeichert werden.");
    }

    if (!("comment" in responsePayload) || !responsePayload.comment) {
      throw new Error("Änderung nicht bestätigt.");
    }
    const saved = responsePayload.comment;
    if (saved.threadId !== destination) throw new Error("Änderung nicht bestätigt.");
    // The confirmed response remains visible even when the following refresh fails.
    setComments(current => {
      const list = current ?? [];
      return list.some(item => item.id === saved.id)
        ? list.map(item => item.id === saved.id ? saved : item)
        : [...list, saved];
    });
    if (method === "PATCH") setEditingComment(null);
    setRefreshFailed(false);
    try {
      await loadComments(destination);
    } catch {
      // The write succeeded. A retry must only reload, never send it again.
      setRefreshFailed(true);
    }
  };

  return (
    <div className={cn(REGISTRATION_DRAWER_TAB_CONTENT_CLASS, "flex min-h-[280px] flex-col")}>
      <div className="mb-4 flex items-start gap-2 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5">
        <Lock className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-[var(--muted)]" aria-hidden />
        <div>
          <p className="text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
            Nur intern
          </p>
          <p className="text-xs text-[var(--text-2)]">
            Interne Kommentare sind nur für berechtigte Vereinsnutzer sichtbar.
          </p>
        </div>
      </div>

      {refreshFailed && threadId && (
        <div className="mb-3 text-sm" role="alert">
          Änderung gespeichert. Kommentare konnten nicht aktualisiert werden.
          <button type="button" className="ml-2 underline" onClick={async () => {
            try {
              await loadComments(threadId);
              setRefreshFailed(false);
            } catch {
              setRefreshFailed(true);
            }
          }}>Erneut versuchen</button>
        </div>
      )}
      {deleteError && <p role="alert">Löschen nicht bestätigt. Bitte Verlauf prüfen.</p>}
      {loading ? (
        <div role="status" className="flex flex-1 items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Wird geladen…
        </div>
      ) : error ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <p className="text-sm text-red-600">{error}</p>
          <button
            type="button"
            onClick={() => void loadThread()}
            className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-2)]"
          >
            Erneut versuchen
          </button>
        </div>
      ) : (
        <>
          <div className="flex-1">
            {nextCursor && threadId ? <div className="mb-2">
              <button type="button" disabled={loadingEarlier} className="min-h-11 text-sm font-semibold text-[var(--sce-primary)] hover:underline" onClick={async () => {
                setLoadingEarlier(true); setEarlierError(false);
                try { await loadComments(threadId, undefined, nextCursor); }
                catch { setEarlierError(true); }
                finally { setLoadingEarlier(false); }
              }}>{loadingEarlier ? "Wird geladen…" : "Ältere Kommentare laden"}</button>
              {earlierError ? <p role="alert" className="text-sm text-red-600">Ältere Kommentare konnten nicht geladen werden.</p> : null}
            </div> : null}
            {comments && comments.length > 0 ? (
              <div>
                {comments.map((comment) =>
                  editingComment?.id === comment.id ? (
                    <div key={comment.id} className="border-b border-[var(--border)] py-4">
                      <InternalCommentComposer
                        tenantSlug={tenantSlug}
                        mentionTargetType={targetType}
                        mentionTargetId={targetId}
                        initialBody={comment.body ?? ""}
                        initialMentions={comment.mentions.map(({ mentionedUserId, displayName }) => ({ userId: mentionedUserId, displayName }))}
                        submitLabel="Speichern"
                        onCancel={() => setEditingComment(null)}
                        onSubmit={async (payload) => {
                          await mutateComment("PATCH", payload, comment.id);
                        }}
                      />
                    </div>
                  ) : (
                    <CommentItem
                      key={comment.id}
                      comment={comment}
                      canEdit={canEdit}
                      currentUserId={currentUserId}
                      locale={locale}
                      timezone={timezone}
                      onEdit={setEditingComment}
                      onDelete={async (target) => {
                        setDeleteError(false);
                        try {
                          await mutateComment("DELETE", undefined, target.id);
                        } catch {
                          setDeleteError(true);
                        }
                      }}
                    />
                  ),
                )}
                <div ref={listEndRef} />
              </div>
            ) : (
              <div className="flex min-h-[120px] flex-col items-center justify-center text-center">
                <CommunicationSceIcon className="mb-2 h-5 w-5 text-[var(--muted)]" />
                <p className="text-sm text-[var(--muted)]">Noch keine internen Kommentare.</p>
              </div>
            )}
          </div>

          {canEdit && !editingComment ? (
            <div className="mt-4 border-t border-[var(--border)] pt-4">
              <InternalCommentComposer
                tenantSlug={tenantSlug}
                placeholder={targetType === "PERSON" ? "Interner Kommentar · @Name zum Erwähnen" : undefined}
                mentionTargetType={targetType}
                mentionTargetId={targetId}
                onSubmit={async (payload) => {
                  await mutateComment("POST", payload);
                }}
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
