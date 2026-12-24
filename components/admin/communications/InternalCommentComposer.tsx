"use client";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

/**
 * COMM-01B — Multiline internal comment composer with @mention autocomplete.
 */

import { useCallback, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useCommentMentions, type Mention } from "@/components/admin/communications/useCommentMentions";
import { PopoverContent } from "@/components/ui/Popover";
import { cn } from "@/lib/cn";
import { MAX_INTERNAL_COMMENT_BODY_LENGTH } from "@/lib/communication/constants";
import { CoordinatorAvatar } from "@/components/admin/registrations/WaitingListCoordinatorPicker";
import type { AssignableUser } from "@/lib/registrations/workflow-types";

type Props = {
  tenantSlug: string;
  mentionTargetType?: import("@prisma/client").CommunicationTargetType;
  mentionTargetId?: string;
  disabled?: boolean;
  submitLabel?: string;
  placeholder?: string;
  initialBody?: string;
  initialMentions?: Mention[];
  onSubmit: (payload: { body: string; mentionedUserIds: string[] }) => Promise<void>;
  onCancel?: () => void;
};

export function InternalCommentComposer({
  tenantSlug,
  mentionTargetType,
  mentionTargetId,
  disabled = false,
  submitLabel = "Kommentieren",
  placeholder = "Kommentar hinzufügen…",
  initialBody = "",
  initialMentions = [],
  onSubmit,
  onCancel,
}: Props) {
  const mirror = useRef<HTMLDivElement>(null);
  const instanceId = useId();
  const listboxId = `mention-listbox-${instanceId}`;
  const anchorRef = useRef<HTMLDivElement>(null);
  const [submitFailed, setSubmitFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const search = useCallback(async (query: string, signal: AbortSignal): Promise<AssignableUser[]> => {
    const params = new URLSearchParams({ q: query });
    if (mentionTargetType && mentionTargetId) {
      params.set("targetType", mentionTargetType);
      params.set("targetId", mentionTargetId);
    }
    const res = await fetch(
      "/api/tenants/" + encodeURIComponent(tenantSlug) + "/communications/mention-candidates?" + params,
      { cache: "no-store", signal },
    );
    const payload = await res.json();
    return res.ok && Array.isArray(payload.candidates) ? payload.candidates : [];
  }, [tenantSlug, mentionTargetId, mentionTargetType]);
  const {
    body, marks, textareaRef, clear, insert, tooLong, updateMentionState, mentionedUserIds,
    mentionOpen, setMentionOpen, candidatesLoading, filteredCandidates, listActiveIndex, setActiveIndex,
  } = useCommentMentions(initialBody, initialMentions, MAX_INTERNAL_COMMENT_BODY_LENGTH, search);
  const trimmedBody = body.trim();
  const canSubmit = !disabled && !submitting && trimmedBody.length > 0;

  const insertMention = (user: AssignableUser) =>
    insert({ userId: user.id, displayName: (user.firstName + " " + user.lastName).trim() });

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitFailed(false);
    setSubmitting(true);
    try {
      await onSubmit({ body: trimmedBody, mentionedUserIds });
      if (!onCancel) {
        clear();
      }
    } catch {
      setSubmitFailed(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div ref={anchorRef} className="relative">
      <div className="relative">
      <textarea
        onScroll={event => { if (mirror.current) mirror.current.scrollTop = event.currentTarget.scrollTop; }}
        style={{ scrollbarGutter: "stable", overflowWrap: "break-word" }}
        ref={textareaRef}
        aria-label={placeholder}
        aria-autocomplete="list"
        aria-controls={filteredCandidates.length ? listboxId : undefined}
        aria-activedescendant={listActiveIndex >= 0 ? listboxId + "-" + listActiveIndex : undefined}
        value={body}
        disabled={disabled || submitting}
        rows={3}
        maxLength={MAX_INTERNAL_COMMENT_BODY_LENGTH}
        placeholder={placeholder}
        onChange={(event) => {
          const nextBody = event.target.value;
          updateMentionState(nextBody, event.target.selectionStart);
        }}
        onClick={(event) => {
          updateMentionState(body, event.currentTarget.selectionStart);
        }}
        onKeyUp={(event) => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
            updateMentionState(body, event.currentTarget.selectionStart);
          }
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (mentionOpen && event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            setMentionOpen(false);
            return;
          }
          if (mentionOpen && filteredCandidates.length > 0) {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((prev) => Math.min(prev + 1, filteredCandidates.length - 1));
              return;
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((prev) => Math.max(prev - 1, 0));
              return;
            }
            if (event.key === "Enter" && !event.shiftKey && listActiveIndex >= 0) {
              event.preventDefault();
              insertMention(filteredCandidates[listActiveIndex]);
              return;
            }
          }

          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            void handleSubmit();
          }
        }}
        className={cn(
          "block w-full resize-none rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:ring-2 focus:ring-[var(--tenant-primary)]/20",
          disabled && "opacity-60",
        )}
      />
      {/* Keep native selection and caret metrics. A stroke adds weight without changing glyph widths. */}
      <div ref={mirror} aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words rounded-[var(--radius-lg)] border border-transparent px-3 py-2.5 text-sm text-transparent"
        style={{scrollbarGutter:"stable",fontFamily:"inherit",color:"transparent"}}>
        {(() => {
          let offset = 0;
          const parts = [...marks].sort((a,b) => a.start-b.start).flatMap(mark => {
            const before = body.slice(offset,mark.start);
            offset = mark.start + mark.displayName.length + 1;
            return [before, <span key={mark.start} style={{color:"var(--foreground)",WebkitTextStroke:"0.65px currentColor",background:"color-mix(in srgb, var(--tenant-primary) 12%, transparent)",borderRadius:4}}>{body.slice(mark.start,offset)}</span>];
          });
          return [...parts,body.slice(offset),"\u200b"];
        })()}
      </div>
      </div>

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
              const label = `${user.firstName} ${user.lastName}`.trim();
              return (
                <li key={user.id} id={listboxId + "-" + index} role="option" aria-selected={index === listActiveIndex}>
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => insertMention(user)}
                    className={cn(
                      "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-[var(--surface-2)]",
                      index === listActiveIndex && "bg-[var(--sce-accent-subtle)] ring-1 ring-inset ring-[var(--sce-accent)]",
                    )}
                  >
                    <CoordinatorAvatar name={label} compact />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[var(--foreground)]">{label}</p>
                      <p className="truncate text-xs text-[var(--muted)]">{user.email}</p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>

      {submitFailed && (
        <p className="mt-2 text-sm text-[var(--sce-danger)]" role="alert">
          Speichern nicht bestätigt. Dein Text bleibt erhalten. Bitte vor dem erneuten Senden den Verlauf prüfen.
        </p>
      )}
      <div className="mt-2 flex items-center justify-end gap-2">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="min-h-11 rounded-xl px-3 py-2 text-sm font-semibold text-[var(--muted)] hover:text-[var(--foreground)]"
          >
            Abbrechen
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={!canSubmit}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--sce-primary)] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ProductDomainSceIcon name="publish" size={12} className="h-3.5 w-3.5" />}
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
