"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import Link from "next/link";
import TeamWorkspaceFormalComposer from "./TeamWorkspaceFormalComposer";
import type { TeamCommunicationWorkspaceData, TeamWorkspaceDraft } from "@/lib/communication/team/team-workspace-draft-types";
import type { TeamChatMessageDto, TeamChatReplyPreviewDto } from "@/lib/communication/team/team-chat-service";
import type { TeamCommunicationEngagementSummary } from "@/lib/communication/team/team-formal-communication-service";
import { TeamChatComposer } from "@/components/admin/teams/communication/TeamChatComposer";
import { TeamFormalCommunicationComposer } from "@/components/admin/teams/communication/TeamFormalCommunicationComposer";
import { TeamCommunicationTimelineItem } from "@/components/admin/teams/communication/TeamCommunicationTimelineItem";
import { TeamAcknowledgementSummary } from "@/components/admin/teams/communication/TeamAcknowledgementSummary";
import {
  acknowledgeTeamCommunicationAction,
  loadOlderTeamChatMessagesAction,
  markTeamChatReadAction,
  sendTeamAlertAction,
  sendTeamAnnouncementAction,
  sendTeamChatMessageAction,
  sendTeamPollAction,
  sendTeamRequestAction,
  submitTeamPollResponseAction,
  claimTeamRequestSlotAction,
  unclaimTeamRequestSlotAction,
  closeTeamRequestAction,
  closeTeamPollAction,
  selectDatePollWinnerAction,
  createEventFromDatePollAction,
  toggleTeamChatReactionAction,
  remindPollNonRespondersAction,
  remindRequestNonRespondersAction,
  remindRequestOpenCapacityAction,
} from "@/app/(admin)/dashboard/teams/[teamId]/kommunikation/actions";
import { TeamPollComposer } from "@/components/admin/teams/communication/TeamPollComposer";
import { TeamRequestComposer } from "@/components/admin/teams/communication/TeamRequestComposer";

type ComposerMode = "MESSAGE" | "ANNOUNCEMENT" | "ALERT" | "POLL" | "DATE_POLL" | "REQUEST";

type Props = {
  teamId: string;
  initialMessages: TeamChatMessageDto[];
  initialOlderCursor: string | null;
  initialHasMoreOlder: boolean;
  canSend: boolean;
  viewerPersonId: string | null;
  focusCommunicationId?: string | null;
  initialUnreadCount: number;
  focusEngagementSummary?: TeamCommunicationEngagementSummary | null;
  workspace?: TeamCommunicationWorkspaceData;
};

function senderLabel(message: TeamChatMessageDto): string {
  if (!message.senderPerson) return "Unbekannt";
  return `${message.senderPerson.firstName} ${message.senderPerson.lastName}`.trim();
}

function formatTime(iso: string | null, fallback: string): string {
  return new Date(iso ?? fallback).toLocaleString("de-CH", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TeamChatView({
  teamId,
  initialMessages,
  initialOlderCursor,
  initialHasMoreOlder,
  canSend,
  viewerPersonId,
  focusCommunicationId,
  initialUnreadCount,
  focusEngagementSummary,
  workspace,
}: Props) {
  const [messages, setMessages] = useState(initialMessages);
  const [olderCursor, setOlderCursor] = useState(initialOlderCursor);
  const [hasMoreOlder, setHasMoreOlder] = useState(initialHasMoreOlder);
  const [replyTo, setReplyTo] = useState<TeamChatReplyPreviewDto | null>(null);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [composerMode, setComposerMode] = useState<ComposerMode>(workspace?.draftOnly ? "ANNOUNCEMENT" : "MESSAGE");
  const [drafts, setDrafts] = useState(workspace?.drafts ?? []);
  function onDraftSaved(draft: TeamWorkspaceDraft) {
    setDrafts(current => [draft, ...current.filter(item => item.id !== draft.id)].slice(0, 25));
  }
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  const scrollToEnd = useCallback(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  useEffect(() => {
    void markTeamChatReadAction(teamId).then((result) => {
      if (result.ok) setUnreadCount(0);
    });
  }, [teamId]);

  useEffect(() => {
    if (focusCommunicationId) {
      const el = document.querySelector(`[data-communication-id="${focusCommunicationId}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.classList.add("ring-2", "ring-[var(--accent)]");
    } else if (!workspace?.draftOnly) {
      scrollToEnd();
    }
  }, [focusCommunicationId, scrollToEnd, workspace?.draftOnly]);

  const refreshAfterSend = useCallback(() => {
    setReplyTo(null);
    window.location.reload();
  }, []);

  const focusedMessage = focusCommunicationId
    ? messages.find((m) => m.id === focusCommunicationId)
    : undefined;

  return (
    <div className={workspace ? "grid min-w-0 w-full gap-4 " + (workspace.documents !== null ? "xl:grid-cols-[minmax(0,1fr)_minmax(220px,0.38fr)]" : "") : "mx-auto w-full max-w-2xl"} data-testid="team-chat-view">
      <div className="min-w-0 space-y-3">
      <div className="flex flex-col gap-3 px-1 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[var(--foreground)]">Team-Kommunikation</h2>
          <p className="text-sm text-[var(--text-2)]">
            Chat, Mitteilungen, Alarme, Umfragen und Helfereinsätze im Team
          </p>
        </div>
        {unreadCount > 0 ? (
          <span
            className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-medium text-white"
            data-testid="team-chat-unread-badge"
          >
            {unreadCount} ungelesen
          </span>
        ) : null}
      </div>

      {workspace?.draftOnly && canSend && <p role="status" data-testid="team-workspace-draft-only" className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm">In dieser Testumgebung können Entwürfe gespeichert werden. Veröffentlichung und Versand sind gesperrt.</p>}
      {canSend ? (
        <div
          className="mb-3 flex flex-wrap gap-2"
          role="tablist"
          aria-label="Kommunikationstyp"
          data-testid="team-communication-type-selector"
        >
          {(
            [
              ["MESSAGE", "Nachricht"],
              ["ANNOUNCEMENT", "Mitteilung"],
              ["ALERT", "Alarm"],
              ["POLL", "Umfrage"],
              ["DATE_POLL", "Terminumfrage"],
              ["REQUEST", "Helfereinsatz"],
            ] as const
          ).filter(([mode]) => !workspace?.draftOnly || mode === "ANNOUNCEMENT" || mode === "ALERT").map(([mode, label]) => (
            <Button
              key={mode}
              type="button"
              size="sm"
              variant={composerMode === mode ? "primary" : "secondary"}
              data-testid={`team-comm-mode-${mode.toLowerCase()}`}
              onClick={() => setComposerMode(mode)}
            >
              {label}
            </Button>
          ))}
        </div>
      ) : null}

      {focusEngagementSummary ? (
        <div className="mb-3">
          <TeamAcknowledgementSummary summary={focusEngagementSummary} />
        </div>
      ) : null}

      {focusedMessage && (focusedMessage.kind === "ANNOUNCEMENT" || focusedMessage.kind === "ALERT") ? (
        <div
          className="mb-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-sm"
          data-testid="team-formal-detail-panel"
        >
          <p className="text-xs uppercase tracking-wide text-[var(--text-2)]">Detail</p>
          {focusedMessage.subject ? (
            <p className="mt-1 font-semibold">{focusedMessage.subject}</p>
          ) : null}
          <p className="mt-2 whitespace-pre-wrap text-[var(--foreground)]">{focusedMessage.bodyText}</p>
        </div>
      ) : null}

      <div
        className="flex max-h-[min(70vh,640px)] min-h-[280px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
        data-testid="team-chat-stream"
      >
        {hasMoreOlder ? (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pending}
              data-testid="team-chat-load-older"
              onClick={() =>
                startTransition(async () => {
                  const result = await loadOlderTeamChatMessagesAction(teamId, olderCursor);
                  if (result.ok) {
                    setMessages((prev) => [...result.messages, ...prev]);
                    setOlderCursor(result.nextOlderCursor);
                    setHasMoreOlder(result.hasMoreOlder);
                  }
                })
              }
            >
              Ältere Nachrichten
            </Button>
          </div>
        ) : null}

        {messages.length === 0 ? (
          <p
            className="py-12 text-center text-sm text-[var(--text-2)]"
            data-testid="team-chat-empty-state"
          >
            Noch keine Kommunikation. {canSend ? "Starten Sie mit einer Nachricht oder Mitteilung." : ""}
          </p>
        ) : (
          messages.map((message) => {
            const isOwn =
              viewerPersonId !== null && message.senderPerson?.id === viewerPersonId;
            return (
              <TeamCommunicationTimelineItem
                key={message.id}
                message={message}
                teamId={teamId}
                isOwn={isOwn}
                canSend={canSend}
                pending={pending}
                senderLabel={senderLabel(message)}
                formatTime={formatTime}
                onReply={setReplyTo}
                onToggleReaction={(communicationId, reactionKey, active) =>
                  startTransition(async () => {
                    await toggleTeamChatReactionAction(teamId, communicationId, reactionKey, active);
                    window.location.reload();
                  })
                }
                onAcknowledge={(communicationId) =>
                  startTransition(async () => {
                    const result = await acknowledgeTeamCommunicationAction(teamId, communicationId);
                    if (result.ok) window.location.reload();
                  })
                }
                onSubmitPollResponse={(communicationId, optionIds) =>
                  startTransition(async () => {
                    const result = await submitTeamPollResponseAction(
                      teamId,
                      communicationId,
                      optionIds,
                    );
                    if (result.ok) window.location.reload();
                  })
                }
                onClosePoll={(communicationId) =>
                  startTransition(async () => {
                    const result = await closeTeamPollAction(teamId, communicationId);
                    if (result.ok) window.location.reload();
                  })
                }
                onSelectDatePollWinner={(communicationId, optionId) =>
                  startTransition(async () => {
                    const result = await selectDatePollWinnerAction(
                      teamId,
                      communicationId,
                      optionId,
                    );
                    if (result.ok) window.location.reload();
                  })
                }
                onCreateEventFromDatePoll={(communicationId) =>
                  startTransition(async () => {
                    const result = await createEventFromDatePollAction(teamId, communicationId);
                    if (result.ok) window.location.reload();
                  })
                }
                onClaimRequestSlot={(communicationId, slotId) =>
                  startTransition(async () => {
                    const result = await claimTeamRequestSlotAction(teamId, communicationId, slotId);
                    if (result.ok) window.location.reload();
                  })
                }
                onUnclaimRequestSlot={(communicationId, slotId) =>
                  startTransition(async () => {
                    const result = await unclaimTeamRequestSlotAction(teamId, communicationId, slotId);
                    if (result.ok) window.location.reload();
                  })
                }
                onCloseRequest={(communicationId) =>
                  startTransition(async () => {
                    const result = await closeTeamRequestAction(teamId, communicationId);
                    if (result.ok) window.location.reload();
                  })
                }
                onRemindPollNonResponders={(communicationId) =>
                  startTransition(async () => {
                    const result = await remindPollNonRespondersAction(teamId, communicationId);
                    if (result.ok) window.location.reload();
                  })
                }
                onRemindRequestNonResponders={(communicationId) =>
                  startTransition(async () => {
                    const result = await remindRequestNonRespondersAction(teamId, communicationId);
                    if (result.ok) window.location.reload();
                  })
                }
                onRemindRequestOpenCapacity={(communicationId) =>
                  startTransition(async () => {
                    const result = await remindRequestOpenCapacityAction(teamId, communicationId);
                    if (result.ok) window.location.reload();
                  })
                }
              />
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {canSend && composerMode === "MESSAGE" ? (
        <TeamChatComposer
          teamId={teamId}
          replyTo={replyTo}
          onClearReply={() => setReplyTo(null)}
          onSent={() => void refreshAfterSend()}
          onSend={async (payload) => sendTeamChatMessageAction(teamId, payload)}
        />
      ) : null}

      {canSend && workspace && (composerMode === "ANNOUNCEMENT" || composerMode === "ALERT") ? (
        <TeamWorkspaceFormalComposer key={composerMode} teamId={teamId} mode={composerMode} teamName={workspace.teamName}
          seasonName={workspace.seasonName} draftOnly={workspace.draftOnly} drafts={drafts} onSaved={onDraftSaved} onPublished={() => void refreshAfterSend()}/>
      ) : null}

      {canSend && !workspace && composerMode === "ANNOUNCEMENT" ? (
        <TeamFormalCommunicationComposer
          teamId={teamId}
          mode="ANNOUNCEMENT"
          onSent={() => void refreshAfterSend()}
          onSend={async (payload) => sendTeamAnnouncementAction(teamId, payload)}
        />
      ) : null}

      {canSend && !workspace && composerMode === "ALERT" ? (
        <TeamFormalCommunicationComposer
          teamId={teamId}
          mode="ALERT"
          onSent={() => void refreshAfterSend()}
          onSend={async (payload) => sendTeamAlertAction(teamId, payload)}
        />
      ) : null}

      {canSend && composerMode === "POLL" ? (
        <TeamPollComposer
          teamId={teamId}
          mode="POLL"
          onSent={() => void refreshAfterSend()}
          onSend={async (payload) =>
            sendTeamPollAction(teamId, { ...payload, kind: "POLL" })
          }
        />
      ) : null}

      {canSend && composerMode === "DATE_POLL" ? (
        <TeamPollComposer
          teamId={teamId}
          mode="DATE_POLL"
          onSent={() => void refreshAfterSend()}
          onSend={async (payload) =>
            sendTeamPollAction(teamId, { ...payload, kind: "DATE_POLL" })
          }
        />
      ) : null}

      {canSend && composerMode === "REQUEST" ? (
        <TeamRequestComposer
          teamId={teamId}
          onSent={() => void refreshAfterSend()}
          onSend={async (payload) => {
            const result = await sendTeamRequestAction(teamId, payload);
            return result.ok ? { ok: true } : { ok: false, message: result.message };
          }}
        />
      ) : null}
      </div>
      {workspace && workspace.documents !== null && (
        <aside aria-label="Teamdokumente" data-testid="team-workspace-documents" className="min-w-0 self-start overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <h3 className="border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-base font-semibold">Teamdokumente</h3>
          <div className="space-y-3 p-4">
            {workspace.documents.length === 0 ? <p className="text-sm text-[var(--text-2)]">Keine Dokumente vorhanden.</p> :
              <ul className="divide-y divide-[var(--border)]">{workspace.documents.map(doc => <li key={doc.id}>
                <Link prefetch={false} data-testid={"team-workspace-document-"+doc.id} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2 text-sm hover:underline"
                  href={"/dashboard/teams/"+encodeURIComponent(teamId)+"/dokumente?documentId="+encodeURIComponent(doc.id)}>
                  <span className="min-w-0 break-words font-medium">{doc.title}</span><span className="text-xs text-[var(--text-2)]">Privat</span>
                </Link>
              </li>)}</ul>}
            <Link prefetch={false} className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--sce-primary)] hover:underline"
              href={"/dashboard/teams/"+encodeURIComponent(teamId)+"/dokumente"}>{workspace.canManageDocuments ? "Dokumente verwalten" : "Alle Dokumente"}</Link>
          </div>
        </aside>
      )}
    </div>
  );
}
