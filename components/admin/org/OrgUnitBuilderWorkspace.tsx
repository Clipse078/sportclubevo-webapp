"use client";

import { useCallback, useMemo, useRef, useState } from "react";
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
  orgUnits: OrgUnitListItem[];
  builderEnrichment: OrgUnitBuilderEnrichmentMap;
  roleKeyToName?: Record<string, string>;
  archivedOrgUnits: OrgUnitListItem[];
  initialList?: boolean;
  showArchived: boolean;
  canManage: boolean;
  parentOptions: { id: string; key: string; name: string; level: number; type: string }[];
};

type ViewMode = "overview" | "canvas" | "list";

export default function OrgUnitBuilderWorkspace({
  tenantId,
  orgUnits,
  builderEnrichment,
  roleKeyToName,
  archivedOrgUnits,
  club,
  initialList,
  showArchived,
  canManage,
  parentOptions,
}: Props) {
  const router = useRouter();
  const [view, setView] = useState<ViewMode>(initialList || showArchived ? "list" : orgUnits.length ? "overview" : "canvas");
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
  const overview = useMemo(() => {
    const children = new Map<string, OrgUnitListItem[]>();
    const roots: OrgUnitListItem[] = [];
    for (const unit of orgUnits) {
      if (!unit.parentId || !unitById.has(unit.parentId)) roots.push(unit);
      else {
        const group = children.get(unit.parentId) ?? [];
        group.push(unit);
        children.set(unit.parentId, group);
      }
    }
    const seen = new Set<string>();
    const groups: { root: OrgUnitListItem; rows: { unit: OrgUnitListItem; depth: number }[] }[] = [];
    for (const root of [...roots, ...orgUnits]) {
      if (seen.has(root.id)) continue;
      const rows: { unit: OrgUnitListItem; depth: number }[] = [];
      function visit(unit: OrgUnitListItem, depth: number) {
        if (seen.has(unit.id)) return;
        seen.add(unit.id);
        rows.push({ unit, depth });
        for (const child of children.get(unit.id) ?? []) visit(child, depth + 1);
      }
      visit(root, 0);
      groups.push({ root, rows });
    }
    return groups;
  }, [orgUnits, unitById]);
  const term = query.trim().toLocaleLowerCase();
  const visibleGroups = useMemo(() => {
    if (!term) return overview;
    const keep = new Set<string>();
    for (const unit of orgUnits) {
      if (!unit.name.toLocaleLowerCase().includes(term)) continue;
      let current: OrgUnitListItem | undefined = unit;
      while (current && !keep.has(current.id)) {
        keep.add(current.id);
        current = current.parentId ? unitById.get(current.parentId) : undefined;
      }
    }
    return overview.map(group => ({...group, rows:group.rows.filter(row=>keep.has(row.unit.id))}))
      .filter(group=>group.rows.length>0);
  }, [term, overview, orgUnits, unitById]);

  function openCreate(parentId?: string) {
    setCreateParentId(parentId);
    setCreateOpen(true);
  }

  return (
    <OrgBuilderHistoryProvider>
    <div className="space-y-4" data-testid="org-unit-builder-workspace">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {club && <div className="flex min-w-0 items-center gap-2 font-semibold">
          <ClubCrest identity={club} density="board" decorative />
          <span className="min-w-0 [overflow-wrap:anywhere]">{club.displayName}</span>
        </div>}
        <div
          className="inline-flex max-w-full flex-wrap rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-0.5"
          role="tablist"
          aria-label="Organisationsansicht"
        >
          {!showArchived && <button type="button" role="tab" aria-selected={view === "overview"}
            className="min-h-11 rounded-lg px-3 text-sm font-medium aria-selected:bg-[var(--surface-1)] aria-selected:shadow-sm"
            onClick={() => setView("overview")}>Übersicht</button>}
          <button
            type="button"
            role="tab"
            aria-selected={view === "canvas"}
            className={cn(
              "min-h-11 rounded-lg px-4 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-accent)]",
              view === "canvas"
                ? "bg-[var(--surface-1)] text-[var(--text-1)] shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--text-1)]",
            )}
            onClick={() => initialList || showArchived ? router.push("/dashboard/org-units") : setView("canvas")}
            data-testid="org-builder-view-canvas"
          >
            Organigramm
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "list"}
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

      {view !== "list" ? (
        <div className={cn("flex flex-col gap-0 overflow-hidden rounded-xl border border-[var(--border)] lg:flex-row",view === "canvas" && "min-h-[min(70vh,640px)]")}>
          <div className={cn("min-h-0 min-w-0 flex-1",view === "overview" && inspectorUnit && "max-lg:hidden")}>
            {view === "overview" ? <section aria-label="Vereinsstruktur" className="p-4 sm:p-5">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <strong>{orgUnits.length} Einheiten</strong>
                <input type="search" aria-label="Einheit suchen" placeholder="Einheit suchen …"
                  className="min-h-11 w-full rounded-xl border border-[var(--border)] px-3 text-sm sm:max-w-xs"
                  value={query} onChange={event => setQuery(event.target.value)} />
              </div>
              {!visibleGroups.length && <p role="status">{orgUnits.length ? "Keine passende Einheit gefunden." : "Noch keine Organisationseinheiten."}</p>}
              <div className="space-y-4">
                {visibleGroups.map(({root, rows}) => <section key={root.id} aria-label={root.name}
                  className="overflow-hidden rounded-xl border border-[var(--border)]">
                  {rows.map(({unit, depth}) => {
                    const extra = builderEnrichment[unit.id];
                    const teams = extra?.teamCount ?? 0;
                    const staff = extra?.staffCount ?? 0;
                    const members = extra?.membershipCount ?? unit._count.memberships;
                    return <div key={unit.id} className={cn("flex items-center gap-1 border-b border-[var(--border)] pr-2 last:border-0",
                      !depth && "bg-[var(--surface-2)]", selectedId === unit.id && "ring-2 ring-inset ring-[var(--sce-accent)]")}>
                      <button type="button" aria-pressed={selectedId === unit.id}
                        style={{paddingInlineStart: 14 + Math.min(depth, 5) * 17}}
                        className="flex min-h-12 min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-left text-sm hover:text-[var(--sce-accent)]"
                        onClick={() => {
                          selectOrgUnit(unit.id);
                          if (window.innerWidth < 1024) requestAnimationFrame(() =>
                            document.getElementById("org-panel-anchor")?.scrollIntoView({block:"center"}));
                        }}>
                        <span className={cn("min-w-0 [overflow-wrap:anywhere]", depth < 2 && "font-semibold",
                          term && unit.name.toLocaleLowerCase().includes(term) && "text-[var(--sce-accent)]")}>
                          {depth > 0 && <span aria-hidden className="mr-2 opacity-40">└</span>}{unit.name}
                        </span>
                        <span className="text-xs text-[var(--muted)]">{[
                          teams ? teams + (teams === 1 ? " Team" : " Teams") : "",
                          staff ? staff + " Mitarbeitende" : "",
                          members ? members + (members === 1 ? " Mitglied" : " Mitglieder") : ""
                        ].filter(Boolean).join(" · ")}</span>
                      </button>
                      {canManage && <button type="button" className="h-11 w-11 shrink-0 rounded-lg text-xl text-[var(--sce-accent)] hover:bg-[var(--surface-2)]"
                        title="Untereinheit hinzufügen" aria-label={"Untereinheit hinzufügen unter " + unit.name}
                        onClick={() => openCreate(unit.id)}>+</button>}
                    </div>;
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
              unit={inspectorUnit}
              canManage={canManage}
              hierarchyUnits={orgUnits.map((u) => ({ id: u.id, parentId: u.parentId }))}
              parentOptions={parentOptions}
              peopleViewOpen={inspectorPeopleOpen}
              onPeopleViewOpenChange={setInspectorPeopleOpen}
              onClose={() => selectOrgUnit(null)}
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

