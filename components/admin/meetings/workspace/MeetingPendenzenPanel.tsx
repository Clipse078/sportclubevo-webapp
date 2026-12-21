"use client";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import ContextRelatedTasksPanelView from "@/components/admin/aufgaben/contextual/ContextRelatedTasksPanelView";
import { pendenzReference } from "@/lib/meetings/pendenz-reference";


import Link from "next/link";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
} from "react";
import { Loader2, Plus, Search } from "lucide-react";
import { SceExpandablePanel } from "@/components/sce/page/SceExpandablePanel";
import {
  MeetingWorkspacePeopleField,
  personDisplayLabel,
} from "@/components/admin/meetings/workspace/MeetingWorkspacePeopleField";
import type { PersonPickerResult } from "@/components/shared/PeoplePicker";
import { meetingWorkspaceApi } from "@/lib/meetings/meeting-workspace-mutations";
import type { MeetingSubEntities } from "@/lib/meetings/queries";
import {
  filterPendenzen,
  formatOpenPendenzenCountLabel,
  mergeMeetingPendenzen,
  type PendenzListFilter,
  type PendenzListItem,
} from "@/lib/meetings/meeting-pendenzen";
import { MEETING_ACTION_STATUS_LABEL } from "@/lib/meetings/meeting-protocol-labels";
import { MeetingActionRow } from "@/components/admin/meetings/workspace/MeetingWorkspaceSections";
import { taskWorkspaceHref } from "@/lib/tasks/task-navigation";
import type { MeetingOutcomeOrigin } from "@/lib/meetings/meeting-outcome-origin-types";
import {
  workspaceGhostButtonClass,
  workspaceInputClass,
  workspacePrimaryButtonClass,
} from "./meetingWorkspaceFieldClasses";

type MeetingAction = MeetingSubEntities["actions"][number];

type SerializedPendenz = Omit<PendenzListItem, "meetingDate" | "deadline"> & {
  meetingDate: string;
  deadline: string | null;
};

export type MeetingTaskPanelProps = ComponentProps<typeof ContextRelatedTasksPanelView>;

type Props = {
  timeZone?: string;
  meetingId: string;
  meetingTitle: string;
  meetingSlug: string;
  meetingDate: Date;
  canManage: boolean;
  actions: MeetingAction[];
  onActionsChange: (actions: MeetingAction[]) => void;
  relatedTasksCreateSlot?: MeetingTaskPanelProps | null;
  expectedOpenCount?: number;
  refreshToken?: number;
  onSnapshot?: (snapshot: {
    openCount: number;
    overdueCount: number;
    items: PendenzListItem[];
  }) => void;
  actionOrigins?: Record<string, MeetingOutcomeOrigin>;
};


const TaskPendenzRow = memo(function TaskPendenzRow({ item, dateFormat }: { item: PendenzListItem; dateFormat: Intl.DateTimeFormat }) {
  const statusClass = item.isOverdue ? "text-amber-800" : "text-[var(--text-2)]";
  return (
    <SceExpandablePanel
      className="[content-visibility:auto] [contain-intrinsic-size:auto_4rem] [overflow-wrap:anywhere]"
      defaultOpen={false}
      summary={
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="font-medium text-[var(--foreground)]"><small className="block font-mono text-xs">{pendenzReference(item.sourceKind, item.sourceId)}</small>{item.title}</span>
          <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Aufgabe
          </span>
          <span data-sce-status-tone={sceStatusTone(item.statusLabel)} className={`text-xs ${statusClass}`}>
            {item.statusLabel}
            </span>
          {item.isOverdue && <span data-sce-status-tone={sceStatusTone("Überfällig")}>Überfällig</span>}
          {item.ownerLabel ? <span className="text-xs text-[var(--text-2)]">{item.ownerLabel}</span> : null}
          <span className="text-xs text-[var(--text-2)]">
            Fällig: {item.deadline ? dateFormat.format(item.deadline) : "—"}
          </span>
        </div>
      }
    >
      <div className="space-y-2 pt-2 text-sm text-[var(--text-2)]">
        {item.description ? <p>{item.description}</p> : null}
        {item.contextReference ? (
          <p>
            <span className="font-semibold text-[var(--muted)]">Bezug: </span>
            {item.contextReference}
          </p>
        ) : null}
        <Link
          href={taskWorkspaceHref(item.sourceId)}
          prefetch={false}
          className="inline-flex text-xs font-semibold text-[var(--sce-primary)] hover:underline"
          data-testid={`pendenz-task-open-${item.sourceId}`}
        >
          Im Aufgaben-Center bearbeiten
        </Link>
      </div>
    </SceExpandablePanel>
  );
});

export default function MeetingPendenzenPanel({
  timeZone = "Europe/Zurich",
  meetingId,
  meetingTitle,
  meetingSlug,
  meetingDate,
  canManage,
  actions,
  onActionsChange,
  relatedTasksCreateSlot,
  expectedOpenCount = 0,
  refreshToken = 0,
  onSnapshot,
  actionOrigins = {},
}: Props) {
  const dateFormat = useMemo(() => new Intl.DateTimeFormat("de-CH", {timeZone, day:"2-digit",month:"2-digit",year:"numeric"}), [timeZone]);
  const [items, setItems] = useState<PendenzListItem[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<PendenzListFilter>("open");
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMassnahmeCreate, setShowMassnahmeCreate] = useState(false);
  const [createTitle, setCreateTitle] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createExpectedOutcome, setCreateExpectedOutcome] = useState("");
  const [createOwner, setCreateOwner] = useState<PersonPickerResult | null>(null);
  const [pending, startTransition] = useTransition();
  const [createError, setCreateError] = useState<string | null>(null);

  const deserializeItems = useCallback((nextItems: SerializedPendenz[]) => {
    return nextItems.map((i) => ({
      ...i,
      meetingDate: new Date(i.meetingDate),
      deadline: i.deadline ? new Date(i.deadline) : null,
    }));
  }, []);

  // Reporting a snapshot updates the parent. A new callback must not trigger another fetch.
  const snapshotRef = useRef(onSnapshot);
  useEffect(() => {
    snapshotRef.current = onSnapshot;
  }, [onSnapshot]);

  const currentRequest = useRef<AbortController | null>(null);
  const load = useCallback(
    async (mode: "initial" | "refresh") => {
      currentRequest.current?.abort();
      const controller = new AbortController();
      currentRequest.current = controller;
      if (mode === "initial") setInitialLoading(true);
      else setRefreshing(true);
      setError(null);
      try {
        const res = await fetch(`/api/meetings/${meetingId}/pendenzen`, { signal: controller.signal });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) throw new Error(data?.error ?? "Laden fehlgeschlagen");
        const nextItems = Array.isArray(data.items) ? data.items : [];
        const deserialized = deserializeItems(nextItems);
        setItems(deserialized);
        snapshotRef.current?.({
          openCount: typeof data.openCount === "number" ? data.openCount : 0,
          overdueCount: typeof data.overdueCount === "number" ? data.overdueCount : 0,
          items: deserialized,
        });
      } catch (e) {
        if (controller.signal.aborted) return;
        setError(e instanceof Error ? e.message : "Fehler");
        if (mode === "initial") setItems([]);
      } finally {
        if (!controller.signal.aborted) {
          currentRequest.current = null;
          setInitialLoading(false);
          setRefreshing(false);
        }
      }
    },
    [deserializeItems, meetingId],
  );

  const firstLoad = useRef(true);
  useEffect(() => {
    const mode = firstLoad.current ? "initial" : "refresh";
    firstLoad.current = false;
    void load(mode);
    return () => currentRequest.current?.abort();
  }, [load, refreshToken]);

  useEffect(() => {
    function onRefresh() {
      void load("refresh");
    }
    window.addEventListener("meeting-pendenzen-refresh", onRefresh);
    return () => window.removeEventListener("meeting-pendenzen-refresh", onRefresh);
  }, [load]);

  const mergedForDisplay = useMemo(() => {
    const tasksFromApi = items.filter((i) => i.sourceKind === "AUFGABE");
    return mergeMeetingPendenzen({
      timeZone,
      meeting: {
        id: meetingId,
        title: meetingTitle,
        slug: meetingSlug,
        meetingDate,
      },
      actions: actions.map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description,
        expectedOutcome: a.expectedOutcome,
        owner: a.owner,
        dueDate: a.dueDate,
        status: a.status,
        statusLabel: MEETING_ACTION_STATUS_LABEL[a.status],
      })),
      tasks: tasksFromApi.map((row) => ({
        id: row.sourceId,
        title: row.title,
        description: row.description,
        dueAt: row.deadline,
        status: row.status as import("@prisma/client").TaskStatus,
        statusLabel: row.statusLabel,
        assigneeLabels: row.ownerLabel ? row.ownerLabel.split(", ") : [],
        contextReference: row.contextReference,
      })),
    });
  }, [actions, items, meetingDate, meetingId, meetingSlug, meetingTitle, timeZone]);

  const filtered = useMemo(
    () => filterPendenzen(mergedForDisplay, filter, search),
    [filter, mergedForDisplay, search],
  );

  const openCount = mergedForDisplay.filter(row => !row.isTerminal).length;
  const openCountLabel = formatOpenPendenzenCountLabel(openCount);
  // Avoid showing a partial sort that will move actions under the pointer.
  // Keep existing results visible during later background refreshes.
  const waitingForTasks = initialLoading && (expectedOpenCount > openCount || filter === "all");

  function openAufgabeCreate() {
    window.dispatchEvent(new CustomEvent("meeting-open-inline-task-create"));
  }

  function addMassnahme() {
    const trimmed = createTitle.trim();
    if (!trimmed) return;
    setCreateError(null);
    startTransition(async () => {
      try {
        await meetingWorkspaceApi.actions.create(meetingId, {
          title: trimmed,
          description: createDescription.trim() || null,
          expectedOutcome: createExpectedOutcome.trim() || null,
          ownerPersonId: createOwner?.id ?? null,
          owner: createOwner ? personDisplayLabel(createOwner) : null,
        });
        const res = await fetch(`/api/meetings/${meetingId}/actions`);
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error ?? "Aktualisieren fehlgeschlagen");
        onActionsChange(data.actions);
        setCreateTitle("");
        setCreateDescription("");
        setCreateExpectedOutcome("");
        setCreateOwner(null);
        setShowMassnahmeCreate(false);
      } catch (e) {
        setCreateError(e instanceof Error ? e.message : "Fehler");
      }
    });
  }

  const actionById = useMemo(() => new Map(actions.map((a) => [a.id, a])), [actions]);

  return (
    <section
      id="meeting-section-pendenzen"
      className={mergedForDisplay.length >= 6 ? "space-y-3 focus-within:min-h-[calc(100svh-9rem)]" : "space-y-3"}
      data-testid="meeting-section-pendenzen"
    >
      <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div role="group" aria-label="Status der Pendenzen" className="flex gap-1 rounded-xl bg-[var(--surface-2)] p-1 sm:col-start-2 sm:row-start-1">
          {(["open", "all"] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={`min-h-11 flex-1 rounded-lg px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] ${filter === value ? "bg-[var(--sce-primary)] text-white shadow-sm" : "text-[var(--text-2)] hover:bg-[var(--surface)]"}`}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {value === "open" ? "Offen" : "Alle"}
            </button>
          ))}
        </div>
        <div className="relative min-w-0 sm:col-start-1 sm:row-start-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" aria-hidden />
          <input
            type="search"
            aria-label="Pendenzen nach Nummer, Titel oder Person suchen"
            placeholder="Nummer, Titel oder Person"
            className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-2 text-base text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <p className="flex min-h-5 items-center gap-2 text-xs text-[var(--text-2)] sm:col-span-2" role="status">
          {initialLoading || refreshing ? (
            <>
              <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden />
              {initialLoading ? "Pendenzen werden geladen…" : "Aktualisiere…"}
            </>
          ) : (
            <>{search.trim() ? `${filtered.length} Treffer · ` : ""}{openCountLabel}</>
          )}
        </p>
      </div>

      {canManage ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={workspaceGhostButtonClass}
            onClick={() => setShowMassnahmeCreate((v) => !v)}
            aria-expanded={showMassnahmeCreate}
            data-testid="meeting-action-create-toggle"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="ml-1">Massnahme erfassen</span>
          </button>
          {relatedTasksCreateSlot ? (
            <button
              type="button"
              className={workspaceGhostButtonClass}
              onClick={openAufgabeCreate}
              data-testid="meeting-pendenzen-aufgabe-create-toggle"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="ml-1">Aufgabe erstellen</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {canManage && showMassnahmeCreate ? (
        <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
          <input
            className={workspaceInputClass}
            value={createTitle}
            onChange={(e) => setCreateTitle(e.target.value)}
            placeholder="Massnahme"
          />
          <textarea
            className={workspaceInputClass}
            rows={2}
            value={createDescription}
            onChange={(e) => setCreateDescription(e.target.value)}
            placeholder="Beschreibung (optional)"
          />
          <textarea
            className={workspaceInputClass}
            rows={2}
            value={createExpectedOutcome}
            onChange={(e) => setCreateExpectedOutcome(e.target.value)}
            placeholder="Erwartetes Ergebnis (optional)"
          />
          <MeetingWorkspacePeopleField
            label="Verantwortliche/r (optional)"
            selected={createOwner}
            onSelect={setCreateOwner}
            onClear={() => setCreateOwner(null)}
          />
          {createError ? <p className="text-sm text-red-600">{createError}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={workspaceGhostButtonClass} onClick={() => setShowMassnahmeCreate(false)}>
              Abbrechen
            </button>
            <button
              type="button"
              className={workspacePrimaryButtonClass}
              disabled={pending || !createTitle.trim()}
              onClick={addMassnahme}
            >
              Speichern
            </button>
          </div>
        </div>
      ) : null}

      {relatedTasksCreateSlot ? <div className="min-w-0"><ContextRelatedTasksPanelView {...relatedTasksCreateSlot} /></div> : null}

      {error ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-red-600">
          <span>{error}</span>
          <button type="button" className={workspaceGhostButtonClass} onClick={() => void load("refresh")}>
            Erneut versuchen
          </button>
        </div>
      ) : null}

      {!initialLoading && !error && filtered.length === 0 ? (
        <p className="text-sm text-[var(--text-2)]">{search.trim() ? "Keine Treffer im gewählten Filter." : "Keine Pendenzen für den gewählten Filter."}</p>
      ) : null}

      <div className="space-y-2" aria-busy={initialLoading || refreshing}>
        {waitingForTasks ? (
          <div aria-hidden="true" className="space-y-2">
            {[0, 1, 2].map(key => (
              <div key={key} className="h-16 rounded-xl bg-[var(--surface-2)] motion-safe:animate-pulse" />
            ))}
          </div>
        ) : filtered.map((row) => {
          if (row.sourceKind === "MASSNAHME") {
            const action = actionById.get(row.sourceId);
            if (!action) return null;
            return (
              <div key={row.dedupeKey} data-pendenz-source="massnahme" className="space-y-1">
                <span className="inline-block rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Massnahme · {pendenzReference(row.sourceKind, row.sourceId)}
                </span>
                <MeetingActionRow
                  action={action}
                  meetingId={meetingId}
                  canManage={canManage}
                  origin={actionOrigins[action.id]}
                  onUpdated={(updated) => {
                    onActionsChange(
                      actions.map((entry) => (entry.id === action.id ? { ...entry, ...updated } : entry)),
                    );
                  }}
                  onRemoved={() => {
                    onActionsChange(actions.filter((entry) => entry.id !== action.id));
                  }}
                />
              </div>
            );
          }
          return <TaskPendenzRow key={row.dedupeKey} item={row} dateFormat={dateFormat} />;
        })}
      </div>
    </section>
  );
}
