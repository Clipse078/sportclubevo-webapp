"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, MoreHorizontal } from "lucide-react";
import { formatDateTimeCompact } from "@/lib/tenant-runtime/formatters";
import type { TaskTimelineEntryDto } from "@/lib/tasks/task-timeline-types";
import { parseTaskCommentAnchorFromHash } from "@/lib/tasks/task-navigation";
import { CoordinatorAvatar } from "@/components/admin/registrations/WaitingListCoordinatorPicker";
import {
  createTaskCommentAction,
  deleteTaskCommentAction,
  loadTaskTimelineAction,
  updateTaskCommentAction,
} from "@/app/(admin)/dashboard/aufgaben/actions";
import { TaskCommentComposer } from "./TaskCommentComposer";
import { TaskCommentBody } from "./TaskCommentBody";

type Props = {
  followControl?: import('react').ReactNode;
  taskId: string;
  currentUserId: string;
  canCollaborate: boolean;
  locale: string;
  timeZone: string;
};

function timelineEntryKey(entry: TaskTimelineEntryDto): string {
  return entry.id;
}

function CommentActionsMenu({
  onEdit,
  onDelete,
}: {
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
        className="rounded-md p-1 text-[var(--muted)] hover:bg-[var(--surface-2)]"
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

function TimelineEntryItem({
  taskId,
  entry,
  currentUserId,
  canCollaborate,
  locale,
  timeZone,
  onEditComment,
  onDeleteComment,
}: {
  taskId: string;
  entry: TaskTimelineEntryDto;
  currentUserId: string;
  canCollaborate: boolean;
  locale: string;
  timeZone: string;
  onEditComment: (
    commentId: string,
    body: string,
    mentionedUserIds: string[],
  ) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const commentId = entry.kind === "COMMENT" ? entry.id.replace(/^comment:/, "") : null;
  const isAuthor = commentId && entry.actor.userId === currentUserId;
  const showActions = canCollaborate && isAuthor && !entry.isDeleted && entry.kind === "COMMENT";

  return (
    <article
      id={entry.commentAnchorId ?? undefined}
      className="border-b border-[var(--border)]/60 py-3 last:border-b-0 scroll-mt-24"
      data-testid={`task-timeline-entry-${entry.id}`}
    >
      <div className="flex items-start gap-3">
        <CoordinatorAvatar name={entry.actor.displayName} compact />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                {entry.actor.displayName}
              </p>
              <p className="text-[0.7rem] text-[var(--muted)]">
                {formatDateTimeCompact(entry.occurredAt, { locale, timezone: timeZone })}
                {entry.isEdited ? " · Bearbeitet" : ""}
              </p>
            </div>
            {showActions && !editing ? (
              <CommentActionsMenu
                onEdit={() => setEditing(true)}
                onDelete={() => {
                  if (commentId && window.confirm("Kommentar wirklich löschen?")) {
                    void onDeleteComment(commentId);
                  }
                }}
              />
            ) : null}
          </div>

          <div className="mt-1.5 text-sm text-[var(--foreground)]">
            {entry.kind === "AUDIT" ? (
              <div className="space-y-1">
                <p>{entry.title}</p>
                {entry.details.map((line) => (
                  <p key={line} className="text-xs text-[var(--muted)]">
                    {line}
                  </p>
                ))}
              </div>
            ) : entry.isDeleted ? (
              <p className="italic text-[var(--muted)]">Kommentar gelöscht</p>
            ) : editing ? (
              <TaskCommentComposer
                taskId={taskId}
                initialBody={entry.body ?? ""}
                initialMentions={entry.mentions}
                submitLabel="Speichern"
                onCancel={() => setEditing(false)}
                onSubmit={async (payload) => {
                  if (!commentId) return;
                  await onEditComment(commentId, payload.body, payload.mentionedUserIds);
                  setEditing(false);
                }}
              />
            ) : entry.body ? (
              <TaskCommentBody body={entry.body} mentions={entry.mentions} />
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

/** Remounts client timeline state when `taskId` changes (full page or intercept modal). */
export function TaskActivitySection(props: Props) {
  return <TaskActivitySectionBody key={props.taskId} {...props} />;
}

function TaskActivitySectionBody({
  followControl,
  taskId,
  currentUserId,
  canCollaborate,
  locale,
  timeZone,
}: Props) {
  const [historyOnly, setHistoryOnly] = useState(false);
  const [entries, setEntries] = useState<TaskTimelineEntryDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = useRef(0);
  const retryAnchor = useRef<string | null>(null);

  // A confirmed write and the following read are separate operations. Never
  // return a read failure to the composer as a failed submission.
  const refreshTimeline = useCallback(async (anchor: string | null = null, saved = false) => {
    const version = ++request.current;
    retryAnchor.current = anchor;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    try {
      const result = await loadTaskTimelineAction(taskId, null, anchor);
      if (version !== request.current) return;
      if (!result.ok) {
        setEntries([]);
        setNextCursor(null);
        setHasMore(false);
        setError((saved ? "Änderung gespeichert. " : "") + result.message);
        return;
      }
      setEntries([...result.page.entries].reverse());
      setNextCursor(result.page.nextCursor);
      setHasMore(result.page.hasMore);
      if (anchor) {
        requestAnimationFrame(() => {
          if (version !== request.current) return;
          document.getElementById("comment-" + anchor)?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        });
      }
    } catch {
      if (version === request.current) {
        setError((saved ? "Änderung gespeichert. " : "") + "Aktivität konnte nicht geladen werden.");
      }
    } finally {
      if (version === request.current) setLoading(false);
    }
  }, [taskId]);

  const invalidateTimeline = useCallback(() => { request.current++; }, []);
  useEffect(() => {
    void refreshTimeline(parseTaskCommentAnchorFromHash(window.location.hash));
    return invalidateTimeline;
  }, [refreshTimeline, invalidateTimeline]);

  async function loadOlder() {
    if (!nextCursor || loadingMore || loading) return;
    const version = ++request.current;
    setLoadingMore(true);
    setError(null);
    try {
      const result = await loadTaskTimelineAction(taskId, nextCursor);
      if (version !== request.current) return;
      if (!result.ok) {
        setError(result.message);
        return;
      }
      const olderChronological = [...result.page.entries].reverse();
      setEntries(prev => [...olderChronological, ...prev]);
      setNextCursor(result.page.nextCursor);
      setHasMore(result.page.hasMore);
    } catch {
      if (version === request.current) setError("Ältere Einträge konnten nicht geladen werden.");
    } finally {
      if (version === request.current) setLoadingMore(false);
    }
  }

  async function handleCreate(payload: { body: string; mentionedUserIds: string[] }) {
    const result = await createTaskCommentAction(taskId, payload.body, payload.mentionedUserIds);
    if (!result.ok) {
      throw new Error(result.message);
    }
    await refreshTimeline(null, true);
  }

  async function handleEdit(
    commentId: string,
    body: string,
    mentionedUserIds: string[],
  ) {
    const result = await updateTaskCommentAction(taskId, commentId, body, mentionedUserIds);
    if (!result.ok) {
      throw new Error(result.message);
    }
    await refreshTimeline(null, true);
  }

  async function handleDelete(commentId: string) {
    const result = await deleteTaskCommentAction(taskId, commentId).catch(() => ({
      ok: false as const, message: "Löschung nicht bestätigt. Bitte zuerst die Aktivität neu laden.",
    }));
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await refreshTimeline(null, true);
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] px-4 py-3" data-testid="task-activity-section">
      <div className="mb-3 flex flex-wrap items-center gap-x-3"><h2 className="mr-auto text-base font-semibold text-[var(--foreground)]">Aktivität</h2>{followControl}<button type="button" className="min-h-11 text-sm text-[var(--sce-primary)]" aria-pressed={historyOnly} onClick={()=>setHistoryOnly(v=>!v)}>{historyOnly?"Alle Aktivitäten":"Verlauf"}</button></div>

      {canCollaborate ? (
        <div className="mb-2">
          <TaskCommentComposer taskId={taskId} onSubmit={handleCreate} />
        </div>
      ) : null}

      {error ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm" role="alert">
          <span className="min-w-0 flex-1 basis-52 break-words text-[var(--foreground)]">{error}</span>
          <button type="button" className="min-h-11 font-semibold text-[var(--sce-primary)] underline underline-offset-4"
            onClick={() => void refreshTimeline(retryAnchor.current)}>
            Aktivität neu laden
          </button>
        </div>
      ) : null}

      {hasMore ? (
        <div className="mb-3">
          <button
            type="button"
            className="text-xs font-medium text-[var(--primary)] hover:underline disabled:opacity-50"
            disabled={loadingMore || loading}
            onClick={() => void loadOlder()}
            data-testid="task-timeline-load-older"
          >
            {loadingMore ? (
              <span className="inline-flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                Lädt…
              </span>
            ) : (
              "Ältere laden"
            )}
          </button>
        </div>
      ) : null}

      {loading && entries.length === 0 ? (
        <div className="flex items-center gap-2 py-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Aktivität wird geladen…
        </div>
      ) : entries.length === 0 ? (
        !error && <p className="text-sm text-[var(--muted)]">Noch keine Aktivität.</p>
      ) : (
        <div data-testid="task-timeline-list">
          {historyOnly&&!entries.some(e=>e.kind==="AUDIT")&&<p className="text-sm">Keine Änderungen im geladenen Zeitraum.</p>}
          {entries.filter(entry=>!historyOnly||entry.kind==="AUDIT").map((entry) => (
            <TimelineEntryItem
              key={timelineEntryKey(entry)}
              taskId={taskId}
              entry={entry}
              currentUserId={currentUserId}
              canCollaborate={canCollaborate}
              locale={locale}
              timeZone={timeZone}
              onEditComment={handleEdit}
              onDeleteComment={handleDelete}
            />
          ))}
        </div>
      )}
    </section>
  );
}
