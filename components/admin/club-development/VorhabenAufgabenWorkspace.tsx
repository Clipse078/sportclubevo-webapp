"use client";

import { useWorkspaceReady } from "./useWorkspaceReady";

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { InitiativeStatus, TaskStatus } from "@prisma/client";
import { CD_VORHABEN_WORKSPACE_COPY } from "@/lib/club-development/product-copy";
import { buildVorhabenUndUmsetzungHref } from "@/lib/club-development/vereinsentwicklung-workspace-routing";
import type { VorhabenWorkspaceSnapshot, VorhabenWorkspaceTaskRow } from "@/lib/club-development/vorhaben-workspace";
import { mapWorkspaceInitiativeToVorhabenCardSummary } from "@/lib/club-development/vorhaben-workspace-card-mappers";
import VorhabenWorkspaceCardList from "./VorhabenWorkspaceCardList";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import ClubDevelopmentFormError from "./ClubDevelopmentFormError";
import SceClubDevelopmentEmptyState from "./SceClubDevelopmentEmptyState";
import { SCE_CD_WORKSPACE_PANEL_CLASS } from "./sce-club-development-surface-styles";
import VereinsentwicklungWorkspaceToolbar from "./VereinsentwicklungWorkspaceToolbar";
import { VEREINSENTWICKLUNG_WORKSPACE_PRIMARY_BUTTON_CLASS } from "./vereinsentwicklung-workspace-primary-button";
import { Badge } from "@/components/ui";
import CreateInitiativeWorkspaceCollapsibleCard from "@/components/admin/initiatives/CreateInitiativeWorkspaceCollapsibleCard";
import VorhabenWorkspaceToolbar from "./VorhabenWorkspaceToolbar";
import VorhabenZielFilterChip, {
  buildVorhabenZielFilterRemoveHref,
} from "./VorhabenZielFilterChip";
import VorhabenWorkspaceLoadingState from "./VorhabenWorkspaceLoadingState";
import VereinsentwicklungConnectedTaskTable from "./VereinsentwicklungConnectedTaskTable";
import { mapVorhabenTaskRowToTableModel } from "@/lib/club-development/vereinsentwicklung-connected-task-table-mappers";
import VereinsentwicklungAufgabeWorkspaceCreateCard from "./VereinsentwicklungAufgabeWorkspaceCreateCard";

export type VorhabenAufgabenWorkspaceVariant = "vorhaben" | "aufgaben";

type FilterTarget = {
  id: string;
  title: string;
};

type Props = {
  initialFilters?: { search?: string; taskStatus?: string; initiativeStatus?: string; orgUnitId?: string };
  initialSnapshot: VorhabenWorkspaceSnapshot;
  initialTargetId?: string | null;
  initialInitiativeId?: string | null;
  variant: VorhabenAufgabenWorkspaceVariant;
  filterTarget?: FilterTarget | null;
  showPrioritaetenControl?: boolean;
  showPrioritaetenActive?: boolean;
  orgEinheitFilterLabel?: string | null;
};

const INITIATIVE_STATUS_LABELS: Record<InitiativeStatus, string> = {
  PLANNED: "Geplant",
  IN_PROGRESS: "In Arbeit",
  ON_TRACK: "On Track",
  ON_HOLD: "Pausiert",
  COMPLETED: "Abgeschlossen",
  CANCELLED: "Abgesagt",
};

const TASK_STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "OPEN", label: "Offen" },
  { value: "IN_PROGRESS", label: "In Arbeit" },
  { value: "WAITING", label: "Wartet" },
  { value: "DONE", label: "Erledigt" },
  { value: "CANCELLED", label: "Abgebrochen" },
];

export default function VorhabenAufgabenWorkspace({
  initialFilters,
  initialSnapshot,
  initialTargetId = null,
  initialInitiativeId = null,
  variant,
  filterTarget = null,
  showPrioritaetenControl = false,
  showPrioritaetenActive = false,
  orgEinheitFilterLabel = null,
}: Props) {
  const searchParams = useSearchParams();
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [search, setSearch] = useState(initialFilters?.search ?? "");
  const [initiativeId, setInitiativeId] = useState(initialInitiativeId ?? "");
  const [initiativeStatus, setInitiativeStatus] = useState(initialFilters?.initiativeStatus ?? "");
  const [taskStatus, setTaskStatus] = useState(initialFilters?.taskStatus ?? "");
  const [secondaryFiltersOpen, setSecondaryFiltersOpen] = useState(Boolean(initialFilters?.taskStatus || initialFilters?.initiativeStatus || initialInitiativeId));
  const ready = useWorkspaceReady();
  const [taskCreateOpen, setTaskCreateOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const latestRead = useRef(0);
  const skipInitialFetchRef = useRef(true);

  const targetIdFilter = (initialTargetId ?? "").trim();
  const isVorhabenView = variant === "vorhaben";

  const selectedInitiative = useMemo(
    () => snapshot.initiatives.find((row) => row.id === initiativeId) ?? null,
    [initiativeId, snapshot.initiatives],
  );

  const initiativeCards = useMemo(
    () => snapshot.initiatives.map((row) => mapWorkspaceInitiativeToVorhabenCardSummary(row)),
    [snapshot.initiatives],
  );

  const fetchWorkspace = useCallback(() => {
    if (!snapshot.canViewInitiatives && !snapshot.canViewTasks) {
      return;
    }
    const request = ++latestRead.current;
    startTransition(async () => {
      setError(null);
      const params = new URLSearchParams();
      if (initialFilters?.orgUnitId) params.set("orgEinheit", initialFilters.orgUnitId);
      if (search.trim()) params.set("search", search.trim());
      if (initiativeId) params.set("initiativeId", initiativeId);
      if (targetIdFilter) params.set("targetId", targetIdFilter);
      if (initiativeStatus) params.set("initiativeStatus", initiativeStatus);
      if (taskStatus) params.set("taskStatus", taskStatus);

      const result = await clubDevelopmentFetchJson<VorhabenWorkspaceSnapshot>(
        `/api/club-development/vorhaben-workspace?${params.toString()}`,
      );
      if (request !== latestRead.current) return;
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSnapshot(result.data);
    });
  }, [
    initialFilters?.orgUnitId,
    initiativeId,
    initiativeStatus,
    search,
    snapshot.canViewInitiatives,
    snapshot.canViewTasks,
    targetIdFilter,
    taskStatus,
  ]);

  useEffect(() => {
    if (skipInitialFetchRef.current) {
      skipInitialFetchRef.current = false;
      return;
    }
    const handle = window.setTimeout(() => fetchWorkspace(), 300);
    return () => window.clearTimeout(handle);
  }, [fetchWorkspace]);

  function afterChange() {
    fetchWorkspace();
    if (initialFilters) window.dispatchEvent(new CustomEvent("sce:phase-tasks", { detail: null }));
  }

  const showRestricted = Boolean(snapshot.restrictedReason);
  const tasksEmpty = snapshot.tasks.length === 0;
  const initiativesEmpty = snapshot.initiatives.length === 0;
  const hasActiveTaskFilters = Boolean(
    search.trim() || initiativeId || taskStatus || targetIdFilter || initiativeStatus,
  );

  const clearFilters = () => {
    setSearch("");
    setInitiativeId("");
    setInitiativeStatus("");
    setTaskStatus("");
  };

  const aufgabenPrimaryAction =
    snapshot.canManageTasks && !isVorhabenView ? (
      <button
        type="button"
        className={VEREINSENTWICKLUNG_WORKSPACE_PRIMARY_BUTTON_CLASS}
        data-testid="aufgaben-toolbar-create"
        disabled={!ready}
        onClick={() => setTaskCreateOpen(true)}
      >
        {CD_VORHABEN_WORKSPACE_COPY.createTaskAction}
      </button>
    ) : null;

  const filterBar = (
    <>
      <VorhabenWorkspaceToolbar
        search={search}
        onSearchChange={setSearch}
        secondaryFiltersOpen={secondaryFiltersOpen}
        onSecondaryFiltersToggle={() => setSecondaryFiltersOpen((open) => !open)}
        showPrioritaetenControl={isVorhabenView && showPrioritaetenControl}
        prioritaetenActive={showPrioritaetenActive}
        embedded={!isVorhabenView}
        searchPlaceholder={
          isVorhabenView
            ? CD_VORHABEN_WORKSPACE_COPY.searchPlaceholder
            : CD_VORHABEN_WORKSPACE_COPY.tasksSearchPlaceholder
        }
      />
      {secondaryFiltersOpen ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {!isVorhabenView ? (
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">Vorhaben</span>
              <select
                value={initiativeId}
                onChange={(e) => setInitiativeId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm"
                disabled={!snapshot.canViewInitiatives}
              >
                <option value="">{CD_VORHABEN_WORKSPACE_COPY.allInitiatives}</option>
                {snapshot.initiatives.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--muted)]">Vorhaben-Status</span>
            <select
              value={initiativeStatus}
              onChange={(e) => setInitiativeStatus(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm"
              disabled={!snapshot.canViewInitiatives}
            >
              <option value="">Alle</option>
              {Object.entries(INITIATIVE_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-[var(--muted)]">Aufgaben-Status</span>
            <select
              value={taskStatus}
              onChange={(e) => setTaskStatus(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm"
              disabled={!snapshot.canViewTasks}
            >
              <option value="">{CD_VORHABEN_WORKSPACE_COPY.anyOpenTaskStatus}</option>
              {TASK_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
    </>
  );

  return (
    <div className="space-y-4" data-testid="vorhaben-aufgaben-workspace" data-variant={variant}>
      {filterTarget ? (
        <VorhabenZielFilterChip
          targetTitle={filterTarget.title}
          removeHref={buildVorhabenZielFilterRemoveHref(variant, searchParams)}
        />
      ) : null}

      {showRestricted ? (
        <div
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          role="status"
        >
          {snapshot.restrictedReason}
        </div>
      ) : null}

      {isVorhabenView ? (
        <VereinsentwicklungWorkspaceToolbar orgEinheitFilterLabel={orgEinheitFilterLabel} testId="vorhaben-workspace-toolbar" />
      ) : (
        <VereinsentwicklungWorkspaceToolbar
          orgEinheitFilterLabel={orgEinheitFilterLabel}
          filters={filterBar}
          primaryAction={aufgabenPrimaryAction}
          testId="aufgaben-workspace-toolbar"
        />
      )}

      {/* data-sce-contextual-create-flow="inline-collapsible" — CreateInitiativeWorkspaceCollapsibleCard */}
      {isVorhabenView && snapshot.canManageInitiatives ? (
        <CreateInitiativeWorkspaceCollapsibleCard
          canCreate
          filterTarget={filterTarget}
          onCreated={afterChange}
        />
      ) : null}

      <div className={SCE_CD_WORKSPACE_PANEL_CLASS}>
        {isVorhabenView ? filterBar : null}

        {selectedInitiative && !isVorhabenView ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm">
            <span className="text-[var(--text-2)]">{CD_VORHABEN_WORKSPACE_COPY.focusInitiative}</span>
            <Link
              href={selectedInitiative.detailHref}
              className="font-semibold text-[var(--sce-primary)] hover:underline"
            >
              {selectedInitiative.title}
            </Link>
            <Link
              href={selectedInitiative.detailHref}
              className="inline-flex items-center gap-1 text-xs text-[var(--muted)] hover:text-[var(--sce-primary)]"
            >
              Details
              <ExternalLink className="h-3 w-3" aria-hidden />
            </Link>
          </div>
        ) : null}

        {error ? <ClubDevelopmentFormError message={error} className="mb-3" /> : null}

        {pending ? <VorhabenWorkspaceLoadingState /> : null}

        {isVorhabenView ? (
          <section aria-labelledby="vorhaben-workspace-initiatives-heading">
            {!snapshot.canViewInitiatives ? (
              <p className="text-sm text-[var(--muted)]">{CD_VORHABEN_WORKSPACE_COPY.noInitiativeAccess}</p>
            ) : initiativesEmpty ? (
              <SceClubDevelopmentEmptyState message={CD_VORHABEN_WORKSPACE_COPY.emptyInitiatives} />
            ) : (
              <VorhabenWorkspaceCardList items={initiativeCards} testId="vorhaben-aufgaben-cards" />
            )}
          </section>
        ) : (
          <section aria-labelledby="aufgaben-workspace-heading" className="space-y-3">
            {/* data-sce-contextual-create-flow="inline-collapsible" — VereinsentwicklungAufgabeWorkspaceCreateCard */}
            {snapshot.canManageTasks ? (
              <VereinsentwicklungAufgabeWorkspaceCreateCard
                canCreate
                expanded={taskCreateOpen}
                onExpandedChange={setTaskCreateOpen}
                hideToolbarTrigger
                initialTargetId={(filterTarget?.id ?? targetIdFilter) || null}
                initialTargetTitle={filterTarget?.title ?? null}
                onCreated={afterChange}
              />
            ) : null}
            <div className="flex flex-wrap items-baseline justify-end gap-2">
              <Link
                href="/dashboard/aufgaben"
                className="text-xs font-medium text-[var(--sce-primary)] hover:underline"
              >
                Gesamt-Inbox
              </Link>
            </div>
            {!snapshot.canViewTasks ? (
              <p className="text-sm text-[var(--muted)]">{CD_VORHABEN_WORKSPACE_COPY.noTaskAccess}</p>
            ) : tasksEmpty ? (
              <SceClubDevelopmentEmptyState
                testId="aufgaben-workspace-empty"
                message={
                  hasActiveTaskFilters
                    ? CD_VORHABEN_WORKSPACE_COPY.emptyTasks
                    : CD_VORHABEN_WORKSPACE_COPY.emptyTasksUnfiltered
                }
                action={
                  hasActiveTaskFilters ? (
                    <button
                      type="button"
                      className="text-sm font-medium text-[var(--sce-primary)] hover:underline"
                      onClick={clearFilters}
                    >
                      {CD_VORHABEN_WORKSPACE_COPY.clearFiltersAction}
                    </button>
                  ) : snapshot.canManageTasks ? (
                    <button
                      type="button"
                      className="text-sm font-medium text-[var(--sce-primary)] hover:underline"
                      disabled={!ready}
                      onClick={() => setTaskCreateOpen(true)}
                    >
                      {CD_VORHABEN_WORKSPACE_COPY.createTaskAction}
                    </button>
                  ) : null
                }
              />
            ) : (
              <VereinsentwicklungConnectedTaskTable
                rows={snapshot.tasks.map(mapVorhabenTaskRowToTableModel)}
                showRowProgress={false}
                canEditStatus={snapshot.canManageTasks}
                onTaskStatusUpdated={afterChange}
                onTaskStatusError={(message) => setError(message)}
                testId="vereinsentwicklung-aufgaben-task-table"
              />
            )}
          </section>
        )}
      </div>
    </div>
  );
}