"use client";

import { sceStatusTone } from "@/lib/design-system/status-tone";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { ParticipationResponseStatus } from "@prisma/client";
import { PersonPreview } from "@/components/shared/PersonPreview";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { Search } from "lucide-react";
import ActivityPlayerReleaseButton from "@/components/admin/teams/ActivityPlayerReleaseButton";
import type { TrainingSessionParticipantDto } from "@/lib/training/training-session-participants";

const INITIAL_PLAYER_ROWS = 12;

type Props = {
  participants: TrainingSessionParticipantDto[];
  releaseContext?: {
    teamId: string;
    teamSeasonId: string;
    trainingSessionId: string;
    sessionLabel: string;
    canManageRelease: boolean;
    releaseReadOnly?: boolean;
  };
};

function ParticipantStatusBadge({
  status,
  label,
}: {
  status: ParticipationResponseStatus;
  label: string;
}) {
  return (
    <span
      className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-3)] px-2 py-0.5 text-[10px] font-medium text-[var(--foreground)]"
      data-sce-status-tone={sceStatusTone(label)} data-testid={`training-session-participant-status-${status.toLowerCase()}`}
    >
      {label}
    </span>
  );
}

function ParticipantRow({
  participant,
  roleLabel,
  statusLabel,
  releaseContext,
  contextLabel,
}: {
  participant: TrainingSessionParticipantDto;
  roleLabel?: string;
  statusLabel?: string;
  releaseContext?: Props["releaseContext"];
  contextLabel: string;
}) {
  const label = <div className="min-w-0 flex-1">
    <p className="[overflow-wrap:anywhere] text-sm font-medium text-[var(--foreground)]">{participant.displayName}</p>
    {roleLabel ? <p className="truncate text-[10px] text-[var(--muted)]">{roleLabel}</p> : null}
  </div>;
  return (
    <li
      className="flex min-w-0 flex-wrap items-center gap-2 py-1.5 sm:flex-nowrap"
      data-testid={`training-session-participant-row-${participant.personId}`}
    >
      {participant.canPreviewPerson === true ? (
        <PersonPreview key={participant.personId} name={participant.displayName} imageUrl={participant.avatarUrl}
          layout="block" size={32} contextLabel={roleLabel ?? contextLabel} attendance={statusLabel} primaryAction={label} />
      ) : <>
        <div className="shrink-0">
          <PersonAvatar name={participant.displayName} imageUrl={participant.avatarUrl} size={32} />
        </div>
        {label}
      </>}
      {participant.participationStatus && statusLabel ? (
        <ParticipantStatusBadge status={participant.participationStatus} label={statusLabel} />
      ) : null}
      {participant.role === "PLAYER" && releaseContext ? (
        <ActivityPlayerReleaseButton
          teamId={releaseContext.teamId}
          teamSeasonId={releaseContext.teamSeasonId}
          personId={participant.personId}
          personDisplayName={participant.displayName}
          canManage={releaseContext.canManageRelease}
          disabled={releaseContext.releaseReadOnly}
          activityContext={{
            mode: "ACTIVITY",
            trainingSessionId: releaseContext.trainingSessionId,
            scopeLabel: releaseContext.sessionLabel,
          }}
          testId={`training-session-release-${participant.personId}`}
        />
      ) : null}
    </li>
  );
}

export function TrainingSessionParticipantsPanel({ participants, releaseContext }: Props) {
  const t = useTranslations("TrainingCenter.sessionEdit");
  const [search, setSearch] = useState("");
  const [showAllPlayers, setShowAllPlayers] = useState(false);

  const trainers = useMemo(
    () => participants.filter((p) => p.role === "TRAINER"),
    [participants],
  );
  const players = useMemo(
    () => participants.filter((p) => p.role === "PLAYER"),
    [participants],
  );

  const query = players.length > INITIAL_PLAYER_ROWS ? search.trim().toLocaleLowerCase() : "";
  const matches = query ? players.filter(player => player.displayName.toLocaleLowerCase().includes(query)) : players;
  const visiblePlayers = showAllPlayers || query ? matches : matches.slice(0, INITIAL_PLAYER_ROWS);
  const hiddenPlayerCount = Math.max(0, players.length - INITIAL_PLAYER_ROWS);

  const statusLabel = (status: ParticipationResponseStatus) =>
    t(`participationStatus.${status}` as "participationStatus.OPEN");

  return (
    <div className="space-y-3" data-testid="training-session-participants-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="training-session-edit-participants-heading"
          className="text-sm font-semibold tracking-tight text-[var(--foreground)]"
        >
          {t("participantsHeading")}
        </h2>
        <p className="text-xs text-[var(--text-2)]" data-testid="training-session-participants-count">
          {t("participantsCount", { count: participants.length })}
        </p>
      </div>

      {participants.length === 0 ? (
        <p className="text-sm text-[var(--text-2)]" data-testid="training-session-participants-empty">
          {t("participantsEmpty")}
        </p>
      ) : (
        <div className="space-y-3">
          {trainers.length > 0 ? (
            <section aria-labelledby="training-session-participants-trainers-label">
              <h3
                id="training-session-participants-trainers-label"
                className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]"
              >
                {t("participantsTrainers")}
              </h3>
              <ul className="divide-y divide-[var(--border)]/60">
                {trainers.map((trainer) => (
                  <ParticipantRow
                    key={trainer.personId}
                    participant={trainer}
                    roleLabel={trainer.trainerRoleLabel ?? t("participantsTrainerRole")}
                    contextLabel={t("participantsHeading")}
                  />
                ))}
              </ul>
            </section>
          ) : null}

          {players.length > 0 ? (
            <section aria-labelledby="training-session-participants-players-label">
              <h3
                id="training-session-participants-players-label"
                className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]"
              >
                {t("participantsPlayers")}
              </h3>
              {hiddenPlayerCount > 0 && (
                <div className="sce-page-search my-2">
                  <Search aria-hidden size={16} />
                  <input
                    type="search"
                    value={search}
                    aria-label={t("participantsSearch")}
                    placeholder={t("participantsSearch")}
                    onChange={event => setSearch(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === "Enter") event.preventDefault();
                    }}
                  />
                  {search && <button type="button" className="sce-link-primary min-h-11 text-xs" onClick={() => setSearch("")}>{t("participantsClear")}</button>}
                </div>
              )}
              {query && <p role="status" className="py-1 text-xs text-[var(--text-2)]">
                {t("participantsMatches", { count: matches.length, total: players.length })}
              </p>}
              <ul className="divide-y divide-[var(--border)]/60">
                {visiblePlayers.map((player) => (
                  <ParticipantRow
                    key={player.personId}
                    participant={player}
                    releaseContext={releaseContext}
                    contextLabel={t("participantsHeading")}
                    statusLabel={
                      player.participationStatus
                        ? statusLabel(player.participationStatus)
                        : undefined
                    }
                  />
                ))}
              </ul>
              {!query && hiddenPlayerCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setShowAllPlayers(value => !value)}
                  className="mt-2 inline-flex min-h-11 items-center rounded-md px-2 py-1 text-xs font-medium text-[var(--primary)] hover:bg-[var(--surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                  data-testid="training-session-participants-show-all"
                  aria-expanded={showAllPlayers}
                >
                  {showAllPlayers ? t("participantsShowLess") : t("participantsShowAll", { count: players.length })}
                </button>
              ) : null}
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
