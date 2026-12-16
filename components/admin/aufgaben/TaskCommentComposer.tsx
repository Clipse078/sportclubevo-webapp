"use client";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import { useCallback, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useCommentMentions, type Mention } from "@/components/admin/communications/useCommentMentions";
import { PopoverContent } from "@/components/ui/Popover";
import { cn } from "@/lib/cn";
import { MAX_TASK_COMMENT_BODY_LENGTH } from "@/lib/tasks/constants";
import { CoordinatorAvatar } from "@/components/admin/registrations/WaitingListCoordinatorPicker";
import { searchTaskMentionCandidatesAction } from "@/app/(admin)/dashboard/aufgaben/actions";

type MentionCandidate = {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  displayName: string;
};

type Props = {
  taskId: string;
  disabled?: boolean;
  placeholder?: string;
  initialBody?: string;
  initialMentions?: Mention[];
  submitLabel?: string;
  onSubmit: (payload: { body: string; mentionedUserIds: string[] }) => Promise<void>;
  onCancel?: () => void;
};

export function TaskCommentComposer({
  taskId,
  disabled = false,
  placeholder = "Kommentar schreiben…",
  initialBody = "",
  initialMentions = [],
  submitLabel = "Senden",
  onSubmit,
  onCancel,
}: Props) {
  const instanceId = useId();
  const listboxId = `task-mention-listbox-${instanceId}`;
  const anchorRef = useRef<HTMLDivElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const search = useCallback(async (query: string): Promise<MentionCandidate[]> => {
    const result = await searchTaskMentionCandidatesAction(taskId, query);
    return result.ok ? result.options : [];
  }, [taskId]);
  const {
    body, textareaRef, clear, insert, tooLong, updateMentionState, mentionedUserIds,
    mentionOpen, setMentionOpen, candidatesLoading, filteredCandidates, listActiveIndex, setActiveIndex,
  } = useCommentMentions(initialBody, initialMentions, MAX_TASK_COMMENT_BODY_LENGTH, search);
  const trimmed = body.trim();
  const canSubmit = !disabled && !submitting && trimmed.length > 0;

  const insertMention = (user: MentionCandidate) =>
    insert({ userId: user.userId, displayName: user.displayName.trim() || (user.firstName + " " + user.lastName).trim() });

  async function handleSubmit() {
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({ body: trimmed, mentionedUserIds });
      if (!onCancel) {
        clear();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kommentar konnte nicht gespeichert werden.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-2" data-testid="task-comment-composer">
      <div ref={anchorRef} className="relative">
        <textarea
          ref={textareaRef}
          aria-label={placeholder}
          aria-autocomplete="list"
          aria-controls={filteredCandidates.length ? listboxId : undefined}
          aria-activedescendant={listActiveIndex >= 0 ? listboxId + "-" + listActiveIndex : undefined}
          className="fca-input min-h-[4.5rem] w-full resize-y text-sm"
          placeholder={placeholder}
          value={body}
          maxLength={MAX_TASK_COMMENT_BODY_LENGTH}
          disabled={disabled || submitting}
          onChange={(e) => {
            updateMentionState(e.target.value, e.target.selectionStart);
          }}
          onClick={(e) => updateMentionState(body, e.currentTarget.selectionStart)}
          onKeyUp={(e) => {
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
              updateMentionState(body, e.currentTarget.selectionStart);
            }
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (mentionOpen && e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setMentionOpen(false);
              return;
            }
            if (mentionOpen && filteredCandidates.length > 0) {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((prev) => Math.min(prev + 1, filteredCandidates.length - 1));
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((prev) => Math.max(prev - 1, 0));
                return;
              }
              if (e.key === "Enter" && !e.shiftKey && listActiveIndex >= 0) {
                e.preventDefault();
                insertMention(filteredCandidates[listActiveIndex]!);
                return;
              }
            }
          }}
          data-testid="task-comment-composer-input"
        />

        {tooLong && <p role="alert">Zu wenig Platz für diese Erwähnung. Bitte Text kürzen.</p>}
        <PopoverContent
          open={mentionOpen && (filteredCandidates.length > 0 || candidatesLoading)}
          onOpenChange={setMentionOpen}
          anchorRef={anchorRef}
          floatingLayer="composer"
          surfaceVariant="sce-light"
          matchAnchorWidth
          maxHeight={240}
          className="max-w-[min(26rem,calc(100vw-32px))]"
        >
          {candidatesLoading ? (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-[var(--muted)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Suche…
            </div>
          ) : (
            <ul data-sce-theme="white" id={listboxId} role="presentation" className="px-1 text-[var(--foreground)]">
              {filteredCandidates.map((user, index) => {
                const label = user.displayName.trim() || `${user.firstName} ${user.lastName}`.trim();
                return (
                  <li key={user.userId} id={listboxId + "-" + index} role="option" aria-selected={index === listActiveIndex}>
                    <button
                      type="button"
                      tabIndex={-1}
                      className={cn(
                        "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-[var(--surface-2)]",
                        index === listActiveIndex && "bg-[var(--sce-accent-subtle)] ring-1 ring-inset ring-[var(--sce-accent)]",
                      )}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => insertMention(user)}
                    >
                      <CoordinatorAvatar name={label} compact />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{label}</span>
                        <span className="block truncate text-xs text-[var(--muted)]">{user.email}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </PopoverContent>
      </div>

      {error ? (
        <p className="text-xs text-red-600" data-testid="task-comment-composer-error">
          {error}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        {onCancel ? (
          <button
            type="button"
            className="min-h-11 rounded-xl px-3 py-2 text-sm font-medium text-[var(--muted)] hover:bg-[var(--surface-2)]"
            onClick={onCancel}
            disabled={submitting}
          >
            Abbrechen
          </button>
        ) : null}
        <button
          type="button"
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--sce-primary)] px-4 py-2 text-sm font-semibold text-white",
            !canSubmit && "opacity-50",
          )}
          disabled={!canSubmit}
          onClick={() => void handleSubmit()}
          data-testid="task-comment-composer-submit"
        >
          {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
          <ProductDomainSceIcon name="publish" size={12} className="h-3.5 w-3.5" />
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
