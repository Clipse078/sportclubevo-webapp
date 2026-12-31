"use client";

import { SelectionActions } from "@/components/sce/list-selector/SelectionActions";
import { ChevronDown, Loader2, Search } from "lucide-react";
import SceClubDevelopmentContextualCreateCollapsibleShell from "@/components/sce/club-development/SceClubDevelopmentContextualCreateCollapsibleShell";
import { CD_SPRINT_WORKSPACE_COPY } from "@/lib/club-development/product-copy";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import ClubDevelopmentFormError from "./ClubDevelopmentFormError";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import type { SprintPlanningCatalogDto, SprintPlanningTaskDto } from "@/lib/club-development/sprints/sprint-planning-types";
import SprintTaskAssigneeDisplay from "./SprintTaskAssigneeDisplay";
import SprintTaskTitleLink from "./SprintTaskTitleLink";
import {
  filterCatalogBySearch,
  initiativeGroupSelectionState,
  matchesInitiativeSearch,
  toggleInitiativeGroupSelection,
} from "@/lib/club-development/sprints/sprint-bulk-planning-selection";

type Props = {
  sprintId: string;
  disabled?: boolean;
  onAdded: () => void;
};

type BulkAddResponse = {
  addedCount?: number;
  addedTaskIds?: string[];
  rejected?: { taskId: string; message: string }[];
  error?: string;
  partial?: boolean;
};

function formatDueDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("de-CH", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export default function SprintBulkTaskPlanningPanel({ sprintId, disabled = false, onAdded }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [catalog, setCatalog] = useState<SprintPlanningCatalogDto | null>(null);
  const [search, setSearch] = useState("");
  const [serverSearch, setServerSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [expandedInitiatives, setExpandedInitiatives] = useState<Set<string>>(() => new Set());
  const [standaloneExpanded, setStandaloneExpanded] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();
  const submittingRef = useRef(false);

  const loadCatalog = useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    const params = q.trim().length >= 2 ? `?q=${encodeURIComponent(q.trim())}` : "";
    const result = await clubDevelopmentFetchJson<{ catalog: SprintPlanningCatalogDto }>(
      `/api/club-development/sprints/${sprintId}/planning-candidates${params}`,
    );
    setLoading(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setCatalog(result.data.catalog);
  }, [sprintId]);

  useEffect(() => {
    if (!expanded) return;
    const handle = window.setTimeout(() => {
      setServerSearch(search);
    }, 300);
    return () => window.clearTimeout(handle);
  }, [expanded, search]);

  useEffect(() => {
    if (!expanded) return;
    void loadCatalog(serverSearch);
  }, [expanded, loadCatalog, serverSearch]);

  const filteredGroups = useMemo(() => {
    if (!catalog) return [];
    const q = search.trim().toLowerCase();
    return catalog.initiativeGroups
      .filter(
        (g) =>
          matchesInitiativeSearch(g.title, search) ||
          g.tasks.some((t) => !q || t.title.toLowerCase().includes(q)),
      )
      .map((g) => ({
        ...g,
        tasks: q ? g.tasks.filter((t) => t.title.toLowerCase().includes(q)) : g.tasks,
      }))
      .filter((g) => g.tasks.length > 0 || matchesInitiativeSearch(g.title, search));
  }, [catalog, search]);

  const standaloneTasks = useMemo(() => {
    if (!catalog) return [];
    return filterCatalogBySearch(search, catalog.standaloneGroup.tasks);
  }, [catalog, search]);

  const matchingIds = new Set([...filteredGroups.flatMap(group => group.tasks), ...standaloneTasks]
    .filter(task => task.selectable).map(task => task.id));
  const changeMatches = (add: boolean) => {
    if (pending || disabled || submittingRef.current) return;
    setSelectedIds(previous => {
      const next = new Set(previous);
      for (const id of matchingIds) {
        if (add) next.add(id);
        else next.delete(id);
      }
      return next;
    });
    setInfo(null);
    setError(null);
  };
  const selectedCount = selectedIds.size;

  const clearSelection = () => {
    setSelectedIds(new Set());
    setInfo(null);
    setError(null);
  };

  const toggleTask = (task: SprintPlanningTaskDto) => {
    if (!task.selectable) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(task.id)) next.delete(task.id);
      else next.add(task.id);
      return next;
    });
  };

  const toggleGroupExpanded = (initiativeId: string) => {
    setExpandedInitiatives((prev) => {
      const next = new Set(prev);
      if (next.has(initiativeId)) next.delete(initiativeId);
      else next.add(initiativeId);
      return next;
    });
  };

  const submitSelection = () => {
    if (submittingRef.current || pending || selectedCount === 0) return;
    setError(null);
    setInfo(null);
    submittingRef.current = true;
    startTransition(async () => {
      try {
        const result = await clubDevelopmentFetchJson<BulkAddResponse>(
          `/api/club-development/sprints/${sprintId}/tasks/bulk`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ taskIds: [...selectedIds] }),
          },
        );
        if (!result.ok) {
          setError(result.message);
          return;
        }
        const data = result.data;
        if (data.partial) {
          setInfo(data.error ?? `${data.addedCount ?? 0} Aufgabe(n) hinzugefügt.`);
        } else {
          setInfo(`${data.addedCount ?? selectedCount} Aufgabe(n) hinzugefügt.`);
        }
        setSelectedIds(new Set());
        setExpanded(false);
        onAdded();
      } finally {
        submittingRef.current = false;
      }
    });
  };

  return (
    <div className="mt-3" data-testid="sprint-bulk-planning-panel">
      <SceClubDevelopmentContextualCreateCollapsibleShell
        actionLabel={CD_SPRINT_WORKSPACE_COPY.addExistingTaskToPhase}
        expanded={expanded}
        onExpandedChange={(open) => {
          if (disabled && open) return;
          setExpanded(open);
        }}
        panelDomId="sprint-bulk-planning-panel-body"
        cardTestId="sprint-bulk-planning-card"
        collapseToggleTestId="sprint-bulk-planning-toggle"
      >
        <div className="space-y-4 p-3">
          <p className="text-xs text-[var(--muted)]">
            Wähle die Aufgaben für diese Phase aus. Übergeordnete Aufgaben bleiben unverändert.
          </p>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Aufgaben suchen …"
              disabled={disabled || pending}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] py-2 pl-9 pr-3 text-sm"
              data-testid="sprint-bulk-planning-search"
            />
          </div>

          {error ? <ClubDevelopmentFormError message={error} /> : null}
          {info ? (
            <p className="text-xs text-[var(--sce-success)]" role="status">
              {info}
            </p>
          ) : null}

          {loading ? (
            <div className="flex items-center gap-2 text-sm text-[var(--muted)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Kandidaten werden geladen …
            </div>
          ) : null}

          {!loading && catalog && <SelectionActions
            total={matchingIds.size}
            selected={Array.from(matchingIds).filter(id => selectedIds.has(id)).length}
            scope="auswählbare Treffer"
            disabled={disabled || pending}
            add={() => changeMatches(true)}
            remove={() => changeMatches(false)}
          />}
          {!loading && catalog ? (
            <div className="max-h-[28rem] space-y-3 overflow-y-auto pr-1">
              {filteredGroups.map((group) => (
                <InitiativePlanningGroup
                  key={group.initiativeId}
                  group={group}
                  expanded={expandedInitiatives.has(group.initiativeId)}
                  onToggleExpand={() => toggleGroupExpanded(group.initiativeId)}
                  selectedIds={selectedIds}
                  onToggleGroup={() =>
                    setSelectedIds(toggleInitiativeGroupSelection(group.tasks, selectedIds))
                  }
                  onToggleTask={toggleTask}
                />
              ))}

              <StandalonePlanningGroup
                tasks={standaloneTasks}
                expanded={standaloneExpanded}
                onToggleExpand={() => setStandaloneExpanded((v) => !v)}
                selectedIds={selectedIds}
                onToggleGroup={() =>
                  setSelectedIds(toggleInitiativeGroupSelection(standaloneTasks, selectedIds))
                }
                onToggleTask={toggleTask}
              />

              {filteredGroups.length === 0 && standaloneTasks.length === 0 ? (
                <p className="py-4 text-center text-sm text-[var(--muted)]">Keine planbaren Aufgaben gefunden.</p>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border)] pt-3">
            <p className="text-xs text-[var(--muted)]">
              {selectedCount === 0
                ? "Keine Auswahl"
                : `${selectedCount} Aufgabe${selectedCount === 1 ? "" : "n"} ausgewählt`}
            </p>
            <button
              type="button"
              disabled={selectedCount === 0 || pending || disabled}
              onClick={submitSelection}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--sce-primary)] bg-[var(--sce-primary)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {selectedCount > 0
                ? `${selectedCount} Aufgaben hinzufügen`
                : "Aufgaben hinzufügen"}
            </button>
            <button
              type="button"
              disabled={pending || selectedCount === 0}
              onClick={clearSelection}
              className="text-xs text-[var(--muted)] underline hover:text-[var(--foreground)] disabled:opacity-50"
            >
              Auswahl leeren
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setExpanded(false);
                setError(null);
              }}
              className="text-xs text-[var(--muted)] underline hover:text-[var(--foreground)]"
            >
              Abbrechen
            </button>
          </div>
        </div>
      </SceClubDevelopmentContextualCreateCollapsibleShell>
    </div>
  );
}

function InitiativePlanningGroup({
  group,
  expanded,
  onToggleExpand,
  selectedIds,
  onToggleGroup,
  onToggleTask,
}: {
  group: SprintPlanningCatalogDto["initiativeGroups"][number];
  expanded: boolean;
  onToggleExpand: () => void;
  selectedIds: Set<string>;
  onToggleGroup: () => void;
  onToggleTask: (task: SprintPlanningTaskDto) => void;
}) {
  const state = initiativeGroupSelectionState(group.tasks, selectedIds);
  const switchId = useId();
  const count = group.tasks.filter(t=>t.selectable&&selectedIds.has(t.id)).length;
  const available = group.tasks.filter(t=>t.selectable).length;

  return (
    <section className="rounded-lg border border-[var(--border)]" data-testid={`sprint-planning-initiative-${group.initiativeId}`}>
      <div className="flex items-start gap-2 px-3 py-2">
        <SwitchThumb id={switchId} checked={state === "all"} disabled={available===0} onChange={onToggleGroup}
          aria-label={`Alle auswählbaren Aufgaben der übergeordneten Aufgabe ${group.title} auswählen`} aria-describedby={switchId+"-count"}/>
        <button
          type="button"
          onClick={onToggleExpand}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
        >
          <span className="min-w-0 text-sm font-semibold text-[var(--foreground)]">{group.title}<span className="block text-xs font-normal text-[var(--muted)]" id={switchId+"-count"}>{count} von {available} ausgewählt</span></span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--muted)] transition ${expanded ? "rotate-180" : ""}`} />
        </button>
      </div>
      {expanded ? (
        <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
          {group.tasks.map((task) => (
            <PlanningTaskRow key={task.id} task={task} checked={selectedIds.has(task.id)} onToggle={() => onToggleTask(task)} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function StandalonePlanningGroup({
  tasks,
  expanded,
  onToggleExpand,
  selectedIds,
  onToggleGroup,
  onToggleTask,
}: {
  tasks: SprintPlanningTaskDto[];
  expanded: boolean;
  onToggleExpand: () => void;
  selectedIds: Set<string>;
  onToggleGroup: () => void;
  onToggleTask: (task: SprintPlanningTaskDto) => void;
}) {
  const hasTasks = tasks.length > 0;
  const state = initiativeGroupSelectionState(tasks, selectedIds);
  const switchId = useId();
  const count = tasks.filter(t=>t.selectable&&selectedIds.has(t.id)).length;
  const available = tasks.filter(t=>t.selectable).length;

  if (!hasTasks) return null;
  return (
    <section className="rounded-lg border border-[var(--border)]" data-testid="sprint-planning-standalone">
      <div className="flex items-start gap-2 px-3 py-2">
        <SwitchThumb id={switchId} checked={state === "all"} disabled={available===0} onChange={onToggleGroup}
          aria-label="Alle auswählbaren Aufgaben ohne übergeordnete Aufgabe auswählen" aria-describedby={switchId+"-count"}/>
        <button
          type="button"
          onClick={onToggleExpand}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
        >
          <span className="min-w-0 text-sm font-semibold text-[var(--foreground)]">Ohne übergeordnete Aufgabe<span className="block text-xs font-normal text-[var(--muted)]" id={switchId+"-count"}>{count} von {available} ausgewählt</span></span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--muted)] transition ${expanded ? "rotate-180" : ""}`} />
        </button>
      </div>
      {expanded ? (
        <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
          {tasks.map((task) => (
            <PlanningTaskRow key={task.id} task={task} checked={selectedIds.has(task.id)} onToggle={() => onToggleTask(task)} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function PlanningTaskRow({
  task,
  checked,
  onToggle,
}: {
  task: SprintPlanningTaskDto;
  checked: boolean;
  onToggle: () => void;
}) {
  const dueLabel = formatDueDate(task.dueAt);
  const switchId = useId();
  return (
    <li className="flex items-start gap-2 px-3 py-2">
      <SwitchThumb id={switchId} checked={checked} disabled={!task.selectable} onChange={onToggle} aria-label={`Aufgabe ${task.title} auswählen`} data-testid={`sprint-planning-task-${task.id}`}/>
      <div className="min-w-0 flex-1 space-y-1">
        <SprintTaskTitleLink taskId={task.id} title={task.title} className="font-medium" />
        <p className="text-xs text-[var(--muted)]">
          {task.statusLabel}
          {dueLabel ? ` · Fällig ${dueLabel}` : ""}
        </p>
        <SprintTaskAssigneeDisplay assignees={task.assignees} compact />
        {task.exclusionReason ? (
          <p className="mt-0.5 text-xs text-[var(--muted)]">{task.exclusionReason}</p>
        ) : null}
      </div>
    </li>
  );
}