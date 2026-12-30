"use client";
import { MEETING_ATTENDANCE_TONE } from "@/lib/meetings/meeting-protocol-labels";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { PersonPreview } from "@/components/shared/PersonPreview";


import { MEETING_PARTICIPANT_STATUS_LABEL } from "@/lib/meetings/meeting-protocol-labels";


import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Clock3, Plus, Trash2 } from "lucide-react";
import { SceExpandablePanel } from "@/components/sce/page/SceExpandablePanel";
import {
  MeetingInitiativeLinkSelect,
  type InitiativeLinkOption,
} from "@/components/admin/meetings/workspace/MeetingInitiativeLinkSelect";
import {
  MeetingWorkspacePeopleField,
  personDisplayLabel,
  personPickerFromIds,
} from "@/components/admin/meetings/workspace/MeetingWorkspacePeopleField";
import type { PersonPickerResult } from "@/components/shared/PeoplePicker";
import {
  AGENDA_DURATION_PRESETS_MIN,
  agendaExceedsMeetingPlannedTime,
  sumAgendaPlannedMinutes,
} from "@/lib/meetings/agenda-duration";
import { buildAgendaItemCollapsedMetadata } from "@/lib/meetings/agenda-item-presentation";
import { buildAgendaItemOutcomeLinkLabels } from "@/lib/meetings/agenda-item-outcome-presentation";
import {
  MEETING_FOCUS_DECISION_QUERY,
  MEETING_FOCUS_ACTION_QUERY,
  MEETING_TRAKTANDUM_QUERY_PARAM,
} from "@/lib/meetings/meeting-traktandum-navigation";
import { buildDecisionOutcomeOrigin } from "@/lib/meetings/meeting-outcome-origin-client";
import { MeetingOutcomeOriginLinks } from "@/components/admin/meetings/workspace/MeetingOutcomeOriginLinks";
import { useMeetingWorkspaceRecordFocus } from "@/components/admin/meetings/workspace/useMeetingWorkspaceRecordFocus";
import { buildCanonicalAgendaDisplayOrderMap } from "@/lib/meetings/agenda-display-order";
import { meetingWorkspaceApi } from "@/lib/meetings/meeting-workspace-mutations";
import type { MeetingSubEntities } from "@/lib/meetings/queries";
import type { MeetingApprovalWorkspaceData } from "@/lib/meetings/meeting-approval-workspace-data";
import type { MeetingActionStatus, MeetingStatus } from "@prisma/client";
import { meetingApprovalAggregateStatusLabel } from "@/lib/meetings/meeting-approval-presentation";
const MeetingCarryForwardPanel = dynamic(() => import("./MeetingCarryForwardPanel").then(m => m.MeetingCarryForwardPanel), {
  loading: () => <p role="status" className="py-2 text-sm">Übernahmen werden geladen …</p>,
});
import { useMeetingAgendaTimer } from "@/components/admin/meetings/workspace/MeetingAgendaTimerProvider";
import {
  MeetingSitzungsmodusStartButton,
} from "@/components/admin/meetings/workspace/MeetingSitzungsmodusStartButton";
import { MeetingSitzungsmodusCompactResume } from "@/components/admin/meetings/workspace/MeetingSitzungsmodusCompactResume";
import {
  workspaceGhostButtonClass,
  workspaceInputClass,
  workspacePanelClass,
  workspacePrimaryButtonClass,
} from "./meetingWorkspaceFieldClasses";
import dynamic from "next/dynamic";
import { MeetingTraktandumAgendaNotes } from "@/components/admin/meetings/workspace/MeetingTraktandumAgendaNotes";
import { MeetingOutcomeMoreActionsMenu } from "@/components/admin/meetings/workspace/MeetingOutcomeMoreActionsMenu";
import type { MeetingTraktandumTaskCreateBaseProps } from "@/components/admin/meetings/workspace/MeetingTraktandumAufgabeCreate";

// Keep the agenda and start control immediately available. These controls
// belong to the participant and decision panels and load on first expansion.
const SendEventInvitations = dynamic(
  () => import("@/components/admin/participation/SendEventInvitations").then(m => m.SendEventInvitations),
  { loading: () => <span role="status">Einladungen werden geladen …</span> },
);
const MeetingDecisionApprovalPanel = dynamic(
  () => import("@/components/admin/meetings/approval/MeetingDecisionApprovalPanel"),
  { loading: () => <p role="status">Freigabe wird geladen …</p> },
);
const MeetingDecisionTasksPanel = dynamic(
  () => import("./MeetingDecisionTasksPanel").then(m => m.MeetingDecisionTasksPanel),
  { loading: () => <p role="status">Aufgaben werden geladen …</p> },
);

function meetingSectionDomId(title: string): string {
  return `meeting-section-${title.toLowerCase().replace(/\s+/g, "-")}`;
}

type AgendaItem = MeetingSubEntities["agendaItems"][number];
type Participant = MeetingSubEntities["participants"][number];
type Decision = MeetingSubEntities["decisions"][number];
type MeetingAction = MeetingSubEntities["actions"][number];

type SectionProps<T> = {
  meetingId: string;
  canManage: boolean;
  items: T[];
  onItemsChange: (items: T[]) => void;
  onDirtyChange?: (dirty: boolean) => void;
};

function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
      {message}
    </p>
  );
}

/** Body-only wrapper for stacked workspace sections (heading lives in collapsible shell). */
function MeetingSectionBody({
  children,
  toolbar,
  legacySectionId,
}: {
  children: ReactNode;
  toolbar?: ReactNode;
  legacySectionId: string;
}) {
  return (
    <div id={legacySectionId} className="min-w-0 space-y-3" data-testid={legacySectionId}>
      {toolbar ? (
        <div className="flex flex-wrap items-center justify-end gap-2">{toolbar}</div>
      ) : null}
      {children}
    </div>
  );
}

const MeetingTraktandumOutcomeActions = dynamic(
  () => import("./MeetingTraktandumOutcomeActions").then(module => module.MeetingTraktandumOutcomeActions),
  { loading: () => <p role="status">Aktionen werden geladen …</p> },
);

const agendaPrimary = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-[var(--sce-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50";
function validMinutes(value: string) {
  return !value || (Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= 2147483647);
}

export function MeetingAgendaSection({
  startMs, zone,
  hasHeaderStart = false,
  meetingId,
  meetingSlug,
  meetingTitle,
  meetingPlannedDurationMin,
  canManage,
  items,
  decisions,
  actions,
  onItemsChange,
  onDecisionsChange,
  onActionsChange,
  onDirtyChange,
  meetingTaskCreate,
  agendaLinkedTaskCountMap,
  agendaLinkedTasks,
  onTasksChanged,
}: SectionProps<AgendaItem> & {
  startMs?: number;
  zone?: string;
  hasHeaderStart?: boolean;
  meetingSlug: string;
  meetingTitle: string;
  meetingPlannedDurationMin?: number | null;
  decisions: Decision[];
  actions: MeetingAction[];
  onDecisionsChange: (items: Decision[]) => void;
  onActionsChange: (items: MeetingAction[]) => void;
  meetingTaskCreate?: MeetingTraktandumTaskCreateBaseProps | null;
  agendaLinkedTaskCountMap?: ReadonlyMap<string, number>;
  agendaLinkedTasks: import("@/lib/meetings/agenda-item-ergebnisse").AgendaLinkedTaskSummary[];
  onTasksChanged?: (summary: import("@/lib/meetings/agenda-item-ergebnisse").AgendaLinkedTaskSummary) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [newTitle, setNewTitle] = useState("");

  const [creating, setCreating] = useState(false);
  const [newOwner, setNewOwner] = useState<PersonPickerResult | null>(null);
  const [newMinutes, setNewMinutes] = useState("");
  const budget = meetingPlannedDurationMin && meetingPlannedDurationMin > 0 ? meetingPlannedDurationMin : null;
  const untimed = items.filter(item => !item.durationMin).length;
  const [dropAt,setDropAt] = useState<number | null>(null);
  const moved = useRef(false);
  const drag = useRef<number | null>(null);
  const clock = new Intl.DateTimeFormat("de-CH",{timeZone:zone,hour:"2-digit",minute:"2-digit"});
  let cursor = startMs;
  const times = items.map(row => {
    const time = cursor != null && Number.isFinite(cursor) ? clock.format(cursor) : "";
    cursor = time && row.durationMin ? Number(cursor) + row.durationMin * 60000 : undefined;
    return time;
  });
  function move(from:number,to:number) {
    if (!canManage || pending || from===to || !items[from] || !items[to]) return;
    const ordered = [...items];
    ordered.splice(from,1);
    ordered.splice(to,0,items[from]!);
    setError(null);
    startTransition(async () => {
      try {
        const response = await fetch("/api/meetings/"+meetingId+"/agenda",{
          method:"PATCH",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({before:items.map(i=>i.id),after:ordered.map(i=>i.id)})
        });
        if (!response.ok) throw new Error((await response.json()).error);
        await refreshFromServer();
      } catch(err) {
        setError(err instanceof Error ? err.message : "Reihenfolge prüfen und neu laden.");
      }
    });
  }
  function clearNew() {
    setNewTitle("");
    setNewOwner(null);
    setNewMinutes("");
    setCreating(false);
    setError(null);
    onDirtyChange?.(false);
  }

  async function refreshFromServer() {
    const res = await fetch(`/api/meetings/${meetingId}/agenda`);
    const data = await res.json();
    if (res.ok && Array.isArray(data.items)) {
      onItemsChange(data.items);
    } else throw new Error("Bitte lade die Traktanden erneut.");
  }

  function addItem() {
    const title = newTitle.trim();
    if (!title) return;
    setError(null);
    startTransition(async () => {
      try {
        const nextIndex = items.length > 0 ? Math.max(...items.map((i) => i.orderIndex)) + 1 : 0;
        const { item } = await meetingWorkspaceApi.agenda.create(meetingId, {
          title, orderIndex: nextIndex, ownerPersonId: newOwner?.id ?? null,
          durationMin: newMinutes ? Number(newMinutes) : null,
        });
        clearNew();
        onItemsChange([...items, {
          id: item.id, title, orderIndex: nextIndex, status: "OPEN", notes: null,
          owner: newOwner ? personDisplayLabel(newOwner) : null,
          ownerPersonId: newOwner?.id ?? null, ownerImageUrl: newOwner?.imageUrl,
          durationMin: newMinutes ? Number(newMinutes) : null,
          initiativeId: null, initiative: null, sourceAgendaItemId: null,
        }]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Fehler");
      }
    });
  }

  function saveItem(item: AgendaItem, draft: Record<string, unknown>) {
    setError(null);
    startTransition(async () => {
      try {
        await meetingWorkspaceApi.agenda.update(meetingId, item.id, draft);
        await refreshFromServer();
        onDirtyChange?.(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Fehler");
      }
    });
  }

  function deleteItem(itemId: string) {
    setError(null);
    startTransition(async () => {
      try {
        await meetingWorkspaceApi.agenda.remove(meetingId, itemId);
        onItemsChange(items.filter((i) => i.id !== itemId));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Fehler");
      }
    });
  }

  const agendaTotalMin = useMemo(() => sumAgendaPlannedMinutes(items), [items]);
  const agendaDisplayOrder = useMemo(() => buildCanonicalAgendaDisplayOrderMap(items), [items]);
  const exceedsPlanned = agendaExceedsMeetingPlannedTime({
    agendaTotalMin,
    meetingPlannedDurationMin,
  });

  return (
    <MeetingSectionBody legacySectionId={meetingSectionDomId("Traktanden")}>
      {canManage ? (
        <div className="mb-3 w-full min-w-0">
          <MeetingSitzungsmodusCompactResume hasHeaderStart={hasHeaderStart} agendaItems={items} actions={actions} />
          {!hasHeaderStart && <MeetingSitzungsmodusStartButton />}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border)] pb-4">
        <div className="min-w-0 flex-[1_1_14rem] space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
            <strong>{agendaTotalMin}{budget ? " von " + budget : ""} Min. geplant</strong>
            {budget && <span className="text-xs text-[var(--text-2)]">{exceedsPlanned
              ? `${agendaTotalMin - budget} Min. über Plan` : `${budget - agendaTotalMin} Min. frei`}</span>}
          </div>
          {budget && <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-[var(--surface)]">
            <div className="h-full rounded-full bg-[var(--sce-primary)]" style={{ width: Math.min(100, agendaTotalMin / budget * 100) + "%" }} />
          </div>}
          {untimed > 0 && <p className="text-xs text-[var(--text-2)]">{untimed} ohne Zeitangabe</p>}
        </div>
        {canManage && !creating && (
          <button type="button" className={workspaceGhostButtonClass+" min-h-11"} onClick={() => setCreating(true)}>
            <Plus size={16} aria-hidden /> Traktandum
          </button>
        )}
      </div>
      <ErrorBanner message={error} />
      {canManage && creating && (
        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <label className="block text-sm font-semibold">Neues Traktandum
            <input className={workspaceInputClass + " mt-1"} value={newTitle} autoFocus disabled={pending}
              onChange={e => { setNewTitle(e.target.value); onDirtyChange?.(true); }} placeholder="Titel" />
          </label>
          <MeetingWorkspacePeopleField label="Verantwortlich" selected={newOwner} disabled={pending}
            onSelect={person => { setNewOwner(person); onDirtyChange?.(true); }}
            onClear={() => { setNewOwner(null); onDirtyChange?.(true); }} />
          <label className="block text-sm font-medium">Dauer in Minuten (optional)
            <input type="number" min={1} step={1} className={workspaceInputClass + " mt-1"} disabled={pending}
              value={newMinutes} onChange={e => { setNewMinutes(e.target.value); onDirtyChange?.(true); }} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={workspaceGhostButtonClass} onClick={clearNew} disabled={pending}>Abbrechen</button>
            <button type="button" className={agendaPrimary} disabled={pending || !newTitle.trim() || !validMinutes(newMinutes)} onClick={addItem}>Hinzufügen</button>
          </div>
        </div>
      )}
      {canManage ? (
        <MeetingCarryForwardPanel
          meetingId={meetingId}
          canManage={canManage}
          onApplied={async () => {
            await refreshFromServer();
          }}
        />
      ) : null}
      {items.length === 0 ? (
        <p className="text-sm text-[var(--text-2)]">Noch keine Traktanden — erfasse den Ablauf der Sitzung.</p>
      ) : (
        items.map((item,i) => (
            <div key={item.id} data-agenda-position={i} className={"flex items-center gap-1 rounded-lg " + (dropAt === i ? "ring-2 ring-[var(--sce-primary)]" : "")}>
              {canManage && items.length>1 && <button type="button" disabled={pending}
                className="min-h-11 min-w-8 touch-none cursor-grab rounded-lg text-[var(--text-2)] hover:bg-[var(--sce-sand)]"
                aria-label={item.title+" verschieben"} title="Ziehen oder Position wählen"
                onPointerDown={event=>{event.currentTarget.setPointerCapture(event.pointerId); moved.current=false;drag.current=i;}}
                onPointerMove={event=>{
                  if (drag.current!==i) return;
                  const row=document.elementFromPoint(event.clientX,event.clientY)?.closest("[data-agenda-position]");
                  setDropAt(row ? Number(row.getAttribute("data-agenda-position")) : null);
                }}
                onPointerCancel={()=>{drag.current=null;setDropAt(null);}}
                onPointerUp={()=>{
                  if(drag.current===i && dropAt!==null && dropAt!==i) {moved.current=true;move(i,dropAt);}
                  drag.current=null;setDropAt(null);
                }}
                onKeyDown={event=>{
                  if(["ArrowUp","ArrowDown"].includes(event.key)){
                    event.preventDefault();move(i,i+(event.key==="ArrowUp"?-1:1));
                  }
                }}
                onClick={event=>{
                  if(event.detail && moved.current) return;
                  const target=window.prompt("Position (1–"+items.length+")",String(i+1));
                  if(target) move(i,Number(target)-1);
                }}>⠿</button>}
              <div className="min-w-0 flex-1">
          <AgendaItemRow
            key={item.id}
            startLabel={times[i]}
                index={agendaDisplayOrder.get(item.id) ?? 0}
            item={item}
            canManage={canManage}
            pending={pending}
            relatedDecisions={decisions.filter((d) => d.sourceAgendaItemId === item.id)}
            decisions={decisions}
            actions={actions}
            meetingId={meetingId}
            meetingSlug={meetingSlug}
            meetingTitle={meetingTitle}
            agendaLinkedTasks={agendaLinkedTasks}
            onSave={(draft) => saveItem(item, draft)}
            onDelete={() => deleteItem(item.id)}
            onDirty={() => onDirtyChange?.(true)}
            onDecisionCreated={async () => {
              const res = await fetch(`/api/meetings/${meetingId}/decisions`);
              const data = await res.json();
              if (res.ok && Array.isArray(data.decisions)) onDecisionsChange(data.decisions);
            }}
            onActionCreated={async () => {
              const res = await fetch(`/api/meetings/${meetingId}/actions`);
              const data = await res.json();
              if (res.ok && Array.isArray(data.actions)) onActionsChange(data.actions);
            }}
            onNotesUpdated={(notes) => {
              onItemsChange(items.map((row) => (row.id === item.id ? { ...row, notes } : row)));
            }}
            meetingTaskCreate={meetingTaskCreate}
            agendaLinkedTaskCountMap={agendaLinkedTaskCountMap}
            onTaskCreated={onTasksChanged}
          />
        </div></div>))
      )}
    </MeetingSectionBody>
  );
}

function AgendaItemTimerStartButton({ itemId }: { itemId: string }) {
  const timer = useMeetingAgendaTimer();
  if (!timer) return null;

  return (
    <button
      type="button"
      className={`${workspaceGhostButtonClass} inline-flex shrink-0 items-center gap-1 text-xs`}
      data-testid={`meeting-agenda-timer-start-${itemId}`}
      onClick={(e) => {
        e.stopPropagation();
        timer.startTopicAndTimer(itemId);
      }}
    >
      <Clock3 className="h-3.5 w-3.5" aria-hidden />
      Timer starten
    </button>
  );
}

function AgendaItemRow({
  startLabel,
  index,
  item,
  canManage,
  pending,
  relatedDecisions,
  decisions,
  actions,
  meetingId,
  meetingSlug,
  meetingTitle,
  agendaLinkedTasks,
  onSave,
  onDelete,
  onDirty,
  onDecisionCreated,
  onActionCreated,
  onTaskCreated,
  onNotesUpdated,
  meetingTaskCreate,
  agendaLinkedTaskCountMap,
}: {
  startLabel?: string;
  index: number;
  item: AgendaItem;
  canManage: boolean;
  pending: boolean;
  relatedDecisions: Decision[];
  decisions: Decision[];
  actions: MeetingAction[];
  agendaLinkedTaskCountMap?: ReadonlyMap<string, number>;
  meetingId: string;
  meetingSlug: string;
  meetingTitle: string;
  agendaLinkedTasks: import("@/lib/meetings/agenda-item-ergebnisse").AgendaLinkedTaskSummary[];
  onSave: (draft: Record<string, unknown>) => void;
  onDelete: () => void;
  onDirty: () => void;
  onDecisionCreated: () => void | Promise<void>;
  onActionCreated: () => void | Promise<void>;
  onTaskCreated?: (
    summary: import("@/lib/meetings/agenda-item-ergebnisse").AgendaLinkedTaskSummary,
  ) => void | Promise<void>;
  onNotesUpdated: (notes: string) => void;
  meetingTaskCreate?: MeetingTraktandumTaskCreateBaseProps | null;
}) {
  const [title, setTitle] = useState(item.title);
  const [notes, setNotes] = useState(item.notes ?? "");
  const [status, setStatus] = useState(item.status);
  const [durationMin, setDurationMin] = useState(
    item.durationMin == null ? "" : AGENDA_DURATION_PRESETS_MIN.some(n => n === item.durationMin) ? String(item.durationMin) : "custom",
  );
  const [customDuration, setCustomDuration] = useState(durationMin === "custom" ? String(item.durationMin) : "");
  const [ownerPerson, setOwnerPerson] = useState<PersonPickerResult | null>(
    personPickerFromIds(item.ownerPersonId, item.owner, item.ownerImageUrl),
  );
  const initiativeFromItem = item.initiative;
  const [initiative, setInitiative] = useState<InitiativeLinkOption | null>(
    initiativeFromItem
      ? {
          id: initiativeFromItem.id,
          slug: initiativeFromItem.slug,
          title: initiativeFromItem.title,
          status: initiativeFromItem.status,
        }
      : null,
  );

  const collapsedMetadata = [
    ...buildAgendaItemCollapsedMetadata({ ...item, owner: null, ownerPersonId: null }),
    ...buildAgendaItemOutcomeLinkLabels(item.id, decisions, actions, agendaLinkedTaskCountMap),
  ];
  const searchParams = useSearchParams();
  const traktandumFocusId = searchParams?.get(MEETING_TRAKTANDUM_QUERY_PARAM);
  const openFromDeepLink = traktandumFocusId === item.id;
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openFromDeepLink) return;
  const frame = window.requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [openFromDeepLink]);

  return (
    <div ref={panelRef} className="min-w-0">
    <SceExpandablePanel
      defaultOpen={openFromDeepLink}
      testId={`meeting-agenda-item-${item.id}`}
      summary={
        <span className="flex min-w-0 items-start gap-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--sce-sand)] text-xs font-bold text-[var(--sce-ink-on-sand)]">{index}</span>
          <span className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere] md:flex md:items-center md:justify-between md:gap-4 md:space-y-0">
            <span className="block text-[0.9375rem] font-semibold leading-6">{item.title}</span>
            <span data-testid={`meeting-agenda-item-${item.id}-summary-meta`} className="flex flex-wrap md:shrink-0 md:max-w-[45%] md:justify-end items-center gap-x-3 gap-y-1.5 text-xs font-normal text-[var(--text-2)]">
              {item.owner && <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[var(--foreground)]">
                <PersonAvatar name={item.owner} imageUrl={item.ownerImageUrl} size={24} />{item.owner}
              </span>}
              {startLabel && <span className="tabular-nums">{startLabel} Uhr</span>}
                  {collapsedMetadata.map((part,i) => <span key={i}>{part}</span>)}
            </span>
            {initiativeFromItem && <span className="block text-xs font-normal text-[var(--text-2)]">↗ {initiativeFromItem.title}</span>}
          </span>
        </span>
      }
    >
      {canManage ? (
        <div className="space-y-3">
          <AgendaItemTimerStartButton itemId={item.id} />
          <input aria-label="Titel" className={workspaceInputClass} value={title} onChange={(e) => { setTitle(e.target.value); onDirty(); }} />
          <textarea
            className={`${workspaceInputClass} min-h-[80px]`}
            aria-label="Notizen"
            value={notes}
            onChange={(e) => { setNotes(e.target.value); onDirty(); }}
            placeholder="Notizen"
          />
          <MeetingWorkspacePeopleField
            label="Traktanden-Verantwortliche/r"
            selected={ownerPerson}
            onSelect={(person) => { setOwnerPerson(person); onDirty(); }}
            onClear={() => { setOwnerPerson(null); onDirty(); }}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--muted)]">Geplante Dauer</label>
              <select
                className={workspaceInputClass}
                aria-label="Geplante Dauer"
                value={durationMin}
                onChange={(e) => { setDurationMin(e.target.value); onDirty(); }}
              >
                <option value="">Keine Angabe</option>
                {AGENDA_DURATION_PRESETS_MIN.map((preset) => (
                  <option key={preset} value={String(preset)}>
                    {preset} min
                  </option>
                ))}
                <option value="custom">Eigene Dauer…</option>
              </select>
            </div>
            {durationMin === "custom" ? (
              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--muted)]">Minuten</label>
                <input
                  type="number"
                  min={1}
                  className={workspaceInputClass}
                  aria-label="Minuten"
                  value={customDuration}
                  onChange={(e) => { setCustomDuration(e.target.value); onDirty(); }}
                />
              </div>
            ) : null}
          </div>
          <MeetingInitiativeLinkSelect value={initiative} onChange={(next) => { setInitiative(next); onDirty(); }} />
          <select
            className={workspaceInputClass}
            aria-label="Status"
            value={status}
            onChange={(e) => { setStatus(e.target.value as AgendaItem["status"]); onDirty(); }}
          >
            <option value="OPEN">Offen</option>
            <option value="DISCUSSED">Besprochen</option>
            <option value="SKIPPED">Übersprungen</option>
          </select>
          {relatedDecisions.length > 0 ? (
            <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Beschlüsse</p>
              <ul className="space-y-1 text-sm">
                {relatedDecisions.map((d) => (
                  <li key={d.id} className="font-medium text-[var(--foreground)]">
                    {d.title}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <MeetingTraktandumOutcomeActions
            meetingId={meetingId}
            meetingSlug={meetingSlug}
            meetingTitle={meetingTitle}
            agendaItemId={item.id}
            agendaTitle={item.title}
            agendaPosition={index}
            agendaNotes={notes}
            canManage={canManage}
            testIdPrefix={`meeting-agenda-item-${item.id}`}
            onDecisionCreated={onDecisionCreated}
            onActionCreated={onActionCreated}
            onTaskCreated={onTaskCreated}
            meetingTaskCreate={meetingTaskCreate}
            decisions={decisions}
            actions={actions}
            agendaLinkedTasks={agendaLinkedTasks}
            onNotesUpdated={(merged) => {
              setNotes(merged);
              onNotesUpdated(merged);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={agendaPrimary}
              disabled={pending || !title.trim() || (durationMin === "custom" && (!customDuration || !validMinutes(customDuration)))}
              onClick={() => {
                const resolvedDuration =
                  durationMin === "custom"
                    ? customDuration
                    : durationMin === ""
                      ? null
                      : durationMin;
                onSave({
                  title: title.trim(),
                  notes,
                  status,
                  durationMin: resolvedDuration,
                  ownerPersonId: ownerPerson?.id ?? null,
                  owner: ownerPerson ? personDisplayLabel(ownerPerson) : null,
                  initiativeId: initiative?.id ?? null,
                });
              }}
            >
              Speichern
            </button>
            <button type="button" className={workspaceGhostButtonClass} aria-label={"Traktandum l\u00f6schen"} disabled={pending} onClick={onDelete}>
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2 text-sm text-[var(--text-2)]">
          <MeetingTraktandumAgendaNotes
            meetingId={meetingId}
            agendaItemId={item.id}
            agendaItem={item}
            canManage={canManage}
            testIdPrefix={`meeting-agenda-item-${item.id}`}
            onNotesSaved={(merged) => {
              setNotes(merged ?? "");
              onNotesUpdated(merged ?? "");
            }}
          />
          {item.owner ? <p className="flex items-center gap-2">Verantwortlich: <PersonAvatar name={item.owner} imageUrl={item.ownerImageUrl} size={24} />{item.owner}</p> : null}
          {item.durationMin ? <p>Dauer: {item.durationMin} min</p> : null}
          {initiativeFromItem ? (
            <p>
              Aufgabe:{" "}
              <Link href={`/vereinsleitung/initiativen/${initiativeFromItem.slug}`} className="font-semibold text-[var(--sce-primary)]">
                {initiativeFromItem.title}
              </Link>{" "}
              ({initiativeFromItem.status})
            </p>
          ) : null}
          {relatedDecisions.length > 0 ? (
            <div className="mt-2 space-y-1">
              <p className="text-xs font-semibold text-[var(--muted)]">Beschlüsse</p>
              {relatedDecisions.map((d) => (
                <p key={d.id}>{d.title}</p>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </SceExpandablePanel>
    </div>
  );
}

export function MeetingParticipantsSection({
  meetingId,
  canManage,
  items,
  onItemsChange,
  onDirtyChange,
  meetingDate, timeZone = "Europe/Zurich",
  allowInvitations = false,
}: SectionProps<Participant> & { meetingDate?: string | Date; timeZone?: string; allowInvitations?: boolean }) {
  const [filter, setFilter] = useState("ALL");
  const invited = items.filter(p => p.status === "INVITED");
  const showReplies = canManage && allowInvitations && invited.length > 0;
  function reply(p: Participant) {
    if (!meetingDate || !p.invitationStartsAt || +new Date(p.invitationStartsAt) !== +new Date(meetingDate)) return "OPEN";
    return p.invitationReply ?? "OPEN";
  }
  const labels = { YES: "Zugesagt", MAYBE: "Vielleicht", NO: "Abgesagt", OPEN: "Offen" };
  function matches(p: Participant, key: string) {
    if (key === "PROPOSE") return reply(p) === "MAYBE" && !!p.proposedStartAt;
    return reply(p) === key;
  }
  const count = (key: string) => invited.filter(p => matches(p,key)).length;
  const open = count("OPEN");
  const proposals = count("PROPOSE");
  const active = showReplies && filter !== "ALL" && count(filter) ? filter : "ALL";
  const visible = active === "ALL" ? items : invited.filter(p => matches(p,active));
  const toggle = (key:string) => setFilter(active === key ? "ALL" : key);
  const attendance = Object.entries(MEETING_PARTICIPANT_STATUS_LABEL);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [selectedPerson, setSelectedPerson] = useState<PersonPickerResult | null>(null);
  const [role, setRole] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);

  function addParticipant() {
    if (!selectedPerson) return;
    setError(null);
    startTransition(async () => {
      try {
        const { participant } = await meetingWorkspaceApi.participants.create(meetingId, {
          personId: selectedPerson.id,
          name: personDisplayLabel(selectedPerson),
          role: role.trim() || null,
          status: "INVITED",
        });
        onItemsChange([...items, participant]);
        setShowAddForm(false);
        setSelectedPerson(null);
        setRole("");
        onDirtyChange?.(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Fehler");
      }
    });
  }

  const [review, setReview] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<string | null>(null);
  function approveProposal(person: Participant) {
    if (!meetingDate || !person.proposedStartAt || pending || accepted) return;
    const proposal = {
      participantId: person.id, previous: new Date(meetingDate).toISOString(),
      start: new Date(person.proposedStartAt).toISOString(),
    };
    setError(null);
    startTransition(async () => {
      try {
        const response = await fetch("/api/meetings/" + encodeURIComponent(meetingId), {
          method: "PUT", headers: {"Content-Type":"application/json"},
          body: JSON.stringify({acceptProposal:proposal}),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Vorschlag konnte nicht übernommen werden.");
        const info = result.notifications;
        setAccepted("Termin geändert · " + (info?.sent ?? 0) + " E-Mails angenommen" +
          (info?.failed ? " · Versand unvollständig. Bitte prüfe die Einladungen." : ""));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Bitte lade die Sitzung neu.");
      }
    });
  }
  function updateStatus(participant: Participant, status: Participant["status"]) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await meetingWorkspaceApi.participants.update(meetingId, participant.id, { status, beforeStatus: participant.status });
        if (result?.participant?.id !== participant.id || result.participant.status !== status) {
          throw new Error("Anwesenheit nicht bestätigt. Bitte Sitzung neu laden.");
        }
        onItemsChange(items.map((p) => (p.id === participant.id ? { ...p, status: result.participant.status } : p)));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Fehler");
      }
    });
  }

  if (accepted) return <div className="space-y-3 rounded-xl bg-[var(--sce-sand)] p-4">
    <p role="status">{accepted}</p>
    <button type="button" className={agendaPrimary} onClick={()=>window.location.reload()}>Aktualisierte Sitzung öffnen</button>
  </div>;
  return (
    <MeetingSectionBody
      legacySectionId={meetingSectionDomId("Teilnehmer")}
      toolbar={
        canManage ? (
          <button
            type="button"
            className={workspaceGhostButtonClass}
            disabled={pending}
            aria-expanded={showAddForm}
            onClick={() => { setFilter("ALL"); setShowAddForm((v) => !v); }}
            data-testid="meeting-participants-add-toggle"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="ml-1">Teilnehmer hinzufügen</span>
          </button>
        ) : null
      }
    >
      <ErrorBanner message={error} />
      {showReplies && !showAddForm && (
        <section aria-label="Rückmeldungen" className="@container space-y-3 rounded-2xl bg-[var(--sce-sand)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Rückmeldungen</h3>
            <span className="text-xs text-[var(--text-2)]">{invited.length - open} von {invited.length} beantwortet</span>
          </div>
          <div className="grid grid-cols-2 gap-2 @[27rem]:grid-cols-4">
            {Object.entries(labels).map(([key,label]) => (
              <button key={key} type="button" aria-label={label + " " + count(key)} aria-pressed={active === key} disabled={!count(key)}
                onClick={() => toggle(key)}
                className="flex min-h-12 flex-wrap items-center justify-between gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium enabled:hover:border-[var(--sce-primary)] aria-pressed:border-[var(--sce-primary)] aria-pressed:ring-1 aria-pressed:ring-[var(--sce-primary)]">
                {label}<strong className="text-lg tabular-nums">{count(key)}</strong>
              </button>
            ))}
          </div>
          {proposals > 0 && <button type="button" onClick={() => toggle("PROPOSE")} aria-pressed={active === "PROPOSE"}
            className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-[var(--sce-primary)] aria-pressed:underline">
            <Clock3 size={16} aria-hidden />{proposals} {proposals === 1 ? "Zeitvorschlag" : "Zeitvorschläge"} prüfen
          </button>}
          <SendEventInvitations key={items.map(p => p.id + p.status + reply(p)).join()} resourceKey={`meeting:${meetingId}`} allowReminder={open > 0} />
        </section>
      )}
      {canManage && showAddForm ? (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
          <div className="min-w-0 basis-full">
            <MeetingWorkspacePeopleField
              label="Teilnehmer/in"
              disabled={pending}
              selected={selectedPerson}
              onSelect={setSelectedPerson}
              onClear={() => setSelectedPerson(null)}
            />
          </div>
          <input aria-label="Rolle (optional)" disabled={pending} className={workspaceInputClass} value={role} onChange={(e) => setRole(e.target.value)} placeholder="Rolle (optional)" />
          <button
            type="button" disabled={pending}
            className={workspaceGhostButtonClass}
            onClick={() => {
              setError(null);
              setShowAddForm(false);
              setSelectedPerson(null);
              setRole("");
            }}
          >
            Abbrechen
          </button>
          <button type="button" className={workspacePrimaryButtonClass} disabled={pending || !selectedPerson} onClick={addParticipant}>
            Speichern
          </button>
        </div>
      ) : null}
      {items.length === 0 ? (
        <p className="text-sm text-[var(--text-2)]">Noch keine Teilnehmer erfasst.</p>
      ) : (
        <div className="@container overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          {active === "ALL" ? <p className="grid grid-cols-2 gap-x-2 gap-y-2 bg-[var(--sce-sand)] @[32rem]:grid-cols-4 px-4 py-3 text-xs text-[var(--text-2)]" aria-live="polite">
            {showReplies && <span className="col-span-full font-semibold text-[var(--foreground)]">Anwesenheit vor Ort</span>}
            {attendance.map(([status, label]) => {
              const count = items.filter(p => p.status === status).length;
              return count ? <span key={status} data-sce-status-tone={MEETING_ATTENDANCE_TONE[status as Participant["status"]]} className="inline-flex w-fit items-center gap-1 rounded-full border px-2.5 py-1 font-medium"><strong>{count}</strong> {label}</span> : null;
            })}
          </p> : null}
          {active !== "ALL" && <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
            <span role="status">{active === "PROPOSE" ? "Zeitvorschläge" : labels[active as keyof typeof labels]} · {visible.length}</span>
            <button type="button" className="min-h-10 font-semibold text-[var(--sce-primary)]" onClick={() => setFilter("ALL")}>Alle anzeigen</button>
          </div>}
          {active === "PROPOSE" && meetingDate && <p className="px-4 pb-3 text-sm text-[var(--text-2)]">
            Bisheriger Beginn · {new Date(meetingDate).toLocaleString("de-CH", {timeZone,dateStyle:"medium",timeStyle:"short"})} · {timeZone}
          </p>}
          <ul className="divide-y divide-[var(--border)]">
            {visible.map((p) => (
              <li key={p.id} className={active === "PROPOSE" ? "flex flex-wrap items-center justify-between gap-2 px-4 py-3" : "flex items-center justify-between gap-3 px-4 py-3 @max-[23rem]:flex-col @max-[23rem]:items-stretch @max-[23rem]:gap-1"}>
                <div className="flex min-w-0 flex-auto items-center gap-2.5">
                  {!p.resolvedPerson && <PersonAvatar name={p.name} imageUrl={p.imageUrl} size={36} />}
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    {p.resolvedPerson ? <PersonPreview name={p.name} imageUrl={p.imageUrl} role={p.role ?? undefined}
                      attendance={MEETING_PARTICIPANT_STATUS_LABEL[p.status]} size={36}/> :
                      <p className="text-sm font-semibold text-[var(--foreground)]">{p.name}</p>}
                    {canManage && p.status === "INVITED" && (showReplies || reply(p) !== "OPEN") ? (
                      <p className="text-xs font-medium text-[var(--sce-primary)]">
                        {matches(p,"PROPOSE") && p.proposedStartAt ? "Zeitvorschlag · " + new Date(p.proposedStartAt).toLocaleString("de-CH", {timeZone,dateStyle:"medium",timeStyle:"short"}) + " · " + timeZone
                          : labels[reply(p)]}
                      </p>
                    ) : null}
                    {!p.resolvedPerson && p.role && <p className="text-xs text-[var(--text-2)]">{p.role}</p>}
                  </div>
                </div>
                {active === "PROPOSE" ? null : canManage ? (
                  <label className="flex shrink-0 flex-col gap-1 text-xs text-[var(--text-2)]">
                    {showReplies && <span>Anwesenheit</span>}
                  <select
                    aria-label={`Anwesenheit von ${p.name}`}
                    data-sce-status-tone={MEETING_ATTENDANCE_TONE[p.status]}
                    className="min-h-11 max-w-full shrink-0 @max-[23rem]:w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)] focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
                    value={p.status}
                    disabled={pending}
                    onChange={(e) => updateStatus(p, e.target.value as Participant["status"])}
                  >
                    {attendance.map(([status, label]) => <option key={status} value={status}>{label}</option>)}
                  </select>
                  </label>
                ) : (
                  <span data-sce-status-tone={MEETING_ATTENDANCE_TONE[p.status]} className="shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold">{MEETING_PARTICIPANT_STATUS_LABEL[p.status]}</span>
                )}
                    {showReplies && !accepted && active === "PROPOSE" && matches(p,"PROPOSE") && (
                      review === p.id ? <div className="w-full space-y-2 rounded-xl bg-[var(--sce-sand)] p-3 text-sm">
                        <p>Der neue Beginn gilt für alle. Bisherige Antworten werden zurückgesetzt. Bereits Eingeladene erhalten eine Aktualisierung.</p>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" disabled={pending} className={agendaPrimary} onClick={()=>approveProposal(p)}>
                            {pending ? "Wird gespeichert …" : "Verschieben und informieren"}
                          </button>
                          <button type="button" disabled={pending} className={workspaceGhostButtonClass} onClick={()=>setReview(null)}>Abbrechen</button>
                        </div>
                      </div> : <button type="button" disabled={pending} className="min-h-11 text-sm font-semibold text-[var(--sce-ink-on-sand)] underline" onClick={()=>setReview(p.id)}>Vorschlag übernehmen</button>
                    )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </MeetingSectionBody>
  );
}

export function MeetingDecisionsSection({
  meetingId,
  meetingSlug,
  meetingTitle,
  meetingStatus,
  canManage,
  documentationEditable,
  actorPersonId,
  approvalWorkspaceData,
  agendaItems,
  items,
  onItemsChange,
}: SectionProps<Decision> & {
  meetingSlug: string;
  meetingTitle: string;
  meetingStatus: MeetingStatus;
  documentationEditable: boolean;
  actorPersonId: string | null;
  approvalWorkspaceData: MeetingApprovalWorkspaceData;
  agendaItems: AgendaItem[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [rationale, setRationale] = useState("");
  const [ownerPerson, setOwnerPerson] = useState<PersonPickerResult | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  function addDecision() {
    const trimmed = title.trim();
    if (!trimmed) return;
    startTransition(async () => {
      try {
        await meetingWorkspaceApi.decisions.create(meetingId, {
          title: trimmed,
          description: description.trim() || null,
          rationale: rationale.trim() || null,
          status: "CONFIRMED",
          ownerPersonId: ownerPerson?.id ?? null,
          owner: ownerPerson ? personDisplayLabel(ownerPerson) : null,
        });
        const res = await fetch(`/api/meetings/${meetingId}/decisions`);
        const data = await res.json();
        if (res.ok) onItemsChange(data.decisions);
        setTitle("");
        setDescription("");
        setRationale("");
        setOwnerPerson(null);
        setShowCreateForm(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Fehler");
      }
    });
  }

  return (
    <MeetingSectionBody
      legacySectionId={meetingSectionDomId("Beschlüsse")}
      toolbar={
        documentationEditable ? (
          <button
            type="button"
            className={workspaceGhostButtonClass}
            onClick={() => setShowCreateForm((v) => !v)}
            data-testid="meeting-decision-create-toggle"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="ml-1">Beschluss erfassen</span>
          </button>
        ) : null
      }
    >
      <ErrorBanner message={error} />
      {items.map((d) => (
        <MeetingDecisionCard
          key={d.id}
          meetingId={meetingId}
          meetingSlug={meetingSlug}
          meetingTitle={meetingTitle}
          meetingStatus={meetingStatus}
          decision={d}
          canManage={canManage}
          documentationEditable={documentationEditable}
          actorPersonId={actorPersonId}
          approvalWorkspaceData={approvalWorkspaceData}
          agendaItems={agendaItems}
          onRemoved={async () => {
            const res = await fetch(`/api/meetings/${meetingId}/decisions`);
            const data = await res.json();
            if (res.ok && Array.isArray(data.decisions)) onItemsChange(data.decisions);
          }}
          onDecisionUpdated={(updated) => {
            onItemsChange(items.map((row) => (row.id === d.id ? { ...row, ...updated } : row)));
          }}
          onSourceAgendaChange={(sourceAgendaItemId) => {
            onItemsChange(
              items.map((row) => (row.id === d.id ? { ...row, sourceAgendaItemId } : row)),
            );
          }}
        />
      ))}
      {documentationEditable && showCreateForm ? (
        <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
          <input className={workspaceInputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Beschlusstitel" />
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--muted)]">Beschlusswortlaut (optional)</span>
            <textarea
              className={workspaceInputClass}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Was genau wurde beschlossen?"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--muted)]">Begründung (optional)</span>
            <textarea
              className={workspaceInputClass}
              rows={3}
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="Warum wurde so entschieden?"
            />
          </label>
          <MeetingWorkspacePeopleField
            label="Verantwortliche/r (optional)"
            selected={ownerPerson}
            onSelect={setOwnerPerson}
            onClear={() => setOwnerPerson(null)}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={workspaceGhostButtonClass}
              onClick={() => {
                setShowCreateForm(false);
                setTitle("");
                setDescription("");
                setRationale("");
                setOwnerPerson(null);
              }}
            >
              Abbrechen
            </button>
            <button type="button" className={workspacePrimaryButtonClass} disabled={pending || !title.trim()} onClick={addDecision}>
              Speichern
            </button>
          </div>
        </div>
      ) : null}
    </MeetingSectionBody>
  );
}

function MeetingDecisionCard({
  meetingId,
  meetingSlug,
  meetingTitle,
  meetingStatus,
  decision,
  canManage,
  documentationEditable,
  actorPersonId,
  approvalWorkspaceData,
  agendaItems,
  onDecisionUpdated,
  onSourceAgendaChange,
  onRemoved,
}: {
  meetingId: string;
  meetingSlug: string;
  meetingTitle: string;
  meetingStatus: MeetingStatus;
  decision: Decision;
  canManage: boolean;
  documentationEditable: boolean;
  actorPersonId: string | null;
  approvalWorkspaceData: MeetingApprovalWorkspaceData;
  agendaItems: AgendaItem[];
  onDecisionUpdated: (updated: Partial<Decision>) => void;
  onSourceAgendaChange: (sourceAgendaItemId: string | null) => void;
  onRemoved: () => void | Promise<void>;
}) {
  const [pending, startTransition] = useTransition();
  const [sourceAgendaItemId, setSourceAgendaItemId] = useState(decision.sourceAgendaItemId ?? "");
  const [editingDetails, setEditingDetails] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState(decision.description ?? "");
  const [rationaleDraft, setRationaleDraft] = useState(decision.rationale ?? "");
  const linkedAgenda = agendaItems.find((a) => a.id === decision.sourceAgendaItemId);
  const searchParams = useSearchParams();
  const isFocused = searchParams?.get(MEETING_FOCUS_DECISION_QUERY) === decision.id;
  const focusRef = useMeetingWorkspaceRecordFocus(decision.id, "decision");
  const decisionOrigin = useMemo(
    () =>
      buildDecisionOutcomeOrigin({
        meetingSlug,
        meetingTitle,
        agendaItems,
        sourceAgendaItemId: decision.sourceAgendaItemId,
        decisionTitle: decision.title,
      }),
    [
      agendaItems,
      decision.sourceAgendaItemId,
      decision.title,
      meetingSlug,
      meetingTitle,
    ],
  );

  function saveAgendaLink(nextId: string) {
    setSourceAgendaItemId(nextId);
    startTransition(async () => {
      try {
        await meetingWorkspaceApi.decisions.update(meetingId, decision.id, {
          sourceAgendaItemId: nextId || null,
        });
        onSourceAgendaChange(nextId || null);
      } catch {
        // silent — workspace error surface via parent if needed
      }
    });
  }

  const descriptionPreview = decision.description?.trim()
    ? decision.description.trim().split(/\n/)[0]?.slice(0, 120)
    : null;

  const summaryMeta = [
    linkedAgenda?.title ? `Traktandum: ${linkedAgenda.title}` : null,
    decision.owner ? decision.owner : null,
    decision.approvalRequired
      ? meetingApprovalAggregateStatusLabel(decision.approvalStatus)
      : "Freigabe nicht erforderlich",
  ].filter(Boolean);

  function saveDescription() {
    startTransition(async () => {
      try {
        await meetingWorkspaceApi.decisions.update(meetingId, decision.id, {
          description: descriptionDraft.trim() || null,
          rationale: rationaleDraft.trim() || null,
        });
        onDecisionUpdated({
          description: descriptionDraft.trim() || null,
          rationale: rationaleDraft.trim() || null,
        });
        setEditingDetails(false);
      } catch {
        // no-op
      }
    });
  }

  return (
    <div ref={focusRef}>
    <SceExpandablePanel
      defaultOpen={isFocused}
      testId={`meeting-decision-${decision.id}`}
      summary={
        <div className="flex w-full min-w-0 items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="font-semibold text-[var(--foreground)]">{decision.title}</p>
            {descriptionPreview ? (
              <p className="text-xs text-[var(--text-2)] line-clamp-1">{descriptionPreview}</p>
            ) : null}
            {summaryMeta.length ? (
              <p className="text-xs text-[var(--muted)]">{decision.owner && <span className="mr-1.5 inline-flex align-middle"><PersonAvatar name={decision.owner} imageUrl={decision.ownerImageUrl} size={20} /></span>}{summaryMeta.join(" · ")}</p>
            ) : null}
          </div>
          {documentationEditable && canManage ? (
            <MeetingOutcomeMoreActionsMenu
              meetingId={meetingId}
              recordId={decision.id}
              recordTitle={decision.title}
              kind="decision"
              canManage={canManage}
              onDeleted={onRemoved}
              testIdPrefix={`meeting-decision-${decision.id}`}
            />
          ) : null}
        </div>
      }
    >
      {documentationEditable && editingDetails ? (
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--muted)]">Beschlusswortlaut</span>
            <textarea
              className={workspaceInputClass}
              rows={4}
              value={descriptionDraft}
              onChange={(e) => setDescriptionDraft(e.target.value)}
              placeholder="Was genau wurde beschlossen?"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--muted)]">Begründung</span>
            <textarea
              className={workspaceInputClass}
              rows={4}
              value={rationaleDraft}
              onChange={(e) => setRationaleDraft(e.target.value)}
              placeholder="Warum wurde so entschieden?"
            />
          </label>
        </div>
      ) : (
        <div className="space-y-2">
          {decision.description ? (
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[var(--muted)]">Beschlusswortlaut</p>
              <p className="text-sm text-[var(--text-2)] whitespace-pre-wrap">{decision.description}</p>
            </div>
          ) : documentationEditable ? (
            <p className="text-sm italic text-[var(--muted)]">Noch kein Beschlusswortlaut erfasst.</p>
          ) : null}
          {decision.rationale ? (
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[var(--muted)]">Begründung</p>
              <p className="text-sm text-[var(--text-2)] whitespace-pre-wrap">{decision.rationale}</p>
            </div>
          ) : documentationEditable && !editingDetails ? (
            <p className="text-sm italic text-[var(--muted)]">Noch keine Begründung erfasst.</p>
          ) : null}
        </div>
      )}
      <p
        className="text-[11px] font-medium text-[var(--muted)]"
        data-testid={`decision-approval-status-${decision.id}`}
      >
        {decision.approvalRequired
          ? `Freigabe: ${meetingApprovalAggregateStatusLabel(decision.approvalStatus)}`
          : "Freigabe: Nicht erforderlich"}
      </p>
      <MeetingOutcomeOriginLinks
        origin={decisionOrigin}
        testId={`meeting-decision-origin-${decision.id}`}
      />
      {editingDetails || documentationEditable ? (
        <div>
          <label className="mb-1 block text-xs font-semibold text-[var(--muted)]">Zugehöriges Traktandum</label>
          {documentationEditable ? (
            <select
              className={workspaceInputClass}
              value={sourceAgendaItemId}
              disabled={pending}
              onChange={(e) => saveAgendaLink(e.target.value)}
            >
              <option value="">Kein Traktandum</option>
              {agendaItems.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          ) : linkedAgenda ? (
            <p className="text-sm text-[var(--text-2)]">{linkedAgenda.title}</p>
          ) : (
            <p className="text-sm italic text-[var(--muted)]">Kein Traktandum verknüpft</p>
          )}
        </div>
      ) : linkedAgenda ? (
        <p className="text-sm text-[var(--text-2)]">{linkedAgenda.title}</p>
      ) : null}
      {documentationEditable ? (
        <div className="flex flex-wrap gap-2">
          {editingDetails ? (
            <>
              <button type="button" className={workspacePrimaryButtonClass} disabled={pending} onClick={saveDescription}>
                Speichern
              </button>
              <button
                type="button"
                className={workspaceGhostButtonClass}
                onClick={() => {
                  setDescriptionDraft(decision.description ?? "");
                  setRationaleDraft(decision.rationale ?? "");
                  setEditingDetails(false);
                }}
              >
                Abbrechen
              </button>
            </>
          ) : (
            <button
              type="button"
              className={workspaceGhostButtonClass}
              onClick={() => setEditingDetails(true)}
              data-testid={`meeting-decision-edit-details-${decision.id}`}
            >
              Dokumentation bearbeiten
            </button>
          )}
        </div>
      ) : null}
      <MeetingDecisionApprovalPanel
        meetingId={meetingId}
        meetingStatus={meetingStatus}
        decision={decision}
        canManage={canManage}
        actorPersonId={actorPersonId}
        approvalData={approvalWorkspaceData}
        onDecisionUpdated={onDecisionUpdated}
      />
      <MeetingDecisionTasksPanel
        meetingId={meetingId}
        meetingSlug={meetingSlug}
        decisionId={decision.id}
        decisionTitle={decision.title}
        canManage={documentationEditable}
      />
    </SceExpandablePanel>
    </div>
  );
}

const MEETING_ACTION_STATUS_LABELS: Record<MeetingActionStatus, string> = {
  OPEN: "Offen",
  IN_PROGRESS: "In Arbeit",
  DONE: "Erledigt",
  CANCELLED: "Abgebrochen",
};

export function MeetingActionRow({
  action,
  meetingId,
  canManage,
  onUpdated,
  onRemoved,
  origin,
}: {
  action: MeetingAction;
  meetingId: string;
  canManage: boolean;
  onUpdated: (patch: Partial<MeetingAction>) => void;
  onRemoved: () => void;
  origin?: import("@/lib/meetings/meeting-outcome-origin-types").MeetingOutcomeOrigin | null;
}) {
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [editingDocs, setEditingDocs] = useState(false);
  const [title, setTitle] = useState(action.title);
  const [status, setStatus] = useState(action.status);
  const [descriptionDraft, setDescriptionDraft] = useState(action.description ?? "");
  const [expectedOutcomeDraft, setExpectedOutcomeDraft] = useState(action.expectedOutcome ?? "");
  const [dueDate, setDueDate] = useState(
    action.dueDate ? new Date(action.dueDate).toISOString().slice(0, 10) : "",
  );
  const [ownerPerson, setOwnerPerson] = useState<PersonPickerResult | null>(
    personPickerFromIds(action.ownerPersonId, action.owner, action.ownerImageUrl),
  );
  const searchParams = useSearchParams();
  const isFocused = searchParams?.get(MEETING_FOCUS_ACTION_QUERY) === action.id;
  const focusRef = useMeetingWorkspaceRecordFocus(action.id, "action");

  function save() {
    startTransition(async () => {
      try {
        await meetingWorkspaceApi.actions.update(meetingId, action.id, {
          title: title.trim(),
          status,
          dueDate: dueDate || null,
          ownerPersonId: ownerPerson?.id ?? null,
          owner: ownerPerson ? personDisplayLabel(ownerPerson) : null,
        });
        onUpdated({
          title: title.trim(),
          status,
          dueDate: dueDate ? new Date(dueDate) : null,
          owner: ownerPerson ? personDisplayLabel(ownerPerson) : null,
          ownerPersonId: ownerPerson?.id ?? null,
          ownerImageUrl: ownerPerson?.imageUrl ?? null,
        });
        setEditing(false);
      } catch {
        // no-op
      }
    });
  }

  const descriptionPreview = action.description?.trim()
    ? action.description.trim().split(/\n/)[0]?.slice(0, 120)
    : null;

  const meta = [
    action.owner,
    action.dueDate
      ? `Fällig ${new Intl.DateTimeFormat("de-CH", {timeZone:"UTC"}).format(new Date(action.dueDate))}`
      : null,
    MEETING_ACTION_STATUS_LABELS[action.status],
  ].filter(Boolean);

  function saveDocumentation() {
    startTransition(async () => {
      try {
        await meetingWorkspaceApi.actions.update(meetingId, action.id, {
          description: descriptionDraft.trim() || null,
          expectedOutcome: expectedOutcomeDraft.trim() || null,
        });
        onUpdated({
          description: descriptionDraft.trim() || null,
          expectedOutcome: expectedOutcomeDraft.trim() || null,
        });
        setEditingDocs(false);
      } catch {
        // no-op
      }
    });
  }

  return (
    <div ref={focusRef}>
    <SceExpandablePanel
      defaultOpen={isFocused}
      testId={`meeting-action-${action.id}`}
      summary={
        <div className="flex w-full min-w-0 items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="font-semibold text-[var(--foreground)]">{action.title}</p>
            {descriptionPreview ? (
              <p className="text-xs text-[var(--text-2)] line-clamp-1">{descriptionPreview}</p>
            ) : null}
            {meta.length ? <p className="text-xs text-[var(--muted)]">{action.owner && <span className="mr-1.5 inline-flex align-middle"><PersonAvatar name={action.owner} imageUrl={action.ownerImageUrl} size={20} /></span>}{meta.join(" · ")}</p> : null}
          </div>
          {canManage ? (
            <MeetingOutcomeMoreActionsMenu
              meetingId={meetingId}
              recordId={action.id}
              recordTitle={action.title}
              kind="pendenz"
              canManage={canManage}
              onDeleted={onRemoved}
              testIdPrefix={`meeting-action-${action.id}`}
            />
          ) : null}
        </div>
      }
    >
      {canManage && editing ? (
        <div className="space-y-3">
          <input className={workspaceInputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
          <MeetingWorkspacePeopleField
            label="Verantwortliche/r"
            selected={ownerPerson}
            onSelect={setOwnerPerson}
            onClear={() => setOwnerPerson(null)}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs font-semibold text-[var(--muted)]">
              Status
              <select
                className={workspaceInputClass}
                value={status}
                onChange={(e) => setStatus(e.target.value as MeetingActionStatus)}
              >
                {(Object.keys(MEETING_ACTION_STATUS_LABELS) as MeetingActionStatus[]).map((key) => (
                  <option key={key} value={key}>
                    {MEETING_ACTION_STATUS_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-semibold text-[var(--muted)]">
              Fälligkeitsdatum
              <input
                type="date"
                className={workspaceInputClass}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={workspacePrimaryButtonClass} disabled={pending || !title.trim()} onClick={save}>
              Speichern
            </button>
            <button type="button" className={workspaceGhostButtonClass} onClick={() => setEditing(false)}>
              Abbrechen
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3 text-sm text-[var(--text-2)]">
          <p>Status: {MEETING_ACTION_STATUS_LABELS[action.status]}</p>
          {action.owner ? <p className="flex items-center gap-2">Verantwortlich: <PersonAvatar name={action.owner} imageUrl={action.ownerImageUrl} size={24} />{action.owner}</p> : null}
          {canManage && editingDocs ? (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[var(--muted)]">Beschreibung</span>
                <textarea
                  className={workspaceInputClass}
                  rows={3}
                  value={descriptionDraft}
                  onChange={(e) => setDescriptionDraft(e.target.value)}
                  placeholder="Was ist die Massnahme?"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[var(--muted)]">Erwartetes Ergebnis</span>
                <textarea
                  className={workspaceInputClass}
                  rows={3}
                  value={expectedOutcomeDraft}
                  onChange={(e) => setExpectedOutcomeDraft(e.target.value)}
                  placeholder="Woran erkennen wir den Erfolg?"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={workspacePrimaryButtonClass} disabled={pending} onClick={saveDocumentation}>
                  Speichern
                </button>
                <button
                  type="button"
                  className={workspaceGhostButtonClass}
                  onClick={() => {
                    setDescriptionDraft(action.description ?? "");
                    setExpectedOutcomeDraft(action.expectedOutcome ?? "");
                    setEditingDocs(false);
                  }}
                >
                  Abbrechen
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {action.description ? (
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-[var(--muted)]">Beschreibung</p>
                  <p className="whitespace-pre-wrap">{action.description}</p>
                </div>
              ) : canManage ? (
                <p className="italic text-[var(--muted)]">Noch keine Beschreibung erfasst.</p>
              ) : null}
              {action.expectedOutcome ? (
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-[var(--muted)]">Erwartetes Ergebnis</p>
                  <p className="whitespace-pre-wrap">{action.expectedOutcome}</p>
                </div>
              ) : canManage ? (
                <p className="italic text-[var(--muted)]">Noch kein erwartetes Ergebnis erfasst.</p>
              ) : null}
            </div>
          )}
          {canManage ? (
            <div className="flex flex-wrap gap-2">
              {editingDocs ? null : (
                <>
                  <button
                    type="button"
                    className={workspaceGhostButtonClass}
                    onClick={() => setEditingDocs(true)}
                    data-testid={`meeting-action-edit-docs-${action.id}`}
                  >
                    Dokumentation bearbeiten
                  </button>
                  <button type="button" className={workspaceGhostButtonClass} onClick={() => setEditing(true)}>
                    Stammdaten bearbeiten
                  </button>
                </>
              )}
            </div>
          ) : null}
          <MeetingOutcomeOriginLinks
            origin={origin}
            testId={`meeting-action-origin-${action.id}`}
          />
        </div>
      )}
    </SceExpandablePanel>
    </div>
  );
}

export function MeetingActionsSection({
  meetingId,
  canManage,
  items,
  onItemsChange,
}: SectionProps<MeetingAction>) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [expectedOutcome, setExpectedOutcome] = useState("");
  const [ownerPerson, setOwnerPerson] = useState<PersonPickerResult | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  function addAction() {
    const trimmed = title.trim();
    if (!trimmed) return;
    startTransition(async () => {
      try {
        await meetingWorkspaceApi.actions.create(meetingId, {
          title: trimmed,
          description: description.trim() || null,
          expectedOutcome: expectedOutcome.trim() || null,
          ownerPersonId: ownerPerson?.id ?? null,
          owner: ownerPerson ? personDisplayLabel(ownerPerson) : null,
        });
        const res = await fetch(`/api/meetings/${meetingId}/actions`);
        const data = await res.json();
        if (res.ok) onItemsChange(data.actions);
        setTitle("");
        setDescription("");
        setExpectedOutcome("");
        setOwnerPerson(null);
        setShowCreateForm(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Fehler");
      }
    });
  }

  return (
    <MeetingSectionBody
      legacySectionId={meetingSectionDomId("Massnahmen")}
      toolbar={
        canManage ? (
          <button
            type="button"
            className={workspaceGhostButtonClass}
            onClick={() => setShowCreateForm((v) => !v)}
            data-testid="meeting-action-create-toggle"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="ml-1">Massnahme erfassen</span>
          </button>
        ) : null
      }
    >
      <ErrorBanner message={error} />
      {items.length === 0 ? (
        <p className="text-sm text-[var(--text-2)]">Noch keine Massnahmen erfasst.</p>
      ) : (
        items.map((a) => (
          <MeetingActionRow
            key={a.id}
            action={a}
            meetingId={meetingId}
            canManage={canManage}
            onUpdated={(updated) => {
              onItemsChange(items.map((row) => (row.id === a.id ? { ...row, ...updated } : row)));
            }}
            onRemoved={() => onItemsChange(items.filter((row) => row.id !== a.id))}
          />
        ))
      )}
      {canManage && showCreateForm ? (
        <div className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
          <input className={workspaceInputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Massnahme" />
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--muted)]">Beschreibung (optional)</span>
            <textarea
              className={workspaceInputClass}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Was ist die Massnahme?"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--muted)]">Erwartetes Ergebnis (optional)</span>
            <textarea
              className={workspaceInputClass}
              rows={2}
              value={expectedOutcome}
              onChange={(e) => setExpectedOutcome(e.target.value)}
              placeholder="Woran erkennen wir den Erfolg?"
            />
          </label>
          <MeetingWorkspacePeopleField
            label="Verantwortliche/r (optional)"
            selected={ownerPerson}
            onSelect={setOwnerPerson}
            onClear={() => setOwnerPerson(null)}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={workspaceGhostButtonClass}
              onClick={() => {
                setShowCreateForm(false);
                setTitle("");
                setDescription("");
                setExpectedOutcome("");
                setOwnerPerson(null);
              }}
            >
              Abbrechen
            </button>
            <button type="button" className={workspacePrimaryButtonClass} disabled={pending || !title.trim()} onClick={addAction}>
              Speichern
            </button>
          </div>
        </div>
      ) : null}
    </MeetingSectionBody>
  );
}

export function MeetingTasksSection({ relatedTasksPanel }: { relatedTasksPanel: ReactNode }) {
  return (
    <section id="meeting-section-aufgaben" className={workspacePanelClass} data-testid="meeting-section-aufgaben">
      <h3 className="border-b border-[var(--border)] pb-3 text-base font-semibold text-[var(--foreground)]">
        Aufgaben
      </h3>
      <div className="min-w-0">{relatedTasksPanel}</div>
    </section>
  );
}
