"use client";

import {activeRootedOrgUnits} from "@/lib/org/active-unit-tree";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import {teamPlacementIndex,useTeamPlacements,type EditorTeam} from "@/lib/org/TeamEditor";
import { Fragment, useCallback, useId, useMemo, useRef, useState } from "react";
import { unitOutline, visibleOutline } from "@/lib/org/unit-outline";
import { ChevronRight } from "lucide-react";
import { ClubCrest } from "@/components/sporting-activity/ClubCrest";
import type { ClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { useRouter } from "next/navigation";
import { deriveOrgUnitPeopleFromAssignments } from "@/lib/org/org-unit-people";
import OrgUnitSearchableList from "@/components/admin/org/OrgUnitSearchableList";
import OrgUnitCanvasView, { type OrgUnitCanvasItem } from "@/components/admin/org/OrgUnitCanvasView";
import type { OrgUnitBuilderEnrichmentMap } from "@/lib/org/org-unit-builder-enrichment";
import { buildSceOrgUnitPreviewModel } from "@/lib/org/org-unit-preview-model";
import OrgUnitInspectorPanel, {
  type OrgUnitInspectorUnit,
} from "@/components/admin/org/OrgUnitInspectorPanel";
import OrgUnitCreateComposerDialog from "@/components/admin/org/OrgUnitCreateComposerDialog";
import OrgUnitCreateTrigger from "@/components/admin/org/OrgUnitCreateTrigger";
import { OrgBuilderHistoryProvider } from "@/components/admin/org/OrgUnitBuilderHistoryContext";
import { cn } from "@/lib/cn";

type OrgUnitListItem = OrgUnitCanvasItem;

type Props = {
  club?: ClubIdentity;
  tenantId: string;
  rosterSeason?: string;
  rosterTeams?: EditorTeam[];
  staffActor?: string;
  orgUnits: OrgUnitListItem[];
  builderEnrichment: OrgUnitBuilderEnrichmentMap;
  roleKeyToName?: Record<string, string>;
  archivedOrgUnits: OrgUnitListItem[];
  initialList?: boolean;
  initialCanvas?: boolean;
  showArchived: boolean;
  canManage: boolean;
  parentOptions: { id: string; key: string; name: string; level: number; type: string }[];
};

type ViewMode = "overview" | "canvas" | "list";

export default function OrgUnitBuilderWorkspace({
  tenantId,
  rosterSeason,
  rosterTeams,
  staffActor,
  orgUnits,
  builderEnrichment,
  roleKeyToName,
  archivedOrgUnits,
  club,
  initialList,
  initialCanvas,
  showArchived,
  canManage,
  parentOptions,
}: Props) {
  const router = useRouter();
  const tabsId = useId();
  const [view, setView] = useState<ViewMode>(initialList || showArchived ? "list" : initialCanvas ? "canvas" : "overview");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorPeopleOpen, setInspectorPeopleOpen] = useState(false);
  const focusOrgUnitRef = useRef<(id: string) => void>(() => {});
  const [createOpen, setCreateOpen] = useState(false);
  const [createParentId, setCreateParentId] = useState<string | undefined>();

  const selectOrgUnit = useCallback((id: string | null, options?: { openPeople?: boolean }) => {
    setSelectedId(id);
    setInspectorPeopleOpen(Boolean(options?.openPeople));
  }, []);

  const handleCanvasSelectId = useCallback(
    (id: string | null) => selectOrgUnit(id),
    [selectOrgUnit],
  );

  const handleViewAllStaff = useCallback(
    (id: string) => selectOrgUnit(id, { openPeople: true }),
    [selectOrgUnit],
  );

  const handleRegisterFocusHandler = useCallback((fn: (unitId: string) => void) => {
    focusOrgUnitRef.current = fn;
  }, []);

  const unitById = useMemo(() => new Map(orgUnits.map((u) => [u.id, u])), [orgUnits]);

  const inspectorUnit: OrgUnitInspectorUnit | null = useMemo(() => {
    if (!selectedId) return null;
    const unit = unitById.get(selectedId);
    if (!unit) return null;
    const parent = unit.parentId ? unitById.get(unit.parentId) : null;
    const childUnits = orgUnits
      .filter((u) => u.parentId === unit.id)
      .map((u) => ({ id: u.id, name: u.name, type: u.type }));

    const extra = builderEnrichment[unit.id];
    const resolveRoleName = roleKeyToName
      ? (roleKey: string) => roleKeyToName[roleKey] ?? null
      : undefined;

    const previewModel = buildSceOrgUnitPreviewModel({
      unit: {
        id: unit.id,
        name: unit.name,
        type: unit.type,
        status: unit.status,
        description: unit.description,
        childCount: unit._count.children,
        teamCount: extra?.teamCount ?? 0,
        staffCount: extra?.staffCount ?? 0,
      },
      memberships: extra?.primaryMemberships ?? [],
      staffAssignments: extra?.staffAssignments ?? [],
      resolveRoleName,
    });

    const allStaff = deriveOrgUnitPeopleFromAssignments(
      extra?.staffAssignments ?? [],
      resolveRoleName,
    ).allPeople;

    return {
      id: unit.id,
      key: unit.key,
      name: unit.name,
      type: unit.type,
      status: unit.status,
      teamCount: extra?.teamCount ?? 0,
      staffCount: extra?.staffCount ?? 0,
      childCount: unit._count.children,
      hasChildren: unit._count.children > 0,
      collapsed: false,
      parentId: unit.parentId,
      parentName: parent?.name ?? null,
      description: unit.description,
      membershipCount: extra?.membershipCount ?? unit._count.memberships,
      childUnits,
      previewModel,
      allStaff,
    };
  }, [selectedId, unitById, orgUnits, builderEnrichment, roleKeyToName]);

  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase("de");
  const overview = useMemo(()=>unitOutline(orgUnits),[orgUnits]);
  const branchIds = useMemo(()=>overview.flatMap(({rows})=>rows.filter(row=>row.children>0).map(row=>row.unit.id)),[overview]);
  const [branchState,setBranchState] = useState<Map<string,boolean>>(()=>new Map());
  const collapsed = useMemo(()=>new Set(overview.flatMap(({rows})=>rows
    .filter(row=>row.children>0&&(branchState.get(row.unit.id)??row.depth>0))
    .map(row=>row.unit.id))),[overview,branchState]);
  const placements=useTeamPlacements();
  const [showTeams,toggleTeams]=useState(false);
  const activeRootedIds=useMemo(()=>new Set(activeRootedOrgUnits(orgUnits).map(unit=>unit.id)),[orgUnits]);
  const invalidActiveCount=orgUnits.filter(unit=>unit.status==="ACTIVE"&&!unit.archivedAt&&!activeRootedIds.has(unit.id)).length;
  const rosterByUnit = useMemo(() => {
    if (!rosterTeams || placements) return undefined;
    return teamPlacementIndex(rosterTeams, activeRootedIds);
  }, [activeRootedIds, placements, rosterTeams]);
  const byUnit = placements?.byUnit ?? rosterByUnit;
  const matchingTeams=useMemo(()=>{
    const ids=new Set<string>();
    if(term&&byUnit)for(const [id,teams] of byUnit){
      if(teams.some(t=>t.name.toLocaleLowerCase("de").includes(term)))ids.add(id);
    }
    return ids;
  },[byUnit,term]);
  const visibleGroups = useMemo(()=>visibleOutline(overview,term,collapsed,matchingTeams),[overview,term,collapsed,matchingTeams]);
  function toggleBranch(id:string){
    setBranchState(old=>new Map(old).set(id,!collapsed.has(id)));
  }
  const returnTo = useRef<HTMLButtonElement|null>(null);
  function tabProps(mode: ViewMode) {
    return {
      id: `${tabsId}-${mode}`,
      role: "tab",
      tabIndex: view === mode ? 0 : -1,
      "aria-selected": view === mode,
      "aria-controls": `${tabsId}-panel`,
    };
  }

  function closeInspector(){
    selectOrgUnit(null);
    if(view==="overview")requestAnimationFrame(()=>returnTo.current?.focus());
  }

  function openCreate(parentId?: string) {
    setCreateParentId(parentId);
    setCreateOpen(true);
  }

  return (
    <OrgBuilderHistoryProvider>
    <div className="space-y-4" data-testid="org-unit-builder-workspace">
      {/* Use the live tab when submitting the separate season form, even after a local view switch. */}
      <input form="org-season-picker" type="hidden" name="view" value={showArchived?"archived":view}/>
      {!showArchived&&invalidActiveCount>0&&<p role="status" className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[color:var(--sce-warning)]">
        {invalidActiveCount} {invalidActiveCount===1?"Einheit hat":"Einheiten haben"} keine gültige aktive Hierarchie. Teamzuordnung und Zielgruppen bleiben gesperrt.
      </p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {club && <div className="flex min-w-0 items-center gap-2 font-semibold">
          <ClubCrest identity={club} density="board" decorative />
          <span className="min-w-0 [overflow-wrap:anywhere]">{club.displayName}</span>
        </div>}
        <div
          className="inline-flex max-w-full flex-wrap rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-0.5"
          role="tablist"
          aria-label="Organisationsansicht"
          onKeyDown={event => {
            // Manual activation avoids loading the chart or navigating out of
            // the archive until the user confirms with Enter or Space.
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="tab"]'));
            const current = tabs.findIndex(tab => tab === event.target);
            if (current < 0) return;
            let next: number;
            switch (event.key) {
              case "Home": next = 0; break;
              case "End": next = tabs.length - 1; break;
              case "ArrowLeft": next = (current + tabs.length - 1) % tabs.length; break;
              case "ArrowRight": next = (current + 1) % tabs.length; break;
              default: return;
            }
            event.preventDefault();
            tabs[next]?.focus();
          }}
        >
          {!showArchived && <button type="button" {...tabProps("overview")}
            className="min-h-11 rounded-lg px-3 text-sm font-medium aria-selected:bg-[var(--surface-1)] aria-selected:shadow-sm"
            onClick={() => {selectOrgUnit(null);setView("overview")}}>Hierarchie</button>}
          <button
            type="button"
            {...tabProps("canvas")}
            className={cn(
              "min-h-11 rounded-lg px-4 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-accent)]",
              view === "canvas"
                ? "bg-[var(--surface-1)] text-[var(--text-1)] shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--text-1)]",
            )}
            onClick={() => showArchived ? router.push("/dashboard/org-units?view=canvas") : setView("canvas")}
            data-testid="org-builder-view-canvas"
          >
            Organigramm
          </button>
          <button
            type="button"
            {...tabProps("list")}
            className={cn(
              "min-h-11 rounded-lg px-4 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-accent)]",
              view === "list"
                ? "bg-[var(--surface-1)] text-[var(--text-1)] shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--text-1)]",
            )}
            onClick={() => setView("list")}
            data-testid="org-builder-view-list"
          >
            Liste
          </button>
        </div>

        {canManage ? (
          <OrgUnitCreateTrigger
            parentOptions={parentOptions}
            label="Einheit erstellen"
            className="fca-button-primary inline-flex items-center gap-2"
          />
        ) : null}
      </div>

      <div id={`${tabsId}-panel`} role="tabpanel" aria-labelledby={`${tabsId}-${view}`} tabIndex={0}
        className="min-w-0 rounded-xl focus-visible:outline-2 focus-visible:outline-[var(--sce-accent)]">
      {view !== "list" ? (
        <div className={cn("flex flex-col gap-0 overflow-hidden rounded-xl border border-[var(--border)] lg:flex-row",view === "canvas" && "min-h-[clamp(22rem,52svh,34rem)]")}>
          <div className={cn("min-h-0 min-w-0 flex-1",view === "overview" && inspectorUnit && "max-lg:hidden")}>
            {view === "overview" ? <section aria-label="Vereinsstruktur" className="p-3 sm:p-4">
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                <strong role="status">{term?orgUnits.filter(u=>matchingTeams.has(u.id)||u.name.toLocaleLowerCase("de").includes(term)).length+" Treffer":orgUnits.length+" Einheiten"}</strong>
                {!term&&branchIds.length>0&&<button type="button"
                  className="min-h-11 text-sm font-medium text-[var(--sce-accent)]"
                  onClick={()=>setBranchState(new Map(branchIds.map(id=>[id,collapsed.size===0])))}>
                  {collapsed.size?"Alle aufklappen":"Alle einklappen"}
                </button>}
                {!!byUnit?.size&&<label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <NativeSwitch checked={showTeams} onChange={e=>toggleTeams(e.target.checked)}/>
                  Teams anzeigen
                </label>}
                <input type="search" aria-label={byUnit?.size?"Einheit oder Team suchen":"Einheit suchen"}
                  placeholder={byUnit?.size?"Einheit oder Team suchen …":"Einheit suchen …"}
                  className="min-h-11 w-full rounded-xl border border-[var(--border)] px-3 text-sm sm:max-w-xs"
                  value={query} onChange={event => setQuery(event.target.value)} />
              </div>
              {!visibleGroups.length && <p role="status">{orgUnits.length ? "Keine passende Einheit gefunden." : "Noch keine Organisationseinheiten."}</p>}
              <div className="space-y-2.5">
                {visibleGroups.map(({root, rows}) => <section key={root.id} aria-label={root.name}
                  className="overflow-hidden rounded-xl border border-[var(--border)]">
                  {rows.map(({unit, depth, children}) => {
                    const extra = builderEnrichment[unit.id];
                    const teams = extra?.teamCount ?? 0;
                    const staff = extra?.staffCount ?? 0;
                    const members = extra?.membershipCount ?? unit._count.memberships;
                    const linked=byUnit?.get(unit.id);
                    const teamRows=term?linked?.filter(t=>t.name.toLocaleLowerCase("de").includes(term)||
                      (showTeams&&unit.name.toLocaleLowerCase("de").includes(term))):showTeams?linked:undefined;
                    return <Fragment key={unit.id}><div className={cn("flex items-center gap-1 border-b border-[var(--border)] pr-2 last:border-0",
                      !depth && "bg-[var(--surface-2)]", selectedId === unit.id && "ring-2 ring-inset ring-[var(--sce-accent)]")}>
                      {children>0&&!term&&<button type="button" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-[var(--surface-2)]"
                        onClick={()=>toggleBranch(unit.id)} aria-expanded={!collapsed.has(unit.id)}
                        aria-label={unit.name+(collapsed.has(unit.id)?" aufklappen":" einklappen")}>
                        <ChevronRight aria-hidden size={16} className={collapsed.has(unit.id)?"":"rotate-90"}/>
                      </button>}
                      <button type="button" aria-pressed={selectedId === unit.id}
                        style={{paddingInlineStart: (children&&!term?0:14) + Math.min(depth, 4) * 10}}
                        className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-1.5 text-left text-sm hover:text-[var(--sce-accent)]"
                        onClick={event => {
                          returnTo.current=event.currentTarget;
                          selectOrgUnit(unit.id);
                          if (window.innerWidth < 1024) requestAnimationFrame(() =>
                            document.getElementById("org-panel-anchor")?.scrollIntoView({block:"center"}));
                        }}>
                        <span className={cn("min-w-0 [overflow-wrap:anywhere]", depth < 2 && "font-semibold",
                          term && unit.name.toLocaleLowerCase("de").includes(term) && "text-[var(--sce-accent)]")}>
                          {depth > 0 && <span aria-hidden className="mr-2 opacity-40">└</span>}{unit.name}
                          {unit.status==="ACTIVE"&&!activeRootedIds.has(unit.id)&&<span className="ml-2 text-xs font-medium text-[var(--sce-warning)]">Hierarchie prüfen</span>}
                        </span>
                        <span className="text-xs text-[var(--muted)]">{[
                          teams ? teams + (teams === 1 ? " Team" : " Teams") : "",
                          extra?.secondaryTeamCount ? extra.secondaryTeamCount+" zusätzlich" : "",
                          staff ? staff + " Mitarbeitende" : "",
                          members ? members + (members === 1 ? " Mitglied" : " Mitglieder") : ""
                        ].filter(Boolean).join(" · ")}</span>
                      </button>
                      {canManage && activeRootedIds.has(unit.id)&&depth<2&& <button type="button" className="h-11 w-11 shrink-0 rounded-lg text-xl text-[var(--sce-accent)] hover:bg-[var(--surface-2)]"
                        title="Untereinheit erstellen" aria-label={"Untereinheit erstellen unter " + unit.name}
                        onClick={() => openCreate(unit.id)}>+</button>}
                    </div>
                    {teamRows&&teamRows.length>0&&<ul aria-label={"Teams · "+unit.name}
                      className="flex flex-wrap gap-x-2 border-b border-[var(--border)] px-3 py-1"
                      style={{paddingInlineStart:24+Math.min(depth,4)*10}}>
                      {teamRows.map(team=><li key={team.id} className="flex max-w-full flex-wrap items-center gap-x-1">
                        {placements ? <button type="button" disabled={placements.pending} onClick={()=>placements.open(team.id)}
                          aria-label={team.name+" · "+(team.primary?"Hauptzuordnung":"Zusatzzuordnung")+" bearbeiten"}
                          className="min-h-11 max-w-full rounded-lg px-2 text-left text-sm text-[var(--sce-accent)] [overflow-wrap:anywhere] hover:underline">
                          {team.name}{!team.primary&&<span className="text-xs text-[var(--muted)]"> · Zusätzlich</span>}
                        </button> : <span className="min-w-0 px-2 [overflow-wrap:anywhere]">
                          {team.name}{!team.primary && " · Zusätzlich"}
                        </span>}
                        {rosterSeason && <a className="inline-flex min-h-11 items-center px-2 font-medium underline"
                          aria-label={"Kader · " + team.name}
                          href={"/dashboard/org-units?" + new URLSearchParams({ view: "kader", season: rosterSeason, team: team.id })}>
                          Kader
                        </a>}
                      </li>)}
                    </ul>}
                    </Fragment>;
                  })}
                </section>)}
              </div>
            </section> : <OrgUnitCanvasView
              tenantId={tenantId}
              orgUnits={orgUnits}
              builderEnrichment={builderEnrichment}
              roleKeyToName={roleKeyToName}
              canManage={canManage}
              selectedId={selectedId}
              onSelectId={handleCanvasSelectId}
              onViewAllStaff={handleViewAllStaff}
              onRegisterFocusHandler={handleRegisterFocusHandler}
              onAddChild={(parentId) => openCreate(parentId)}
              onReparentSuccess={() => router.refresh()}
              parentOptions={parentOptions}
            />}
          </div>
          {inspectorUnit && <span id="org-panel-anchor" aria-hidden />}
          {inspectorUnit ? (
            <OrgUnitInspectorPanel
              key={[tenantId,staffActor,inspectorUnit.id].join(":")}
              staffContext={staffActor?{tenantId,actor:staffActor}:undefined}
              unit={inspectorUnit}
              teamBreakdown={builderEnrichment[inspectorUnit.id]}
              canManage={canManage}
              hierarchyUnits={orgUnits.map((u) => ({ id: u.id, parentId: u.parentId }))}
              parentOptions={parentOptions}
              peopleViewOpen={inspectorPeopleOpen}
              onPeopleViewOpenChange={setInspectorPeopleOpen}
              onClose={closeInspector}
              onAddChild={(parentId) => openCreate(parentId)}
              onFocusChild={(childId) => {
                selectOrgUnit(childId);
                if (view === "canvas") focusOrgUnitRef.current(childId);
              }}
            />
          ) : null}
        </div>
      ) : (
        <OrgUnitSearchableList
          orgUnits={orgUnits}
          archivedOrgUnits={archivedOrgUnits}
          showArchived={showArchived}
          canManage={canManage}
        />
      )}
      </div>

      {canManage ? (
        <OrgUnitCreateComposerDialog
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          parentOptions={parentOptions}
          defaultParentId={createParentId}
          onCreatedInBuilder={() => router.refresh()}
        />
      ) : null}
    </div>
    </OrgBuilderHistoryProvider>
  );
}
