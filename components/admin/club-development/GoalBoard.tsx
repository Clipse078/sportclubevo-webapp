"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import WorkspaceRanking from "./WorkspaceRanking";
import { GoalHistory, GoalMetrics } from "./GoalTracking";
import { TaskMoveHandle } from "./TaskMoveHandle";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PeoplePicker } from "@/components/shared/PeoplePicker";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import type { StrategyTargetOverview } from "@/lib/club-development/strategy-overview";
import type { TargetConnectedTaskRow } from "@/lib/club-development/target-connected-tasks";
import { CD_VEREINSENTWICKLUNG_TASK_STATUS_LABELS as labels } from "@/lib/club-development/vereinsentwicklung-task-status";
import CreateTargetTaskContextualCollapsibleCard from "@/components/admin/targets/CreateTargetTaskContextualCollapsibleCard";
import StatusControl from "./VereinsentwicklungTaskStatusControl";
import styles from "./GoalBoard.module.css";

const columns = ["OPEN","IN_PROGRESS","WAITING","DONE"] as const;

export default function GoalBoard({ goal, manage, editTasks, showTasks, detailHref, manageMetrics }: {
  detailHref:string; manageMetrics:boolean;
  goal: StrategyTargetOverview; manage: boolean; editTasks: boolean; showTasks: boolean;
}) {
  const router = useRouter();
  const board = useRef<HTMLElement>(null);
  const [compact, setCompact] = useState(false);
  const [limits,setLimits] = useState<Record<string,number>>({});
  const [recentTask,setRecentTask] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [reconciling, setReconciling] = useState(false);
  useEffect(() => {
    if (!board.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setCompact(entry.contentRect.width <= 460);
    });
    observer.observe(board.current);
    return () => observer.disconnect();
  }, []);
  const [tasks, setTasks] = useState<TargetConnectedTaskRow[] | null>(null);
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [attempt, retry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ownerPreview, setOwnerPreview] = useState<{ id: string | null; name: string; image?: string | null } | null>(null);
  const [pick, setPick] = useState(false);
  const [view,setView] = useState<"tasks"|"metrics"|"history">(showTasks ? "tasks" : "metrics");
  const [drag,setDrag] = useState<string | null>(null);
  const [over,setOver] = useState<string | null>(null);
  const [moving,setMoving] = useState<string | null>(null);
  const [notice,setNotice] = useState("");
  function clearDrag(){ setDrag(null); setOver(null); }
  async function move(task:TargetConnectedTaskRow,next:TargetConnectedTaskRow["status"]) {
    clearDrag();
    if(!editTasks || reconciling || creating || createdId || moving || next===task.status || (task.status==="CANCELLED" || task.status==="DONE") || next==="CANCELLED") return;
    const previous = tasks;
    setRecentTask(task.id);
    setMoving(task.id);
    setTasks(old => old?.map(t => t.id === task.id ? { ...t, status: next } : t) ?? null);
    setMessage("");
    setNotice("Status wird gespeichert …");
    try {
      const response=await fetch("/api/club-development/tasks/"+encodeURIComponent(task.id)+"/status",{
        method:"PATCH",redirect:"error",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({status:next,currentStatus:task.status}),
      });
      const data=await response.json().catch(()=>null);
      if(!response.ok || response.redirected || data?.task?.id !== task.id || data?.task?.status !== next) {
        setNotice("");
        setTasks(previous);
        setMessage(data?.error || "Status konnte nicht bestätigt werden.");
        if(response.status === 409 || response.ok) {
          setReconciling(true);
          retry(n=>n+1);
          router.refresh();
        }
        return;
      }

      setNotice(task.title+" · "+labels[next]);
      requestAnimationFrame(()=>{
        const moved=document.getElementById("goal-card-"+task.id);
        if (document.activeElement !== document.body && !moved?.contains(document.activeElement)) return;
        moved?.querySelector("select")?.focus({preventScroll:true});
        moved?.scrollIntoView({block:"nearest"});
      });
      router.refresh();
    } catch {
      setNotice("");
      setTasks(previous);
      setMessage("Keine Verbindung. Bitte Status prüfen.");
    } finally { setMoving(null); }
  }
  const base = "/api/club-development/targets/" + encodeURIComponent(goal.id);
  useEffect(() => {
    if (!showTasks) return;
    const controller = new AbortController();
    fetch(base + "/tasks", {signal: controller.signal, cache:"no-store"})
      .then(async res => {
        if (!res.ok) throw Error();
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!Array.isArray(data?.tasks)) throw Error();
        // Keep the list anchored while reconciling a competing edit.
        setTasks(previous => {
          if (!previous) return data.tasks;
          const positions = new Map(previous.map((task,index)=>[task.id,index]));
          const rank = (task: TargetConnectedTaskRow) => positions.get(task.id) ?? previous.length;
          return [...data.tasks].sort((a,b)=>rank(a)-rank(b));
        });
        setReconciling(false);
      }).catch(() => { if (!controller.signal.aborted) { setFailed(true); setTasks(null); setReconciling(false); } });
    return () => controller.abort();
  }, [base, attempt, showTasks]);

  useEffect(() => {
    if (!createdId || !tasks || failed || reconciling) return;
    const frame = requestAnimationFrame(() => {
      const card = document.getElementById("goal-card-"+createdId);
      if (card && view === "tasks" && document.activeElement === document.body) {
        card.querySelector("a")?.focus({preventScroll:true});
        card.scrollIntoView?.({block:"nearest"});
      }
      setRecentTask(createdId);
      setCreatedId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [createdId, tasks, failed, view, reconciling]);

  async function assign(personId: string | null, name = "Nicht zugewiesen", image?: string | null) {
    if (saving) return;
    setSaving(true);
    setOwnerPreview({ id: personId, name, image });
    setPick(false);
    setMessage("");
    try {
      const res = await fetch(base + "/owner", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId, previousId: goal.ownerId ?? null }),
      });
      if (!res.ok) {
        setSaving(false);
        setOwnerPreview(null);
        setPick(true);
        setMessage((await res.json()).error || "Zuweisung fehlgeschlagen.");
        if (res.status === 409) router.refresh();
        return;
      }
      startTransition(() => {
        router.refresh();
        setOwnerPreview(null);
        setSaving(false);
      });
    } catch { setSaving(false); setOwnerPreview(null); setPick(true); setMessage("Keine Verbindung. Bitte erneut versuchen."); }

  }
  const createTask = editTasks && showTasks && <CreateTargetTaskContextualCollapsibleCard
        targetId={goal.id} canCreate onPending={setCreating} disabled={reconciling || !!moving || !!createdId || !tasks}
        onCreated={id=>{
          setFilter("");
          setCreatedId(id);
          setMessage("");
          setNotice("Aufgabe gespeichert.");
          setFailed(false);
          setReconciling(true);
          retry(n=>n+1);
          router.refresh();
        }}/>;
  const pendingOwner = ownerPreview;
  const ownerName = pendingOwner ? pendingOwner.name : goal.responsibleLabel;
  const ownerPhoto = pendingOwner ? pendingOwner.image : goal.ownerImage;
  return (
    <section ref={board} className={styles.board} aria-label={"Aufgaben · " + goal.title}>
      <div className={styles.bar}>
        <div className="min-w-0">
          <p className="text-xs text-[var(--text-2)]">Zielverantwortung</p>
          <div className="flex flex-wrap items-center gap-2">
            {(pendingOwner ? pendingOwner.id : goal.responsibleLabel) && <PersonAvatar name={ownerName ?? ""} imageUrl={ownerPhoto} size={28} />}
            <strong>{ownerName || "Nicht zugewiesen"}</strong>
            {manage && <button disabled={saving} aria-expanded={pick} onClick={()=>setPick(!pick)} type="button">
              {saving ? "Speichern …" : pick ? "Schliessen" : goal.ownerId ? "Ändern" : "Person zuweisen"}
            </button>}
          </div>
        </div>
        <div className="text-sm" aria-live="polite">
          {tasks && showTasks ? tasks.filter(t=>t.status==="DONE").length + " von " + tasks.length + " erledigt" : goal.deliveryProgressCaption}
        </div>
      </div>
      {manage && pick && <div className="mb-3 max-w-md">
        <PeoplePicker onSelect={person=>void assign(person.id, person.displayName || [person.firstName, person.lastName].join(" "), person.imageUrl)} disabled={saving} placeholder="Verantwortliche Person suchen …" />
        {goal.ownerId && <button type="button" onClick={()=>void assign(null)} disabled={saving}>Zuweisung entfernen</button>}
      </div>}
      {message && <p className={styles.alert} role="alert">{message}</p>}
      <div className={styles.switcher} role="group" aria-label="Zielansicht">
        {showTasks && <button type="button" aria-pressed={view==="tasks"} onClick={()=>setView("tasks")}>Board</button>}
        <button type="button" aria-pressed={view==="metrics"} onClick={()=>setView("metrics")}>Kennzahlen ({goal.metrics.length})</button>
        <button type="button" aria-pressed={view==="history"} onClick={()=>setView("history")} disabled={!!moving || saving}>Verlauf</button>
        {goal.endsAt && <span>Bis {new Date(goal.endsAt).toLocaleDateString("de-CH",{weekday:"short",day:"numeric",month:"short",year:"numeric",timeZone:"UTC"})}</span>}
      </div>
      <p className="sr-only" role="status">{notice}</p>
      {view==="history" && <GoalHistory id={goal.id}/>}
      {view==="metrics" && <GoalMetrics goal={goal} manage={manageMetrics} href={detailHref}/>}
      <div className={styles.taskSection} hidden={view!=="tasks"}>
      {failed && createdId && <p role="status">Aufgabe gespeichert. Board bitte erneut laden.</p>}
      {failed && <button type="button" onClick={()=>{setFailed(false); retry(attempt+1);}}>Aufgaben erneut laden</button>}
      {!failed && showTasks && !tasks && <p className={styles.loading} role="status">Aufgaben werden geladen …</p>}
      {tasks && showTasks && <WorkspaceRanking kind="task" targetId={goal.id} items={tasks}
        enabled={editTasks && !reconciling && !moving && !creating && !createdId && !(compact && filter)}
        onReload={()=>{setTasks(null);setReconciling(true);retry(n=>n+1);}}>
      <div className={styles.lanes} data-compact={compact} aria-busy={reconciling}>
        {(compact ? [null] : columns).map(status=>{
          const cards = tasks.filter(t=>status ? t.status===status : !filter || t.status===filter);
          const lane = status ?? ("list:" + filter);
          const limit = limits[lane] ?? 20;
          // Keep the newly created or moved card reachable even beyond the first batch.
          const visible = cards.filter((task,index)=>index < limit || task.id === (createdId ?? recentTask));
          return <div key={status??"list"} className={styles.lane} data-lane={status??"list"} data-hover={!!status && over===status}
            onDragOver={e=>{if(drag && editTasks){e.preventDefault();e.dataTransfer.dropEffect="move";setOver(status);}}}
            onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node | null))setOver(null);}}
            onDrop={e=>{
              if(!status || !drag || !editTasks) return;
              e.preventDefault();
              const card=tasks.find(t=>t.id===drag);
              if(card) void move(card,status);
            }}>
            {status ? <h3>{labels[status]} <span>{cards.length}</span></h3> : <>
              <label className={styles.filter}>
                Status
                <select value={filter} onChange={event=>setFilter(event.target.value)}>
                  <option value="">Alle ({tasks.length})</option>
                  {columns.map(key=><option key={key} value={key}>{labels[key]} ({tasks.filter(t=>t.status===key).length})</option>)}
                </select>
              </label>
              {!cards.length && <p className="text-sm py-3 text-center">{filter?"Keine Aufgaben mit diesem Status.":"Noch keine Aufgaben."}</p>}
            </>}
            {visible.map(task=><article key={task.id} id={"goal-card-" + task.id}
              data-status={task.status} data-dragging={drag===task.id} draggable={task.status!=="CANCELLED" && task.status!=="DONE" && !compact && !reconciling && editTasks && !moving && !creating && !createdId} aria-busy={moving===task.id}
              onDragStart={event=>{
                if(!editTasks || task.status==="DONE" || task.status==="CANCELLED" || moving || (event.target as HTMLElement).closest("select")) {event.preventDefault();return;}
                event.dataTransfer.effectAllowed="move";
                event.dataTransfer.setData("application/x-sce-task",task.id);
                setDrag(task.id);
              }} onDragEnd={clearDrag}>
              {editTasks && task.status!=="DONE" && task.status!=="CANCELLED" && !moving && !creating && !createdId && !reconciling && <TaskMoveHandle title={task.title} status={task.status} compact={compact} onMove={next=>void move(task,next)}/> }
              <Link draggable={false} href={task.href} prefetch={false}>{task.title}</Link>
              {task.people?.length ? task.people.map((person,i)=>
                <div key={i} className="flex items-center gap-2 text-xs">
                  <PersonAvatar name={person.name} imageUrl={person.imageUrl} size={24} />{person.name}
                </div>) : <span className="text-xs">Nicht zugewiesen</span>}
              <StatusControl taskId={task.id} status={task.status} canEdit={editTasks && task.status!=="DONE"}
                fieldLabel={"Status · " + task.title} disabled={Boolean(reconciling || moving || creating || createdId)}
                onRequest={next=>void move(task,next)} />
              {task.status==="DONE" && editTasks && <Link className="text-xs font-medium text-[var(--sce-primary)] underline" href={task.href} prefetch={false}>Wieder öffnen · {task.title}</Link>}
            </article>)}
            {visible.length < cards.length && (
              <button type="button" className="mt-2 min-h-11 w-full rounded-xl border bg-white px-2 text-sm"
                onClick={()=>setLimits(prev=>({...prev,[lane]:limit+50}))}>
                Weitere Aufgaben anzeigen · {visible.length} von {cards.length}
              </button>
            )}
          </div>;
        })}
      </div>
      </WorkspaceRanking>}

      {createTask}
      </div>
    </section>
  );
}
