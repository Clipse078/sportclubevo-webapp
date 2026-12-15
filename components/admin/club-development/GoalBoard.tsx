"use client";

import { useEffect, useState } from "react";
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

export default function GoalBoard({ goal, manage, editTasks, showTasks }: {
  goal: StrategyTargetOverview; manage: boolean; editTasks: boolean; showTasks: boolean;
}) {
  const router = useRouter();
  const [tasks, setTasks] = useState<TargetConnectedTaskRow[] | null>(null);
  const [message, setMessage] = useState("");
  const [attempt, retry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pick, setPick] = useState(false);
  const base = "/api/club-development/targets/" + encodeURIComponent(goal.id);
  useEffect(() => {
    if (!showTasks) return;
    const controller = new AbortController();
    fetch(base + "/tasks", {signal: controller.signal, cache:"no-store"})
      .then(async res => {
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!controller.signal.aborted) setTasks(data.tasks);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [base, attempt, showTasks]);

  async function assign(personId: string | null) {
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch(base + "/owner", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId, previousId: goal.ownerId ?? null }),
      });
      if (!res.ok) {
        setMessage((await res.json()).error || "Zuweisung fehlgeschlagen.");
        if (res.status === 409) router.refresh();
        return;
      }
      setPick(false);
      router.refresh();
    } catch { setMessage("Keine Verbindung. Bitte erneut versuchen."); }
    finally { setSaving(false); }
  }
  return (
    <section className={styles.board} aria-label={"Aufgaben · " + goal.title}>
      <div className={styles.bar}>
        <div className="min-w-0">
          <p className="text-xs text-[var(--text-2)]">Zielverantwortung</p>
          <div className="flex flex-wrap items-center gap-2">
            {goal.responsibleLabel && <PersonAvatar name={goal.responsibleLabel} imageUrl={goal.ownerImage} size={28} />}
            <strong>{goal.responsibleLabel || "Nicht zugewiesen"}</strong>
            {manage && <button disabled={saving} aria-expanded={pick} onClick={()=>setPick(!pick)} type="button">
              {pick ? "Schliessen" : goal.ownerId ? "Ändern" : "Person zuweisen"}
            </button>}
          </div>
        </div>
        <div className="text-sm" aria-live="polite">
          {tasks ? tasks.filter(t=>t.status==="DONE").length + " von " + tasks.length + " erledigt" : goal.deliveryProgressCaption}
        </div>
      </div>
      {manage && pick && <div className="mb-3 max-w-md">
        <PeoplePicker onSelect={person=>void assign(person.id)} disabled={saving} placeholder="Verantwortliche Person suchen …" />
        {goal.ownerId && <button type="button" onClick={()=>void assign(null)} disabled={saving}>Zuweisung entfernen</button>}
      </div>}
      {message && <p role="alert">{message}</p>}
      {failed && <button type="button" onClick={()=>{setFailed(false); retry(attempt+1);}}>Aufgaben erneut laden</button>}
      {!failed && showTasks && !tasks && <p className={styles.loading} role="status">Aufgaben werden geladen …</p>}
      {tasks && <div className={styles.lanes}>
        {(["OPEN","IN_PROGRESS","WAITING","DONE"] as const).map(status=>{
          const cards = tasks.filter(t=>t.status===status);
          return <div key={status} className={styles.lane} data-lane={status}>
            <h3>{labels[status]} <span>{cards.length}</span></h3>
            {cards.map(task=><article key={task.id} id={"goal-card-" + task.id}>
              <Link href={task.href} prefetch={false}>{task.title}</Link>
              {task.people?.length ? task.people.map((person,i)=>
                <div key={i} className="flex items-center gap-2 text-xs">
                  <PersonAvatar name={person.name} imageUrl={person.imageUrl} size={24} />{person.name}
                </div>) : <span className="text-xs">Nicht zugewiesen</span>}
              <StatusControl taskId={task.id} status={task.status} canEdit={editTasks}
                fieldLabel={"Status · " + task.title} onError={setMessage}
                onUpdated={next=>{
                  requestAnimationFrame(()=>{
                    const moved = document.getElementById("goal-card-" + task.id);
                    moved?.querySelector("select")?.focus({preventScroll:true});
                    moved?.scrollIntoView({block:"nearest"});
                  });
                  setMessage("");
                  setTasks(old=>old?.map(t=>t.id===task.id ? {...t,status:next}:t) ?? null);
                  router.refresh();
                }} />
            </article>)}
          </div>;
        })}
      </div>}
      {editTasks && <CreateTargetTaskContextualCollapsibleCard targetId={goal.id} canCreate />}
    </section>
  );
}
