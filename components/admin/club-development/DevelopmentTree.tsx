"use client";
import DevelopmentPriority from "@/components/admin/club-development/DevelopmentPriority";
import ExistingGoalPicker, { type GoalOption } from "@/components/admin/targets/ExistingGoalPicker";
import GoalStrategyPicker from "@/components/admin/targets/GoalStrategyPicker";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {ChevronRight,GripVertical,Flag,Target,Square,CheckSquare,ArrowUp,ArrowDown} from "lucide-react";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {SceContextDirtyGuardProvider} from "@/lib/context-tabs";
import {useRouter} from "next/navigation";
import AddGoal from "@/components/admin/targets/CreateTargetContextualCollapsibleCard";
import Create from "./CreateStrategieWorkspaceCollapsibleCard";
import {DeleteRow,InlineAdd} from "./DevelopmentRowActions";
import type {TaskOrgUnitPickerOption} from "@/lib/tasks/task-org-options";
import type {StrategyTargetOverview as Goal} from "@/lib/club-development/strategy-overview";
import type {TargetConnectedTaskRow as Task} from "@/lib/club-development/target-connected-tasks";
import {buildZielDetailHref} from "@/lib/club-development/vereinsentwicklung-target-task-create-routing";
import {arrange} from "@/lib/club-development/development-order";
import DevelopmentTicket from "./DevelopmentTicket";
import { GoalStatus } from "./DevelopmentGoalFields";
import VereinsentwicklungTaskStatusControl from "./VereinsentwicklungTaskStatusControl";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import { taskWorkspaceHref } from "@/lib/tasks/task-navigation";
import s from "./DevelopmentTree.module.css";

type Group={priority?:Goal["priority"];publicReference?:string|null;state:string|null;id:string;title:string;owner:string|null;image?:string|null;progress:string;taskProgress?:{completed:number;total:number};goals:Goal[]};
type Item={id:string;title:string};
const home="/vereinsleitung/club-entwicklung";
export function CompletionCount({ count, unit = "Aufgaben" }: {count?: {completed:number;total:number};unit?:string}) {
  if (!count) return null;
  return <span className={s.count} title={count.completed+" von "+count.total+" "+unit+" abgeschlossen"}>
    <span className={s.countTrack} aria-hidden><span style={{width:(count.total ? Math.round(100*count.completed/count.total) : 0)+"%"}}/></span>
    <span>{count.completed}/{count.total} {unit}</span>
  </span>;
}

function List<T extends Item>({rows,scope,edit,render}:{rows:T[];scope:string;edit:boolean;render:(row:T,handle:ReactNode)=>ReactNode}){
 const router=useRouter();
 const [order,set]=useState<string[]>(),[busy,lock]=useState(false),[error,fail]=useState(""),[undo,remember]=useState<string[]>(),[over,mark]=useState(-1);
 const drag=useRef(-1);
 function slot(handle:HTMLElement,x:number,y:number){
   const list=handle.closest("div[data-rank]")?.parentElement;
   return Array.from(list?.children??[]).findIndex(item=>{
     if(!item.hasAttribute("data-rank"))return false;
     const box=item.getBoundingClientRect();
     return x>=box.left&&x<=box.right&&y>=box.top&&y<box.bottom;
   });
 }
 const sorted=arrange(rows,order),before=sorted.map(x=>x.id);
 async function save(ids:string[],back=false){
   if(busy||ids.length!==before.length||ids.some(id=>!before.includes(id)))return;
   set(ids);lock(true);fail("");remember(undefined);
   try{
     const url=scope.startsWith("tasks:")?"/api/club-development/targets/"+encodeURIComponent(scope.slice(6))+"/tasks":"/api/club-development/strategy-overview";
     const res=await fetch(url,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({scope,before,orderedIds:ids})});
     if(!res.ok)throw Error();
     if(!back)remember(before);router.refresh();
   }catch{set(before);fail("Reihenfolge nicht gespeichert. Bitte neu laden.");}
   finally{lock(false);}
 }
 function move(from:number,to:number){
   if(from===to||from<0||to<0||to>=before.length)return;
   const ids=before.slice();ids.splice(to,0,...ids.splice(from,1));void save(ids);
 }
 return <div className={s.list} aria-busy={busy}>
 {sorted.map((row,i)=><div key={row.id} data-rank={i} className={over===i?(drag.current<i?s.after:s.before):undefined}>
 {render(row,edit&&rows.length>1?<span className={s.controls} data-moving={over>=0&&over!==i}>
 <button type="button" disabled={busy} aria-label={"Reihenfolge ändern · "+row.title} title="Ziehen oder mit Pfeiltasten verschieben"
 onKeyDown={e=>{if(["ArrowUp","ArrowDown"].includes(e.key)){e.preventDefault();move(i,i+(e.key==="ArrowDown"?1:-1));}}}
 onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current=i;}}
 onPointerMove={e=>{
 if(drag.current!==i)return;
 mark(slot(e.currentTarget,e.clientX,e.clientY));
 if(e.clientY<75||e.clientY>innerHeight-55)window.scrollBy(0,e.clientY<75?-16:16);
 }}
 onPointerUp={e=>{if(drag.current===i)move(i,slot(e.currentTarget,e.clientX,e.clientY));drag.current=-1;mark(-1);}}
 onPointerCancel={()=>{drag.current=-1;mark(-1);}}><GripVertical size={16}/></button>
 <span><button disabled={busy||!i} aria-label={row.title+" nach oben"} onClick={()=>move(i,i-1)}><ArrowUp size={14}/></button>
 <button disabled={busy||i===rows.length-1} aria-label={row.title+" nach unten"} onClick={()=>move(i,i+1)}><ArrowDown size={14}/></button></span>
 </span>:null)}
 </div>)}
 <div aria-live="polite">{error|| (undo&&<button className={s.undo} onClick={()=>void save(undo,true)}>Reihenfolge gespeichert · Rückgängig</button>)}</div>
 </div>;
}

function Line({priority,reference,remove,level,handle,title,href,owner,image,status,date,open,toggle,done,progress}:{priority?:ReactNode;reference?:string|null;remove?:ReactNode;level:number;handle:ReactNode;title:string;href:string;owner?:string|null;image?:string|null;status?:ReactNode;date?:string|null;open?:boolean;toggle?:()=>void;done?:boolean;progress?:ReactNode}){
 const Icon=[Flag,Target,done?CheckSquare:Square][level];
 return <div className={s.line} data-level={level}>
 <div className={s.title}>{handle??<span className={s.space}/>}
 {toggle&&<button aria-expanded={open} onClick={toggle} aria-label={title+(open?" einklappen":" ausklappen")}><ChevronRight size={16} style={{transform:open?"rotate(90deg)":""}}/></button>}
 <Icon size={17} className={s.hierarchyIcon} data-icon-tone="inherit" aria-hidden/><a href={href}>{title}</a></div>
 <span className={s.progressCell}>{progress}</span><span className={s.ticketCell}><DevelopmentTicket reference={reference}/></span><span className={s.priorityCell}>{priority}</span>
 <span className={s.ownerCell}>{owner&&<PersonAvatar name={owner} imageUrl={image} size={20}/>}{owner||"Nicht zugewiesen"}</span>
 <span className={s.statusCell}>{status}</span><span className={s.dateCell}>{date&&new Date(date).toLocaleDateString("de-CH",{timeZone:"Europe/Zurich"})}</span><span className={s.actionCell}>{remove}</span></div>;
}

export function StrategyStatus({group,manage}:{group:Group;manage:boolean}){
 const router=useRouter();
 const [state,set]=useState(group.state),[busy,wait]=useState(false),[error,fail]=useState(false);
 useEffect(()=>set(group.state),[group.state]);
 if(!manage)return <span className={s.status} data-sce-status-tone={sceStatusTone(state)}>{state??"—"}</span>;
 return <div className={s.statusField}><select className={s.status} data-sce-status-tone={sceStatusTone(state)} aria-label={"Status · "+group.title} disabled={busy} value={state??""} onChange={async e=>{
 const next=e.target.value;wait(true);fail(false);
 try{
 const res=await fetch("/api/club-development/strategy-overview",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:group.id,before:state,next})});
 if(!res.ok)throw Error();set(next);router.refresh();
 }catch{fail(true);}finally{wait(false);}
 }}>
 <option value="" disabled>Status festlegen</option>
 {["Geplant","Aktiv","Pausiert","Abgeschlossen"].map(x=><option key={x}>{x}</option>)}
 </select>{error&&<span className={s.inlineError} role="alert">Nicht gespeichert. Bitte neu laden.</span>}</div>;
}

function GoalCreator({group}:{group:Group}){
 const [open,set]=useState(true),[failed,report]=useState("");
 const router=useRouter();
 return <div className="py-2 pl-6">{!open&&!failed?<button className="min-h-11 text-sm text-[var(--sce-primary)]" onClick={()=>set(true)}>+ Ziel</button>:failed?<a href={buildZielDetailHref(failed)}>Ziel gespeichert, Verknüpfung fehlgeschlagen · Ziel öffnen</a>:
 <AddGoal expanded={open} onExpandedChange={set} clubStrategyId={group.id} strategyTitle={group.title}
 contextualFocus={{onFinished:r=>{if(!r.linkOk)report(r.targetId);router.refresh();}}}/>}</div>
}

export function TaskList({id,edit,prioritize=edit,initial,create=false,canDelete=false,returnTo}:{prioritize?:boolean;canDelete?:boolean;id:string;edit:boolean;initial?:Task[];create?:boolean;returnTo?:string}){
 const router=useRouter();
 const [rows,set]=useState(initial),[error,fail]=useState(""),[version,retry]=useState(0);
 const [statusError,setStatusError]=useState("");
 const refreshRef=useRef(false);
 // The server-rendered list is authoritative; never replace it with a loading
 // error from a redundant mount request. Explicit refreshes retain last data.
 useEffect(()=>{set(initial);fail("");refreshRef.current=false;},[id,initial]);
 useEffect(()=>{
 if(initial!==undefined && !refreshRef.current)return;
 const controller=new AbortController();
 fetch("/api/club-development/targets/"+encodeURIComponent(id)+"/tasks",{signal:controller.signal,cache:"no-store"})
 .then(async r=>{if(!r.ok)throw Error("Aufgaben konnten nicht geladen werden.");const data=await r.json();if(!Array.isArray(data.tasks))throw Error("Ungültige Aufgabenliste.");if(!controller.signal.aborted){set(data.tasks);fail("");}})
 .catch(()=>{if(!controller.signal.aborted)fail("Aufgaben konnten nicht geladen werden.");});
 return ()=>controller.abort();
 },[id,initial,version]);
 function reload(){refreshRef.current=true;retry(v=>v+1);}
 function changed(){if(initial!==undefined)router.refresh();else {reload();router.refresh();}}
 return <div className={s.nest}>
 {error&&<div role="alert" className={s.inlineError}>{error} <button onClick={reload}>Erneut laden</button></div>}
 {!rows?(error?null:"Aufgaben laden …"):!rows.length?<p>Noch keine Aufgaben</p>:
 <List rows={rows} scope={"tasks:"+id} edit={edit&&!error} render={(t,h)=><Line priority={<DevelopmentPriority compact kind="Task" label={t.title} value={t.priority} id={t.id} editable={prioritize&&!error}/>} level={2} reference={t.publicReference} remove={canDelete&&<DeleteRow kind="Aufgabe" id={t.id} title={t.title} refresh={changed}/>} handle={h} title={t.title} href={returnTo?taskWorkspaceHref(t.id,{returnTo}):t.href} owner={t.responsibleLabel} image={t.people?.[0]?.imageUrl}
 status={<VereinsentwicklungTaskStatusControl taskId={t.id} status={t.status} canEdit={edit&&!error} fieldLabel={"Status · "+t.title} onUpdated={next=>{setStatusError("");set(prev=>prev?.map(row=>row.id===t.id?{...row,status:next}:row));changed();}} onError={setStatusError}/>} date={t.dueAt} done={t.status==="DONE"}/>}/>}
 {statusError&&<div role="alert" className={s.inlineError}>{statusError}</div>}
 {create&&edit&&<InlineAdd kind="Aufgabe" parent={id} refresh={changed}/>}
 </div>;
}

export default function DevelopmentTree({availableGoals,canAssign=false,deleteTasks=false,deleteGoals=false,groups,independent,detail,manage,org,readTasks,editTasks,options,zone,storageKey,focus}:{
 availableGoals?:GoalOption[];canAssign?:boolean;deleteTasks?:boolean;deleteGoals?:boolean;groups:Group[];independent:Goal[];detail:boolean;manage:boolean;org?:string;readTasks:boolean;editTasks:boolean;
 options:TaskOrgUnitPickerOption[];zone:string;storageKey:string;focus?:string
}){
 const [creating,show]=useState(false);
 const [expanded,set]=useState<string[]>([]),[search,find]=useState(""),[filter,choose]=useState("");
 const key="development:"+storageKey;
 useEffect(()=>{try{const ids=JSON.parse(sessionStorage.getItem(key)??"[]");if(Array.isArray(ids))set(ids);}catch{}},[key]);
 function toggle(id:string){const ids=expanded.includes(id)?expanded.filter(x=>x!==id):expanded.concat(id);set(ids);try{sessionStorage.setItem(key,JSON.stringify(ids));}catch{}}
 const q=search.trim().toLocaleLowerCase(),filtered=!!q||!!filter,edit=manage&&!filtered&&!org;
 function matches(title:string,owner?:string|null,status?:string,date?:string|null){
 return (title+" "+(owner??"")).toLocaleLowerCase().includes(q)&&(!filter||(filter==="none"?!owner:filter==="late"?date&&Date.parse(date)<Date.now()&&status!=="COMPLETED":status===filter));
 }
 function goals(rows:Goal[],scope:string){
 return <List rows={rows} scope={scope} edit={edit} render={(g,h)=>{
 const id=scope+":"+g.id,open=!!(q&&g.taskReferences?.some(ref=>ref.toLowerCase().includes(q)))||expanded.includes(id)||focus===g.id&&!expanded.includes("hide:"+id);
 return <><Line priority={<DevelopmentPriority compact kind="Target" label={g.title} value={g.priority} id={g.id} editable={manage&&canAssign}/>} level={1} reference={g.publicReference} remove={deleteGoals&&<DeleteRow kind="Ziel" id={g.id} title={g.title}/>} handle={h} title={g.title} href={buildZielDetailHref(g.id,org??null)} owner={g.responsibleLabel} image={g.ownerImage}
 progress={readTasks&&<CompletionCount count={g.deliveryProgressCount}/>} status={<GoalStatus id={g.id} title={g.title} status={g.status} editable={manage&&canAssign}/>} date={g.endsAt} open={open} toggle={readTasks?()=>toggle(focus===g.id?"hide:"+id:id):undefined}/>
 {scope==="independent"&&canAssign&&manage&&!org&&groups.length>0&&
   <div className="ml-4 max-w-md sm:ml-24"><GoalStrategyPicker compact goalId={g.id} choices={groups} editable/></div>}
 {open&&readTasks&&<TaskList prioritize={editTasks&&canAssign} canDelete={deleteTasks} id={g.id} edit={editTasks&&!filtered&&canAssign} create returnTo={buildZielDetailHref(g.id,org??null)}/>}</>;
 }}/>;
 }
 const visible=groups.map(b=>matches(b.title+" "+(b.publicReference??""),b.owner)?b:{...b,goals:b.goals.filter(g=>matches([g.title,g.publicReference,...(g.taskReferences??[])].join(" "),g.responsibleLabel,g.status,g.endsAt))}).filter(b=>b.goals.length||matches(b.title+" "+(b.publicReference??""),b.owner));
 const loose=independent.filter(g=>matches([g.title,g.publicReference,...(g.taskReferences??[])].join(" "),g.responsibleLabel,g.status,g.endsAt));
 return <SceContextDirtyGuardProvider><section className={s.tree} data-detail={detail}>
 {!detail&&<div className={s.tools}><input type="search" placeholder="Titel, Person oder Ticketnummer suchen" aria-label="Titel, Person oder Ticketnummer suchen" value={search} onChange={e=>find(e.target.value)}/>
 <select aria-label="Filter" value={filter} onChange={e=>choose(e.target.value)}><option value="">Alle anzeigen</option><option value="none">Ohne Verantwortung</option><option value="late">Überfällige Ziele</option><option value="PAUSED">Pausierte Ziele</option><option value="COMPLETED">Erreichte Ziele</option></select>
 {manage&&<button className={s.primary} onClick={()=>show(true)}>Strategie mit Details</button>}</div>}
 {!detail&&manage&&<Create canCreate hideToolbarTrigger expanded={creating} onExpandedChange={show} orgUnitOptions={options} timeZone={zone}/>}
 {(!detail||visible.some(group=>group.goals.length>0))&&<div className={s.head}><span>{detail?"Ziele":"Titel"}</span><span>Fortschritt</span><span>Ticket-Nr.</span><span>Prio</span><span>Verantwortlich</span><span>Stand</span><span>Termin</span></div>}
 <List rows={visible} scope="root" edit={edit&&!detail} render={(b,h)=>{
 const open=detail||filtered||expanded.includes(b.id)||focus===b.id||b.goals.some(g=>g.id===focus);
 return <>{!detail&&<Line priority={<DevelopmentPriority compact kind="ClubStrategy" label={b.title} value={b.priority} id={b.id} editable={manage&&canAssign}/>} level={0} reference={b.publicReference} remove={deleteGoals&&manage&&<DeleteRow kind="Strategie" id={b.id} title={b.title}/>} handle={h} title={b.title} href={home+"?strategyId="+encodeURIComponent(b.id)} owner={b.owner} image={b.image} progress={<div className={s.countStack}><span className={s.count}>{b.progress||"0/0 Ziele"}</span>{readTasks&&<CompletionCount count={b.taskProgress}/>}</div>} status={<StrategyStatus group={b} manage={manage&&canAssign}/>} open={open} toggle={()=>toggle(b.id)}/>}
 {open&&(b.goals.length?goals(b.goals,"strategy:"+b.id):<p>Noch keine Ziele</p>)}{open&&manage&&!filtered&&<InlineAdd kind="Ziel" parent={b.id} existing={detail&&canAssign&&availableGoals ? <ExistingGoalPicker strategyId={b.id} goals={availableGoals}/> : undefined} details={<GoalCreator group={b}/>}/>}</>;
 }}/>
 {!detail&&manage&&!filtered&&<InlineAdd kind="Strategie" org={org}/>}
 {!!loose.length&&<><h3>Noch nicht zugeordnet</h3>{goals(loose,"independent")}{manage&&!filtered&&!org&&<InlineAdd kind="Ziel"/>}</>}
 {!visible.length&&!loose.length&&<p>{filtered?"Keine Treffer":"Noch keine Strategien"}</p>}
 </section></SceContextDirtyGuardProvider>;
}
