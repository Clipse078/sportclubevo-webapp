"use client";

import WorkspaceRanking from "./WorkspaceRanking";
import { useWorkspaceReady } from "./useWorkspaceReady";
import boardStyles from "./GoalBoard.module.css";

import { Fragment, useEffect, useRef } from "react";
import StrategyBranches from "./StrategyBranches";
import { goalBranches } from "@/lib/club-development/goal-branches";
import dynamic from "next/dynamic";
const GoalBoard = dynamic(() => import("./GoalBoard"));
import Link from "next/link";
import { useGoalLinks } from "./useGoalLinks";
import { Link2, MoreVertical } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { ClubStrategyListItemDto } from "@/lib/club-development/club-strategy-service";
import type { StrategyTargetOverview } from "@/lib/club-development/strategy-overview";
import type { TargetStatus } from "@prisma/client";
import { formatTargetStatusLabel } from "@/lib/targets/target-presentation";
import SceClubDevelopmentEmptyState from "./SceClubDevelopmentEmptyState";
import VereinsentwicklungWorkspaceRecordRow from "./VereinsentwicklungWorkspaceRecordRow";
import SceCompletionProgressInline from "./SceCompletionProgressInline";
import VereinsentwicklungBacklogTableShell from "./VereinsentwicklungBacklogTableShell";
import VereinsentwicklungBacklogFortschrittHeader from "./VereinsentwicklungBacklogFortschrittHeader";
import { CD_STRATEGY_PROGRESS_COPY } from "@/lib/club-development/strategy-progress-copy";
import { buildZielDetailHref } from "@/lib/club-development/vereinsentwicklung-target-task-create-routing";
import { buildStrategieReturnHref } from "@/lib/club-development/vereinsentwicklung-create-routing";
import VereinsentwicklungWorkspaceToolbar from "./VereinsentwicklungWorkspaceToolbar";
import {
  SCE_CD_OVERVIEW_UNIFIED_GRID,
  SCE_CD_WORKSPACE_PANEL_CLASS,
} from "./sce-club-development-surface-styles";
import { VEREINSENTWICKLUNG_WORKSPACE_PRIMARY_BUTTON_CLASS } from "./vereinsentwicklung-workspace-primary-button";
import { CD_WORKSPACE_ORG_UNIT_QUERY } from "@/lib/club-development/vereinsentwicklung-connected-workspace";
import CreateTargetWorkspaceCollapsibleCard, { warmGoalEditor } from "@/components/admin/targets/CreateTargetWorkspaceCollapsibleCard";

type Props = {
  targets: StrategyTargetOverview[];
  strategies: ClubStrategyListItemDto[];
  focusTargetIds: ReadonlySet<string>;
  canManageTargets: boolean;
  canCreateTargetTasks?: boolean;
  canReadTasks?: boolean;
  canPickOwner?: boolean;
  orgEinheitFilterLabel?: string | null;
};

export default function ZieleWorkspacePanel({
  targets: allTargets,
  canCreateTargetTasks = false,
  canReadTasks = false,
  canPickOwner = false,
  strategies,
  focusTargetIds,
  canManageTargets,
  orgEinheitFilterLabel = null,
}: Props) {
  const searchParams = useSearchParams();
  const orgQuery = searchParams.get(CD_WORKSPACE_ORG_UNIT_QUERY);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filter, setFilter] = useState(searchParams.get("fokus") ?? "");
  const [onlyFree, setOnlyFree] = useState(false);
  const [flat, setFlat] = useState(false);
  const grouped = !flat && strategies.length > 0;
  const visibleGoals = useMemo(() => onlyFree ? allTargets.filter(t => !t.responsibleLabel) : allTargets, [allTargets, onlyFree]);
  const branches = useMemo(() => {
    const {branches, independent} = goalBranches(strategies, visibleGoals);
    if (independent.length) branches.push({id: "__independent", title: "Ohne sichtbare Strategie", goals: independent});
    return branches;
  }, [strategies, visibleGoals]);
  const selected = grouped ? branches.find(branch => branch.id === filter) : undefined;
  const strategy = strategies.find(s => s.id === selected?.id);
  const targets = selected?.goals ?? visibleGoals;
  function selectBranch(id: string) {
    assignment.dismiss();
    setFilter(id);
    setExpanded(null);
  }
  const showOwnerFilter = onlyFree || (allTargets.some(t => t.responsibleLabel) && allTargets.some(t => !t.responsibleLabel));
  const ready = useWorkspaceReady();
  const [createOpen, setCreateOpen] = useState(false);
  const createdBoardButton = useRef<HTMLButtonElement>(null);
  const [limit, setLimit] = useState(20);
  const [createdId, setCreatedId] = useState<string | null>(null);

  useEffect(() => {
    if (!createdId || createOpen) return;
    // Let the dialog restore focus before handing it to the saved goal.
    const frame = requestAnimationFrame(() => {
      const button = createdBoardButton.current;
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: "center", behavior: "instant" });
      setCreatedId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [createdId, createOpen]);

  const strategyLinks = useMemo(() => {
    const map = new Map<string, { id: string; title: string; href: string }[]>();
    for (const branch of branches) {
      if (branch.id === "__independent") continue;
      const link = {
        id: branch.id,
        title: branch.title,
        href: buildStrategieReturnHref({ orgUnitId: orgQuery, strategyId: branch.id }),
      };
      for (const goal of branch.goals) {
        const links = map.get(goal.id) ?? [];
        links.push(link);
        map.set(goal.id, links);
      }
    }
    return map;
  }, [branches, orgQuery]);

  const assignment = useGoalLinks(canManageTargets && !createOpen, targets, strategies, strategyLinks);
  const primaryAction = canManageTargets ? (
    <button
      type="button"
      className={VEREINSENTWICKLUNG_WORKSPACE_PRIMARY_BUTTON_CLASS}
      data-testid="ziele-toolbar-create"
      data-sce-contextual-create-flow="inline-collapsible"
      disabled={!ready}
      onPointerDown={event => {
        if (ready && event.isPrimary && event.button === 0) warmGoalEditor();
      }}
      onKeyDown={event => {
        if (ready && !event.repeat && (event.key === "Enter" || event.key === " ")) warmGoalEditor();
      }}
      onClick={() => setCreateOpen(true)}
    >
      {strategy ? "+ Ziel für diese Strategie" : "+ Ziel anlegen"}
    </button>
  ) : null;

  const toolbar = (
      <VereinsentwicklungWorkspaceToolbar
        orgEinheitFilterLabel={orgEinheitFilterLabel}
        primaryAction={primaryAction}
        testId="ziele-workspace-toolbar"
      />
  );

  const shown = Math.max(limit, createdId ? targets.findIndex(t => t.id === createdId) + 1 : 0);
  const records = (
      <div className={SCE_CD_WORKSPACE_PANEL_CLASS + " " + boardStyles.records + (createOpen ? " max-[48rem]:invisible" : "")}>
        {targets.length === 0 ? (
          onlyFree ? <div className="flex flex-wrap items-center justify-between gap-2 p-4">
            <p>Keine Ziele für diese Auswahl.</p>
            <button type="button" disabled={createOpen} className="min-h-11 rounded-xl px-3 text-sm font-semibold text-[var(--sce-primary)]"
              onClick={() => { selectBranch(""); setOnlyFree(false); setFlat(true); }}>Alle Ziele anzeigen</button>
          </div> : <SceClubDevelopmentEmptyState
            testId="ziele-workspace-empty"
            message={
              canManageTargets
                ? "Noch keine Ziele sichtbar — legen Sie ein Ziel an."
                : "Keine strategischen Ziele sichtbar."
            }
          />
        ) : (
          <VereinsentwicklungBacklogTableShell
            testId="ziele-workspace-list"
            gridClassName={SCE_CD_OVERVIEW_UNIFIED_GRID}
            header={
              <>
                <span>Referenz</span>
                <span>Titel</span>
                <span>Strategie</span>
                <span>Status</span>
                <VereinsentwicklungBacklogFortschrittHeader label={CD_STRATEGY_PROGRESS_COPY.taskProgressLabel} />
                <span>Verantwortlich</span>
                <span className="sr-only">Aktionen</span>
              </>
            }
          >
            {targets.slice(0, shown).map((target) => {
              const isFocus = strategyLinks.has(target.id) && focusTargetIds.has(target.id);
              const detailHref = buildZielDetailHref(target.id, orgQuery);
              const links = strategyLinks.get(target.id) ?? [];
              const canLink = canManageTargets && links.length < strategies.length;
              const choices = canLink && assignment.editing === target.id
                ? strategies.filter(s => !links.some(link => link.id === s.id)) : [];
              const primaryId = strategy?.id ?? target.linkedClubStrategyId;
              const strategyLink = links.find(link => link.id === primaryId) ?? links[0];
              const strategyLabel = strategyLink?.title ?? "Keine sichtbare Strategie";
              const orgUnitLabel =
                target.orgUnitLabel?.trim() || (isFocus ? "Schwerpunkt" : null);
              const deliveryEmpty = target.deliveryProgressCaption === "Noch keine Aufgaben";

              return (
                <Fragment key={target.id}>
                <VereinsentwicklungWorkspaceRecordRow
                  variant="target"
                  publicReference={target.publicReference}
                  title={target.title}
                  titleHref={detailHref}
                  strategyLabel={strategyLabel}
                  strategyHref={strategyLink?.href ?? null}
                  otherStrategies={links.filter(link => link !== strategyLink)}
                  orgUnitLabel={orgUnitLabel}
                  responsibleLabel={target.responsibleLabel} responsibleImage={target.ownerImage}
                  status={target.status as TargetStatus}
                  statusLabel={formatTargetStatusLabel(target.status)}
                  progressSlot={
                    <div>
                    <SceCompletionProgressInline
                      metricLabel={CD_STRATEGY_PROGRESS_COPY.taskProgressLabel}
                      countCaption={deliveryEmpty ? null : target.deliveryProgressCaption}
                      emptyLabel="Noch keine Aufgaben"
                      countSuffix="erledigt"
                      showUnitShortLabel={false}
                      captionPriority
                      testId={`ziele-task-progress-${target.id}`}
                    />
                    {(canReadTasks || (canManageTargets && canPickOwner) || canCreateTargetTasks) && <button type="button"
                      ref={createdId === target.id ? createdBoardButton : undefined}
                      aria-expanded={expanded === target.id}
                      aria-label={"Aufgabenboard · " + target.title}
                      onClick={event => {
                        const button = event.currentTarget;
                        const opening = expanded !== target.id;
                        setExpanded(opening ? target.id : null);
                        if (opening && window.innerHeight - button.getBoundingClientRect().bottom < 440) {
                          requestAnimationFrame(() => {
                            if (button.isConnected && button.getAttribute("aria-expanded") === "true") {
                              button.scrollIntoView?.({ block: "start", behavior: "instant" });
                            }
                          });
                        }
                      }}
                      className="min-h-11 text-xs font-semibold text-[var(--sce-primary)] hover:underline">
                      {expanded === target.id ? "Board schliessen ↑" : "Aufgabenboard ↓"}
                    </button>}
                    {canLink && <button type="button"
                      className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-[var(--sce-primary)] hover:underline disabled:opacity-60"
                      disabled={createOpen || assignment.pending}
                      draggable={grouped && !createOpen && !assignment.pending}
                      onDragStart={event => assignment.start(target.id, event.dataTransfer)}
                      onDragEnd={assignment.end}
                      onClick={event => assignment.open(target.id, event.currentTarget)}
                      aria-expanded={assignment.editing === target.id}
                      aria-label={target.title + " mit Strategie verknüpfen"}
                      title={grouped ? "Auf eine Strategie ziehen oder auswählen" : "Strategie auswählen"}>
                      <Link2 size={16} aria-hidden /> Verknüpfen
                    </button>}
                    </div>
                  }
                  testId={`ziele-row-${target.id}`}
                  trailing={
                    <Link
                      prefetch={false}
                      href={detailHref}
                      className="inline-flex rounded-md p-1 text-[var(--muted)] hover:bg-[var(--surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--sce-primary)]"
                      aria-label={`${target.title} öffnen`}
                    >
                      <MoreVertical className="h-4 w-4" aria-hidden />
                    </Link>
                  }
                />
                {assignment.editing === target.id && choices.length > 0 && (
                  <form className="flex flex-wrap items-center justify-end gap-3 rounded-xl bg-[var(--surface-2)] p-3 text-sm"
                    onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); assignment.close(); } }}
                    onSubmit={event => {
                      event.preventDefault();
                      assignment.assign(target.id, String(new FormData(event.currentTarget).get("strategy") ?? ""));
                    }}>
                    <select autoFocus required name="strategy" aria-label="Strategie auswählen" defaultValue=""
                      className="min-h-11 min-w-0 max-w-full basis-full rounded-lg border border-[var(--border)] bg-white px-2 sm:flex-1">
                      <option value="" disabled>Strategie auswählen</option>
                      {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.title}</option>)}
                    </select>
                    <button type="button" className="min-h-11 px-2" onClick={assignment.close}>Abbrechen</button>
                    <button type="submit" className={VEREINSENTWICKLUNG_WORKSPACE_PRIMARY_BUTTON_CLASS + " min-h-11"}>Verknüpfen</button>
                  </form>
                )}
                {expanded === target.id && <GoalBoard detailHref={detailHref} manageMetrics={canManageTargets} goal={target} manage={canManageTargets && canPickOwner} editTasks={canCreateTargetTasks} showTasks={canReadTasks || canCreateTargetTasks} />}
                </Fragment>
              );
            })}
          </VereinsentwicklungBacklogTableShell>
        )}
      </div>
  );

  return (
    <div className="space-y-4" data-testid="ziele-workspace-panel">
      <div role="status" className="text-sm empty:hidden">{assignment.message}</div>
      {!strategy && toolbar}
      {canManageTargets ? (
        <CreateTargetWorkspaceCollapsibleCard
          strategy={strategy}
          onCreated={id=>{if (!strategy) setFlat(true);setCreatedId(id);setExpanded(id);setOnlyFree(false);}}
          canCreate
          expanded={createOpen}
          onExpandedChange={setCreateOpen}
          hideToolbarTrigger
        />
      ) : null}

      {(strategies.length > 0 || showOwnerFilter) && <div className={boardStyles.goalFilters}>
        {strategies.length > 0 && (
          <button type="button" disabled={createOpen} className="min-h-11 rounded-xl bg-[var(--surface-2)] px-3 font-semibold" aria-label={grouped ? "Alle Ziele als Liste" : "Nach Strategie gruppieren"}
            onClick={() => { setFlat(!flat); selectBranch(""); }}>
            {grouped ? "Alle Ziele" : "Gruppieren"}
          </button>
        )}
        {showOwnerFilter && <button type="button" disabled={createOpen} aria-pressed={onlyFree} className="min-h-11 rounded-xl px-3 aria-pressed:bg-[var(--sce-primary)] aria-pressed:text-white" onClick={()=>{ assignment.dismiss(); setOnlyFree(!onlyFree); }}>Nicht zugewiesen</button>}
        <span className="ml-auto text-xs tabular-nums" data-filtered={onlyFree} aria-live="polite">{visibleGoals.length} von {allTargets.length} {allTargets.length === 1 ? "Ziel" : "Zielen"}</span>
      </div>}
      <WorkspaceRanking kind="goal" items={allTargets} enabled={canManageTargets && !orgQuery && !orgEinheitFilterLabel && !onlyFree && !selected && !createOpen && !assignment.pending}>
      {grouped ? (
        <StrategyBranches destination={assignment.destination} branches={branches} active={selected?.id ?? ""} disabled={createOpen} onSelect={selectBranch}>
          {strategy && toolbar}
          {records}
        </StrategyBranches>
      ) : records}
      {targets.length > shown && <button type="button" className="min-h-11 rounded-xl border px-4 text-sm" onClick={() => setLimit(shown + 50)}>Weitere Ziele anzeigen · {shown} von {targets.length}</button>}
      </WorkspaceRanking>
    </div>
  );
}