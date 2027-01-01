"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { TeamRequestComposer } from "@/components/admin/teams/communication/TeamRequestComposer";
import { TeamRequestTimelineCard } from "@/components/admin/teams/communication/TeamRequestTimelineCard";
import type { TeamRequestTimelineDto } from "@/lib/communication/team/team-request-types";
import {
  sendTeamRequestAction, claimTeamRequestSlotAction, unclaimTeamRequestSlotAction,
  closeTeamRequestAction, remindRequestNonRespondersAction, remindRequestOpenCapacityAction,
} from "../teams/[teamId]/kommunikation/actions";

export type Shift = {
  id:string; subject:string|null; bodyText:string; request:TeamRequestTimelineDto;
  roster:{role:string; name:string}[];
};

export function Board({teamId, shifts, publish}:{teamId:string; shifts:Shift[]; publish:boolean}) {
  const router = useRouter();
  const [busy,start] = useTransition();
  const [notice,setNotice] = useState("");
  const [filter,setFilter] = useState("all");
  const [compose,setCompose] = useState(false);
  const open = shifts.filter(s=>s.request.isOpen && !s.request.aggregate.isFull);
  const visible = filter==="open" ? open : filter==="mine" ? shifts.filter(s=>s.request.viewerClaimedSlotIds.length) : shifts;
  async function run(action:()=>Promise<{ok:boolean;message?:string}>, question?:string) {
    if (busy || (question && !window.confirm(question))) return;
    setNotice("");
    start(async()=>{
      try {
        const result = await action();
        setNotice(result.ok ? "Aktualisiert." : result.message || "Änderung nicht möglich.");
        router.refresh();
      } catch { setNotice("Verbindung unterbrochen. Bitte zuerst neu laden."); }
    });
  }
  return <div className="grid min-w-0 gap-4 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <select aria-label="Einsätze filtern" className="min-h-11 max-w-full rounded-lg border px-3" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">Alle auf dieser Seite ({shifts.length})</option>
        <option value="open">Offene Einsätze ({open.length})</option>
        <option value="mine">Meine Zusagen</option>
      </select>
      {publish && <button className="fca-button-primary" aria-expanded={compose} onClick={()=>setCompose(!compose)}>{compose?"Abbrechen":"Einsatz planen"}</button>}
    </div>
    {notice && <p role="status">{notice}</p>}
    {compose && publish && <TeamRequestComposer teamId={teamId} disabled={busy}
      onSend={payload=>sendTeamRequestAction(teamId,payload)}
      onSent={()=>{setCompose(false);setFilter("all");setNotice("Einsatz veröffentlicht.");router.replace("?team="+encodeURIComponent(teamId));router.refresh();}}/>}
    {!visible.length && <p>Keine passenden Einsätze auf dieser Seite.</p>}
    {visible.map(({roster,...message})=><div key={message.id} className="min-w-0">
      <TeamRequestTimelineCard message={{...message,unreadForViewer:false}} pending={busy}
        onClaim={(id,slot)=>run(()=>claimTeamRequestSlotAction(teamId,id,slot))}
        onUnclaim={(id,slot)=>run(()=>unclaimTeamRequestSlotAction(teamId,id,slot),"Zusage zurückziehen?")}
        onCloseRequest={message.request.canManage?id=>run(()=>closeTeamRequestAction(teamId,id),"Einsatz für weitere Zusagen schliessen?"):undefined}
        onRemindNonResponders={publish?id=>run(()=>remindRequestNonRespondersAction(teamId,id),"Personen ohne Antwort jetzt erinnern?"):undefined}
        onRemindOpenCapacity={publish?id=>run(()=>remindRequestOpenCapacityAction(teamId,id),"Erinnerung für offene Plätze jetzt senden?"):undefined}/>
      {!!roster.length && <details className="px-3 py-2 text-sm"><summary className="cursor-pointer">Besetzung ({roster.length})</summary>
        <ul>{roster.map((r,i)=><li key={i}>{r.role} · {r.name}</li>)}</ul></details>}
    </div>)}
  </div>;
}
