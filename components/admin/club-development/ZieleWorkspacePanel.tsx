"use client";

import { useWorkspaceReady } from "./useWorkspaceReady";
import boardStyles from "./GoalBoard.module.css";

import { Fragment, useEffect, useRef } from "react";
import StrategyBranches from "./StrategyBranches";
import { goalBranches } from "@/lib/club-development/goal-branches";
import GoalBoard from "./GoalBoard";
import Link from "next/link";
import { MoreVertical } from "lucide-react";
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
import CreateTargetWorkspaceCollapsibleCard from "@/components/admin/targets/CreateTargetWorkspaceCollapsibleCard";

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
    setFilter(id);
    setExpanded(null);
  }
  const showOwnerFilter = onlyFree || (allTargets.some(t => t.responsibleLabel) && allTargets.some(t => !t.responsibleLabel));
  const ready = useWorkspaceReady();
  const [createOpen, setCreateOpen] = useState(false);
  const createdBoardButton = useRef<HTMLButtonElement>(null);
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

  const strategyLinkByTargetId = useMemo(() => {
    const map = new Map<string, { title: string; href: string }>();
    for (const strategy of strategies) {
      for (const targetId of strategy.focusTargetIds) {
        if (!map.has(targetId)) {
          map.set(targetId, {
            title: strategy.title,
            href: buildStrategieReturnHref({ orgUnitId: orgQuery, strategyId: strategy.id }),
          });
        }
      }
    }
    return map;
  }, [strategies, orgQuery]);

  const primaryAction = canManageTargets ? (
    <button
      type="button"
      className={VEREINSENTWICKLUNG_WORKSPACE_PRIMARY_BUTTON_CLASS}
      data-testid="ziele-toolbar-create"
      data-sce-contextual-create-flow="inline-collapsible"
      disabled={!ready}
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
            {targets.map((target) => {
              const isFocus = focusTargetIds.has(target.id);
              const detailHref = buildZielDetailHref(target.id, orgQuery);
              const strategyLink = strategy ? {title: strategy.title, href: buildStrategieReturnHref({orgUnitId: orgQuery, strategyId: strategy.id})} :
                target.linkedClubStrategyTitle && target.linkedClubStrategyId
                  ? {
                      title: target.linkedClubStrategyTitle,
                      href: buildStrategieReturnHref({
                        orgUnitId: orgQuery,
                        strategyId: target.linkedClubStrategyId,
                      }),
                    }
                  : strategyLinkByTargetId.get(target.id) ?? null;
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
                      onClick={()=>setExpanded(expanded === target.id ? null : target.id)}
                      className="min-h-11 text-xs font-semibold text-[var(--sce-primary)] hover:underline">
                      {expanded === target.id ? "Board schliessen ↑" : "Aufgabenboard ↓"}
                    </button>}
                    </div>
                  }
                  testId={`ziele-row-${target.id}`}
                  trailing={
                    <Link
                      href={detailHref}
                      className="inline-flex rounded-md p-1 text-[var(--muted)] hover:bg-[var(--surface-2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--sce-primary)]"
                      aria-label={`${target.title} öffnen`}
                    >
                      <MoreVertical className="h-4 w-4" aria-hidden />
                    </Link>
                  }
                />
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

      {(strategies.length > 0 || showOwnerFilter) && <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border)] bg-white p-3 text-sm">
        {strategies.length > 0 && (
          <button type="button" disabled={createOpen} className="min-h-11 rounded-xl bg-[var(--surface-2)] px-3 font-semibold"
            onClick={() => { setFlat(!flat); selectBranch(""); }}>
            {grouped ? "Alle Ziele als Liste" : "Nach Strategie gruppieren"}
          </button>
        )}
        {showOwnerFilter && <button type="button" aria-pressed={onlyFree} className="min-h-11 rounded-xl px-3 aria-pressed:bg-[var(--sce-primary)] aria-pressed:text-white" onClick={()=>setOnlyFree(!onlyFree)}>Nicht zugewiesen</button>}
        <span className="ml-auto text-xs tabular-nums" aria-live="polite">{visibleGoals.length} von {allTargets.length} {allTargets.length === 1 ? "Ziel" : "Zielen"}</span>
      </div>}
      {grouped ? (
        <StrategyBranches branches={branches} active={selected?.id ?? ""} disabled={createOpen} onSelect={selectBranch}>
          {strategy && toolbar}
          {records}
        </StrategyBranches>
      ) : records}
    </div>
  );
}