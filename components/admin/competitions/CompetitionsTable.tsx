"use client";

/**
 * CompetitionsTable — canonical SCE dense data table (DS-10 R1).
 */

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Edit2 } from "lucide-react";
import { ArchiveSceIcon, CompetitionSceIcon } from "@/components/icons/domain-sce-icon-components";
import type { CompetitionListItem } from "@/lib/competitions/dto";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import { Badge } from "@/components/ui/Badge";
import { SceIconButton } from "@/components/sce/actions/SceIconButton";
import {
  SceDataTable,
  SceDataTableBody,
  SceDataTableCell,
  SceDataTableHead,
  SceDataTableHeaderCell,
  SceDataTableRow,
  SceEntityIdentity,
} from "@/components/sce/dense";
import { SCE_DENSE_META_TEXT_CLASS } from "@/lib/design-system/sce-dense-ui-micro-ux";
import CompetitionEditDialog from "./CompetitionEditDialog";
import CompetitionDeleteButton from "./CompetitionDeleteButton";

import { COMPETITION_TYPE_LABELS, GENDER_LABELS } from "@/lib/competitions/directory-filters";

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("de-CH", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

type Props = {
  competitions: CompetitionListItem[];
  canManage?: boolean;
  canDelete?: boolean;
};

export default function CompetitionsTable({ competitions, canManage = false, canDelete = false }: Props) {
  const router = useRouter();
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [refreshing, refresh] = useTransition();
  const lock = useRef(false);
  const [editTarget, setEditTarget] = useState<CompetitionListItem | null>(null);
  const busy = Boolean(actionLoading || refreshing);

  async function changeArchive(row: CompetitionListItem) {
    if (lock.current || busy || !canManage) return;
    lock.current = true;
    setActionLoading(row.id);
    setError("");
    try {
      const response = await fetch("/api/competitions/" + encodeURIComponent(row.id), row.isArchived ? {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: false }),
      } : { method: "DELETE" });
      if (!response.ok) {
        setError(`Der Status von „${row.officialName}“ konnte nicht geändert werden. Bitte prüfe deine Berechtigung und lade die Liste neu.`);
        return;
      }
      const result = await response.json();
      if (response.redirected || result?.competition?.id !== row.id || result.competition.isArchived !== !row.isArchived) {
        throw new Error("Unconfirmed status");
      }
      refresh(() => router.refresh());
    } catch {
      setError(`Der Status von „${row.officialName}“ ist unklar. Bitte lade die Liste neu, bevor du es erneut versuchst.`);
    } finally {
      lock.current = false;
      setActionLoading(null);
    }
  }

  if (competitions.length === 0) {
    return null;
  }

  return (
    <>
      {canManage && editTarget && competitions.some(row => row.id === editTarget.id && row.tenantId === editTarget.tenantId) ? (
        <CompetitionEditDialog competition={editTarget} open onClose={() => setEditTarget(null)} />
      ) : null}

      {error && <p role="alert" className="px-4 py-2 text-sm text-[var(--sce-danger)] [overflow-wrap:anywhere]">{error}</p>}
      <SceDataTable aria-label="Wettkämpfe" data-testid="competitions-table"
        className="max-lg:[&_table]:block max-lg:[&_thead]:sr-only max-lg:[&_tbody]:block max-lg:[&_td]:min-w-0 max-lg:[&_td]:p-0 max-lg:[&_td]:[overflow-wrap:anywhere]">
        <SceDataTableHead>
          <tr>
            <SceDataTableHeaderCell>Wettkampf</SceDataTableHeaderCell>
            <SceDataTableHeaderCell>Saison</SceDataTableHeaderCell>
            <SceDataTableHeaderCell>Anbieter</SceDataTableHeaderCell>
            <SceDataTableHeaderCell>Gruppe</SceDataTableHeaderCell>
            <SceDataTableHeaderCell>Teams</SceDataTableHeaderCell>
            <SceDataTableHeaderCell>Synchronisiert</SceDataTableHeaderCell>
            <SceDataTableHeaderCell>Status</SceDataTableHeaderCell>
            {canManage ? (
              <SceDataTableHeaderCell align="right">
                <span className="sr-only">Aktionen</span>
              </SceDataTableHeaderCell>
            ) : null}
          </tr>
        </SceDataTableHead>
        <SceDataTableBody>
          {competitions.map((competition) => (
            <SceDataTableRow
              key={competition.id}
              className="group motion-reduce:transition-none max-lg:grid max-lg:grid-cols-2 max-lg:items-start max-lg:gap-3 max-lg:p-4"
            >
              <SceDataTableCell className="max-lg:col-span-full">
                <div className="flex items-start gap-2">
                  <span aria-hidden="true" data-competition-icon=""
                    className="grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--border)] text-[var(--text-2)] [[data-sce-theme=white]_&]:bg-linear-to-br from-[var(--surface)] to-[var(--surface-3)] forced-colors:bg-none!">
                    <CompetitionSceIcon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <SceEntityIdentity
                      wrap
                      primary={competition.shortName ?? competition.officialName}
                      secondary={
                        competition.shortName ? competition.officialName : undefined
                      }
                      className="min-w-0 gap-0 lg:min-w-40 lg:max-w-72 [overflow-wrap:anywhere]"
                    />
                    <div className="mt-1 flex min-w-0 flex-wrap gap-1">
                      <Badge size="sm" className="min-h-5 h-auto max-w-full whitespace-normal py-1 [overflow-wrap:anywhere]">
                        {COMPETITION_TYPE_LABELS[competition.competitionType] ??
                          competition.competitionType}
                      </Badge>
                      {competition.gender ? (
                        <Badge size="sm" className="min-h-5 h-auto max-w-full whitespace-normal py-1 [overflow-wrap:anywhere]">
                          {GENDER_LABELS[competition.gender] ?? competition.gender}
                        </Badge>
                      ) : null}
                      {competition.ageCategory ? (
                        <Badge size="sm" className="min-h-5 h-auto max-w-full whitespace-normal py-1 [overflow-wrap:anywhere]">{competition.ageCategory}</Badge>
                      ) : null}
                    </div>
                  </div>
                </div>
              </SceDataTableCell>
              <SceDataTableCell className={SCE_DENSE_META_TEXT_CLASS}>
                <span className="block text-xs text-[var(--text-2)] lg:hidden" aria-hidden="true">Saison</span>
                {competition.externalSeasonId ?? "—"}
              </SceDataTableCell>
              <SceDataTableCell>
                <span className="block text-xs text-[var(--text-2)] lg:hidden" aria-hidden="true">Anbieter</span>
                <Badge size="sm" className="min-h-5 h-auto max-w-full whitespace-normal py-1 [overflow-wrap:anywhere]">{competition.provider}</Badge>
              </SceDataTableCell>
              <SceDataTableCell className={SCE_DENSE_META_TEXT_CLASS}>
                <span className="block text-xs text-[var(--text-2)] lg:hidden" aria-hidden="true">Gruppe</span>
                <span className="block max-w-full whitespace-normal [overflow-wrap:anywhere] lg:max-w-44">{competition.groupName ?? "—"}</span>
              </SceDataTableCell>
              <SceDataTableCell className={SCE_DENSE_META_TEXT_CLASS}>
                <span className="block text-xs text-[var(--text-2)] lg:hidden" aria-hidden="true">Zugeordnet</span>
                {competition.assignedTeamCount > 0
                  ? `${competition.assignedTeamCount}\u00a0Team${competition.assignedTeamCount !== 1 ? "s" : ""}`
                  : "Keine"}
              </SceDataTableCell>
              <SceDataTableCell className={SCE_DENSE_META_TEXT_CLASS}>
                <span className="block text-xs text-[var(--text-2)] lg:hidden" aria-hidden="true">Synchronisiert</span>
                {formatDate(competition.lastSyncedAt)}
              </SceDataTableCell>
              <SceDataTableCell>
                {actionLoading === competition.id ? <span role="status">Wird aktualisiert…</span> : competition.isArchived ? (
                  <AdminStatusPill label="Archiviert" tone="muted" />
                ) : (
                  <AdminStatusPill label="Aktiv" tone="success" />
                )}
              </SceDataTableCell>
              {canManage ? (
                <SceDataTableCell align="right" className="max-lg:col-span-full">
                  <div className="flex flex-wrap items-center justify-end gap-1 [&_button]:min-h-11 [&_button]:min-w-11 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-[var(--sce-primary)]" data-sce-row-action="true">
                    <SceIconButton
                      disabled={busy}
                      title="Bearbeiten"
                      aria-label={`Bearbeiten · ${competition.officialName}`}
                      onClick={() => setEditTarget(competition)}
                      variant="ghost"
                      size="sm"
                      icon={<Edit2 className="h-3.5 w-3.5" />}
                    />
                    {competition.isArchived ? (
                      <>
                        <SceIconButton
                          title="Wiederherstellen"
                          aria-label={`Wiederherstellen · ${competition.officialName}`}
                          disabled={busy}
                          onClick={() => changeArchive(competition)}
                          variant="ghost"
                          size="sm"
                          icon={<RotateCcw className="h-3.5 w-3.5" />}
                        />
                        {canDelete && !busy ? (
                          <CompetitionDeleteButton
                            competitionId={competition.id}
                            competitionName={competition.officialName}
                          />
                        ) : null}
                      </>
                    ) : (
                      <SceIconButton
                        title="Archivieren"
                        aria-label={`Archivieren · ${competition.officialName}`}
                        disabled={busy}
                        onClick={() => changeArchive(competition)}
                        variant="ghost"
                        size="sm"
                        icon={<ArchiveSceIcon className="h-3.5 w-3.5" />}
                      />
                    )}
                  </div>
                </SceDataTableCell>
              ) : null}
            </SceDataTableRow>
          ))}
        </SceDataTableBody>
      </SceDataTable>
    </>
  );
}
