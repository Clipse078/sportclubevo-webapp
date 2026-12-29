"use client";

import { notifyPersonalTaskChange } from "@/lib/tasks/notify-personal-task-change";

import { useState } from "react";
import TaskPeopleMultiPicker from "../aufgaben/TaskPeopleMultiPicker";
import { assignAufgabeAction, updateAufgabePriorityAction } from "@/app/(admin)/dashboard/aufgaben/actions";
import type { SprintBoardCard } from "@/lib/club-development/sprints/sprint-board";

const levels = [["LOW","Niedrig"],["NORMAL","Normal"],["HIGH","Hoch"],["URGENT","Dringend"]];

export default function PhaseTaskControls({task, pending, run}:{
  task:SprintBoardCard; pending:boolean; run:(action:()=>Promise<void>)=>void;
}) {
  const [people,setPeople]=useState(()=>task.assignees.map(a=>a.userId));
  const changed=people.length!==task.assignees.length || task.assignees.some(a=>!people.includes(a.userId));
  function save(field:"priority"|"assigneeUserIds",value:string) {
    run(async()=>{
      const form=new FormData();
      form.set("taskId",task.taskId);
      form.set(field,value);
      const result=await (field==="priority"?updateAufgabePriorityAction:assignAufgabeAction)(form);
      if(!result.ok) throw new Error(result.message);
      notifyPersonalTaskChange();
    });
  }
  return <div className="grid min-w-0 gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 sm:grid-cols-[minmax(0,1fr)_10rem]" data-testid="phase-task-controls">
    <div className="min-w-0">
      <p className="mb-2 break-words text-sm font-semibold">{task.title}</p>
      <TaskPeopleMultiPicker label="Verantwortlich" fieldName="assigneeUserIds" selectedIds={people}
        onSelectedIdsChange={setPeople} disabled={pending} testIdPrefix={"phase-owner-"+task.taskId}
        initialKnown={task.assignees.map(a=>({...a,firstName:a.displayName,lastName:"",email:""}))} />
      {changed && <button type="button" className="mt-2 min-h-11 rounded-xl bg-[var(--sce-primary)] px-4 text-sm font-semibold text-white" disabled={pending}
        onClick={()=>save("assigneeUserIds",people.join(","))}>{people.length?"Zuweisung speichern":"Zuweisung entfernen"}</button>}
    </div>
    <label className="text-xs font-semibold">Priorität
      <select className="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-white px-3 text-sm" disabled={pending||changed}
        value={task.priority} onChange={e=>save("priority",e.target.value)}>
        {levels.map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
    </label>
  </div>;
}
