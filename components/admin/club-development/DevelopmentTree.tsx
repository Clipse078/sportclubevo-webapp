"use client";
import {RowMenu,BacklogPanel,type Row,type Backlog} from "./DevelopmentBacklog";
import CompletionCount from "./CompletionCount";
import DevelopmentPriority from "@/components/admin/club-development/DevelopmentPriority";
import ExistingGoalPicker, { type GoalOption } from "@/components/admin/targets/ExistingGoalPicker";
import GoalStrategyPicker from "@/components/admin/targets/GoalStrategyPicker";
import { AssignmentHeader, RowAssignment, type Assignment } from "./RowAssignment";
import {useCallback,useEffect,useRef,useState,useSyncExternalStore,type ReactNode} from "react";
import {ChevronRight,GripVertical,Flag,Target,Square,CheckSquare,Search,ArrowUp,ArrowDown} from "lucide-react";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {PersonPreview} from "@/components/shared/PersonPreview";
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
import {DevelopmentRowTitle,RowTitleScope,useRowTitleScope,type DevelopmentTitleEdit} from "./DevelopmentRowTitle";

type Group={storedTitle?:string|null;priority?:Goal["priority"];publicReference?:string|null;state:string|null;id:string;title:string;owner:string|null;image?:string|null;resolvedOwner?:boolean;progress:string;goalProgress?:{completed:number;total:number};taskProgress?:{completed:number;total:number};goals:Goal[]};
type Item={id:string;title:string};
const home="/vereinsleitung/club-entwicklung";
export { CompletionCount };

function List<T extends Item>({rows,scope,edit,render,all=rows}:{all?:T[];rows:T[];scope:string;edit:boolean;render:(row:T,handle:ReactNode)=>ReactNode}){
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
 const active=new Set(rows.map(x=>x.id));
 const complete=arrange(all,order);
 const sorted=complete.filter(x=>active.has(x.id)),before=complete.map(x=>x.id);
 async function save(ids:string[],back=false){
   if(busy||ids.length!==before.length||ids.some(id=>!before.includes(id)))return;
   set(ids);lock(true);fail("");remember(undefined);
   try{
     const url=scope.startsWith("tasks:")?"/api/club-development/targets/"+encodeURIComponent(scope.slice(6))+"/tasks":"/api/club-development/strategy-overview";
     const res=await fetch(url,{method:scope==="backlog:rank"?"POST":"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({scope,before,orderedIds:ids})});
     if(!res.ok)throw Error();
     if(!back)remember(before);router.refresh();
   }catch{set(before);fail("Reihenfolge nicht gespeichert. Bitte neu laden.");}
   finally{lock(false);}
 }
 function move(from:number,to:number){
   if(from===to||from<0||to<0||to>=sorted.length)return;
   const ids=sorted.map(x=>x.id);ids.splice(to,0,...ids.splice(from,1));
   let index=0;void save(before.map(id=>active.has(id)?ids[index++]:id));
 }
 return <div className={s.list} aria-busy={busy}>
 {sorted.map((row,i)=><div key={row.id} data-rank={i} data-branch={scope.startsWith("strategy:")?"goal":scope.startsWith("tasks:")?"task":undefined} data-last={i===sorted.length-1} className={over===i?(drag.current<i?s.after:s.before):undefined}>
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

function ColumnHead({assign}:{assign:boolean}){return <div className={s.head}><span>Titel</span><span>Ticket-Nr.</span><span>Prio</span><span>{assign?<AssignmentHeader/>:"Verantwortlich"}</span><span>Fortschritt</span><span>Status</span><span>Termin</span></div>;}

function Line({assignment,parent,priority,reference,remove,level,handle,title,href,owner,image,resolvedOwner,status,date,open,toggle,done,progress,titleEdit}: {titleEdit?:DevelopmentTitleEdit;assignment?:Assignment;parent?:string;priority?:ReactNode;reference?:string|null;remove?:ReactNode;level:number;handle:ReactNode;title:string;href:string;owner?:string|null;image?:string|null;resolvedOwner?:boolean;status?:ReactNode;date?:string|null;open?:boolean;toggle?:()=>void;done?:boolean;progress?:ReactNode}){
 const Icon=[Flag,Target,done?CheckSquare:Square][level];
 return <div className={s.line} data-level={level}>
 <div className={s.title}>{handle??<span className={s.space}/>}
 {toggle&&<button aria-expanded={open} onClick={toggle} aria-label={title+(open?" einklappen":" ausklappen")}><ChevronRight size={16} style={{transform:open?"rotate(90deg)":""}}/></button>}
 <span className={s.hierarchyType} data-hierarchy-kind={["strategy","goal","task"][level]}><Icon size={16} className={s.hierarchyIcon} data-icon-tone="inherit" aria-hidden/><span>{["Strategie","Ziel","Aufgabe"][level]}</span></span><DevelopmentRowTitle title={title} href={href} parent={parent} level={level} edit={titleEdit}/></div>
 <span className={s.ticketCell}><DevelopmentTicket reference={reference}/></span><span className={s.priorityCell}>{priority}</span>
 <span className={s.ownerCell}>{owner&&resolvedOwner?<PersonPreview name={owner} imageUrl={image} size={20} contextLabel="Verantwortlich"
 primaryAction={assignment?<RowAssignment assignment={assignment} title={title} owner={owner}>{owner}</RowAssignment>:undefined}/>:assignment?<RowAssignment assignment={assignment} title={title} owner={owner}>{owner&&<PersonAvatar name={owner} imageUrl={image} size={20}/>}{owner||"Nicht zugewiesen"}</RowAssignment>:<>{owner&&<PersonAvatar name={owner} imageUrl={image} size={20}/>}{owner||"Nicht zugewiesen"}</>}</span>
 <span className={s.progressCell}>{progress}</span><span className={s.statusCell}>{status}</span><span className={s.dateCell}>{date&&new Date(date).toLocaleDateString("de-CH",{timeZone:"Europe/Zurich"})}</span><span className={s.actionCell}>{remove}</span></div>;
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

function BacklogTaskStatus({task,editable}:{task:Task;editable:boolean}){
 const router=useRouter();
 const [error,setError]=useState("");
 return <div className={s.statusField}>
   <VereinsentwicklungTaskStatusControl taskId={task.id} status={task.status} canEdit={editable}
     fieldLabel={"Status · "+task.title} onUpdated={()=>{setError("");router.refresh();}} onError={setError}/>
   {error&&<span role="alert" className={s.inlineError}>{error}</span>}
 </div>;
}

function GoalCreator({group}:{group:Group}){
 const [open,set]=useState(true),[failed,report]=useState("");
 const router=useRouter();
 return <div className="py-2 pl-6">{!open&&!failed?<button className="min-h-11 text-sm text-[var(--sce-primary)]" onClick={()=>set(true)}>+ Ziel</button>:failed?<a href={buildZielDetailHref(failed)}>Ziel gespeichert, Verknüpfung fehlgeschlagen · Ziel öffnen</a>:
 <AddGoal expanded={open} onExpandedChange={set} clubStrategyId={group.id} strategyTitle={group.title}
 contextualFocus={{onFinished:r=>{if(!r.linkOk)report(r.targetId);router.refresh();}}}/>}</div>
}

type TaskListProps={inBacklog?:boolean;parked?:Set<string>;prioritize?:boolean;canDelete?:boolean;id:string;edit:boolean;initial?:Task[];create?:boolean;returnTo?:string};

export function TaskList(props:TaskListProps){
 const scope=useRowTitleScope();
 const content=<ScopedTaskList key={props.id} {...props}/>;
 return scope?content:<RowTitleScope>{content}</RowTitleScope>;
}

function ScopedTaskList({id,edit,inBacklog=false,parked,prioritize=edit,initial,create=false,canDelete=false,returnTo}:TaskListProps){
 const router=useRouter();
 const [rows,set]=useState(initial),[error,fail]=useState(""),[version,retry]=useState(0);
 const [statusError,setStatusError]=useState("");
 const [denied,setDenied]=useState(false);
 const [source,setSource]=useState(initial);
 // The exact current server list is authoritative. Reset derived state before
 // committing a render with new props, not in a cascading effect afterward.
 // The key above prevents any old goal's rows from appearing under another goal.
 if(source!==initial){
   setSource(initial);set(initial);fail("");setStatusError("");setDenied(false);retry(0);
 }
 useEffect(()=>{
 if(initial!==undefined && version===0)return;
 const controller=new AbortController();
 fetch("/api/club-development/targets/"+encodeURIComponent(id)+"/tasks",{signal:controller.signal,cache:"no-store",redirect:"manual"})
 .then(async r=>{
   if(controller.signal.aborted)return;
   if(r.redirected||r.type==="opaqueredirect"||[401,403,404].includes(r.status)||(r.status>=300&&r.status<400)){
     set(undefined);setStatusError("");setDenied(true);fail("Aufgaben konnten nicht geladen werden.");return;
   }
   if(!r.ok)throw Error("Aufgaben konnten nicht geladen werden.");
   const data=await r.json();if(!Array.isArray(data.tasks))throw Error("Ungültige Aufgabenliste.");
   if(!controller.signal.aborted){set(data.tasks);setDenied(false);fail("");}
 })
 .catch(()=>{if(!controller.signal.aborted)fail("Aufgaben konnten nicht geladen werden.");});
 return ()=>controller.abort();
 },[id,initial,version]);
 function reload(){retry(v=>v+1);}
 function changed(){if(initial!==undefined)router.refresh();else {reload();router.refresh();}}
 return <div className={s.nest}>
 {error&&<div role="alert" className={s.inlineError}>{error} <button onClick={reload}>Erneut laden</button></div>}
 {!rows?(error?null:"Aufgaben laden …"):!rows.length?<p>Noch keine Aufgaben</p>:
 <List all={rows} rows={rows.filter(t=>t.status!=="DONE"&&(inBacklog||!parked?.has(t.id)))} scope={"tasks:"+id} edit={edit&&!error} render={(t,h)=><Line priority={<DevelopmentPriority compact kind="Task" label={t.title} value={t.priority} id={t.id} editable={prioritize&&!error}/>} level={2} reference={t.publicReference} remove={<RowMenu parked={inBacklog&&parked?.has(t.id)} row={{kind:"Task",id:t.id,title:t.title,href:returnTo?taskWorkspaceHref(t.id,{returnTo}):t.href,edit:!!parked&&prioritize&&!error}}>{canDelete&&!error&&<DeleteRow kind="Aufgabe" id={t.id} title={t.title} refresh={changed}/>}</RowMenu>} handle={h} title={t.title} titleEdit={edit&&!error&&t.status!=="CANCELLED"?{kind:"Task",id:t.id,onCommitted:title=>{set(prev=>prev?.map(row=>row.id===t.id?{...row,title}:row));if(initial===undefined)reload()}}:undefined} href={returnTo?taskWorkspaceHref(t.id,{returnTo}):t.href} assignment={prioritize&&!error?{kind:"Task",id:t.id,refresh:changed}:undefined} owner={t.responsibleLabel} image={t.people?.[0]?.imageUrl} resolvedOwner={t.people?.[0]?.resolvedPerson}
 status={<VereinsentwicklungTaskStatusControl taskId={t.id} status={t.status} canEdit={edit&&!error} fieldLabel={"Status · "+t.title} onUpdated={next=>{setStatusError("");set(prev=>prev?.map(row=>row.id===t.id?{...row,status:next}:row));changed();}} onError={setStatusError}/>} date={t.dueAt} done={t.status==="DONE"}/>}/>}
 {statusError&&<div role="alert" className={s.inlineError}>{statusError}</div>}
 {initial && rows?.some(t=>t.status==="DONE") && <details className="my-3"><summary className="cursor-pointer">Abgeschlossene Aufgaben ({rows.filter(t=>t.status==="DONE").length})</summary>
 {rows.filter(t=>t.status==="DONE").map(t=><a key={t.id} className="block py-2" href={t.href}>{t.publicReference} · {t.title}</a>)}</details>}
 {create&&edit&&!denied&&<InlineAdd kind="Aufgabe" parent={id} refresh={changed}/>}
 </div>;
}

type DevelopmentTreeProps={
 archivedTasks?:Task[];backlog?:Backlog;availableGoals?:GoalOption[];canAssign?:boolean;deleteTasks?:boolean;deleteGoals?:boolean;groups:Group[];independent:Goal[];detail:boolean;manage:boolean;org?:string;readTasks:boolean;editTasks:boolean;
 options:TaskOrgUnitPickerOption[];zone:string;storageKey:string;focus?:string
};
export default function DevelopmentTree(props:DevelopmentTreeProps){return <RowTitleScope key={props.storageKey}><DevelopmentTreeContent {...props}/></RowTitleScope>}
function DevelopmentTreeContent({archivedTasks=[],backlog={strategies:[],goals:[],tasks:[]},availableGoals,canAssign=false,deleteTasks=false,deleteGoals=false,groups,independent,detail,manage,org,readTasks,editTasks,options,zone,storageKey,focus}:DevelopmentTreeProps){
 const rowTitleScope=useRowTitleScope();
 const [creating,show]=useState(false);
 const [mode,setMode]=useState<"Ziel"|"Aufgabe"|null>(null);
 const [parent,pick]=useState("");
 const menu=useRef<HTMLDetailsElement>(null);
 const parkedStrategies=new Set(backlog.strategies),parkedGoals=new Set(backlog.goals),parkedTasks=new Set(backlog.tasks.map(t=>t.id));
 const allGoals=[...new Map([...groups.flatMap(b=>b.goals),...independent].map(g=>[g.id,g])).values()];
 const activeGroups=groups.filter(b=>b.state!=="Abgeschlossen"&&(detail||!parkedStrategies.has(b.id)));
 const activeGoals=[...new Map([...activeGroups.flatMap(b=>b.goals),...independent].filter(g=>g.status!=="COMPLETED"&&!parkedGoals.has(g.id)).map(g=>[g.id,g])).values()];
 const parents=new Map<string,string>();
 for(const b of groups)for(const g of b.goals)if(!parents.has(g.id))parents.set(g.id,b.title);
 const goalRow=(g:Goal):Row=>({kind:"Target",id:g.id,title:g.title,parent:parents.get(g.id),href:buildZielDetailHref(g.id,org??null),edit:manage&&canAssign});
 const strategyRow=(b:Group):Row=>({kind:"ClubStrategy",id:b.id,title:b.title,href:home+"?strategyId="+encodeURIComponent(b.id)+(org?"&orgEinheit="+encodeURIComponent(org):""),edit:manage&&canAssign});
 const activeIds=new Set(activeGoals.map(g=>g.id));
 const taskParents=new Map<string,Goal>();
 for(const g of [...allGoals,...activeGoals])for(const task of g.indexedTaskIds??[])taskParents.set(task,g);
 const parkedRows:Row[]=[
   ...groups.filter(b=>b.state!=="Abgeschlossen"&&!detail&&parkedStrategies.has(b.id)).map(strategyRow),
   ...allGoals.filter(g=>g.status!=="COMPLETED"&&parkedGoals.has(g.id)).map(goalRow),
   ...backlog.tasks.filter(t=>t.status!=="DONE"&&readTasks&&activeIds.has(taskParents.get(t.id)?.id??"")).map((t):Row=>{
     const goal=taskParents.get(t.id);
     return {...t,kind:"Task",parent:goal?[parents.get(goal.id),goal.title].filter(Boolean).join(" › "):undefined,href:taskWorkspaceHref(t.id,{returnTo:home}),edit:editTasks&&canAssign};
   })
 ];
 const ranked=arrange(parkedRows.map(row=>({id:row.kind+":"+row.id,title:row.title,row})),backlog.order);
 const doneIds=new Set(archivedTasks.map(t=>t.id));
 const taskCount=Array.from(taskParents).filter(([id,g])=>!doneIds.has(id)&&(parkedTasks.has(id)||!activeIds.has(g.id))).length;
 const [search,find]=useState(""),[filter,choose]=useState("");
 const [filterClock,setFilterClock]=useState<number|null>(null);
 function changeFilter(next:string){
   if(rowTitleScope&&!rowTitleScope.leave())return;
   choose(next);
   setFilterClock(next==="late"?Date.now():null);
 }
 // Time is a browser input. A selected overdue filter updates without network
 // requests, and the same timestamp is used for every row in the render.
 useEffect(()=>{
   if(filter!=="late")return;
   const update=()=>setFilterClock(Date.now());
   const timer=window.setInterval(update,60_000);
   window.addEventListener("focus",update);
   return ()=>{window.clearInterval(timer);window.removeEventListener("focus",update);};
 },[filter]);
 const key="development:"+storageKey;
 const [localExpansion,setLocalExpansion]=useState<{key:string;value:string}|null>(null);
 const readExpansion=useCallback(()=>{
   if(localExpansion?.key===key)return localExpansion.value;
   try{return sessionStorage.getItem(key)??"[]";}catch{return "[]";}
 },[key,localExpansion]);
 const subscribeExpansion=useCallback((notify:()=>void)=>{
   const onStorage=(event:StorageEvent)=>{if(event.key===key||event.key===null)notify();};
   const onLocal=(event:Event)=>{if((event as CustomEvent<string>).detail===key)notify();};
   window.addEventListener("storage",onStorage);
   window.addEventListener("sce-development-expansion",onLocal);
   return ()=>{window.removeEventListener("storage",onStorage);window.removeEventListener("sce-development-expansion",onLocal);};
 },[key]);
 const expansionSnapshot=useSyncExternalStore(subscribeExpansion,readExpansion,()=>"[]");
 let expanded:string[]=[];
 try{const ids:unknown=JSON.parse(expansionSnapshot);if(Array.isArray(ids))expanded=ids.filter((id):id is string=>typeof id==="string");}catch{}
 function toggle(id:string){
   if(rowTitleScope&&!rowTitleScope.leave())return;
   const value=JSON.stringify(expanded.includes(id)?expanded.filter(x=>x!==id):expanded.concat(id));
   try{
     sessionStorage.setItem(key,value);
     if(localExpansion?.key===key)setLocalExpansion(null);
     window.dispatchEvent(new CustomEvent("sce-development-expansion",{detail:key}));
   }catch{setLocalExpansion({key,value});}
 }
 const q=search.trim().toLocaleLowerCase(),filtered=!!q||!!filter,edit=manage&&!filtered&&!org;
 const archive=[
   ...groups.filter(b=>!detail&&b.state==="Abgeschlossen").map(b=>({type:"Strategie",title:b.title,ref:b.publicReference,owner:b.owner,parent:"",href:strategyRow(b).href})),
   ...allGoals.filter(g=>g.status==="COMPLETED").map(g=>({type:"Ziel",title:g.title,ref:g.publicReference,owner:g.responsibleLabel,parent:parents.get(g.id),href:goalRow(g).href})),
   ...archivedTasks.map(t=>({type:"Aufgabe",title:t.title,ref:t.publicReference,owner:t.responsibleLabel,parent:taskParents.get(t.id)?.title,href:t.href})),
 ].filter(row=>(!filter||filter==="COMPLETED"&&row.type==="Ziel"||filter==="none"&&!row.owner)&&
   [row.title,row.ref,row.parent,row.owner].join(" ").toLocaleLowerCase().includes(q));
 function matches(title:string,owner?:string|null,status?:string,date?:string|null){
 return (title+" "+(owner??"")).toLocaleLowerCase().includes(q)&&(!filter||(filter==="none"?!owner:filter==="late"?date&&filterClock!==null&&Date.parse(date)<filterClock&&status!=="COMPLETED":status===filter));
 }
 function goals(rows:Goal[],scope:string,inBacklog=false,all=rows){
 return <List all={all} rows={rows.filter(g=>g.status!=="COMPLETED"&&!parkedGoals.has(g.id))} scope={scope} edit={edit&&(!inBacklog||canAssign)} render={(g,h)=>{
 const id=scope+":"+g.id,open=inBacklog?!expanded.includes(id):!!(q&&g.taskReferences?.some(ref=>ref.toLowerCase().includes(q)))||expanded.includes(id)||focus===g.id&&!expanded.includes("hide:"+id);
 return <><Line priority={<DevelopmentPriority compact kind="Target" label={g.title} value={g.priority} id={g.id} editable={manage&&canAssign}/>} level={1} reference={g.publicReference} remove={<RowMenu row={goalRow(g)}>{deleteGoals&&<DeleteRow kind="Ziel" id={g.id} title={g.title}/>}</RowMenu>} handle={h} title={g.title} titleEdit={manage&&canAssign?{kind:"Target",id:g.id}:undefined} href={buildZielDetailHref(g.id,org??null)} assignment={manage&&canAssign?{kind:"Target",id:g.id}:undefined} owner={g.responsibleLabel} image={g.ownerImage} resolvedOwner={!!g.ownerId&&!!g.responsibleLabel}
 progress={readTasks&&<CompletionCount count={g.deliveryProgressCount}/>} status={<GoalStatus id={g.id} title={g.title} status={g.status} editable={manage&&canAssign}/>} date={g.endsAt} open={open} toggle={readTasks?()=>toggle(!inBacklog&&focus===g.id?"hide:"+id:id):undefined}/>
 {scope==="independent"&&canAssign&&manage&&!org&&groups.length>0&&
   <div className="ml-4 max-w-md sm:ml-24"><GoalStrategyPicker compact goalId={g.id} choices={groups} editable/></div>}
 {open&&readTasks&&<TaskList inBacklog={inBacklog} parked={parkedTasks} prioritize={editTasks&&canAssign} canDelete={deleteTasks} id={g.id} edit={editTasks&&!filtered&&canAssign} create returnTo={buildZielDetailHref(g.id,org??null)}/>}</>;
 }}/>;
 }
 const visible=activeGroups.filter(()=>filter!=="COMPLETED").map(b=>matches(b.title+" "+(b.publicReference??""),b.owner)?b:{...b,goals:b.goals.filter(g=>matches([g.title,g.publicReference,...(g.taskReferences??[])].join(" "),g.responsibleLabel,g.status,g.endsAt))}).filter(b=>b.goals.length||matches(b.title+" "+(b.publicReference??""),b.owner));
 const loose=independent.filter(g=>g.status!=="COMPLETED"&&matches([g.title,g.publicReference,...(g.taskReferences??[])].join(" "),g.responsibleLabel,g.status,g.endsAt));
 return <SceContextDirtyGuardProvider><section className={s.tree} data-detail={detail} onClickCapture={event=>{if(!rowTitleScope?.active)return;const target=event.target as HTMLElement;if(target.closest("[data-row-title-editor]")||!target.closest("a,button,summary,input,select"))return;if(!rowTitleScope.leave()){event.preventDefault();event.stopPropagation()}}}>
 {!detail&&<div className={s.tools}><label className={s.search}><Search size={17} aria-hidden/><input type="search" placeholder="Titel, Person oder Ticketnummer suchen" aria-label="Titel, Person oder Ticketnummer suchen" value={search} onChange={e=>{if(!rowTitleScope||rowTitleScope.leave())find(e.target.value)}}/></label>
 <select aria-label="Filter" value={filter} onChange={e=>changeFilter(e.target.value)}><option value="">Alle anzeigen</option><option value="none">Ohne Verantwortung</option><option value="late">Überfällige Ziele</option><option value="PAUSED">Pausierte Ziele</option><option value="COMPLETED">Erreichte Ziele</option></select>
 {canAssign&&(manage||editTasks)&&<details ref={menu} className="relative" onKeyDown={e=>{if(e.key==="Escape")e.currentTarget.open=false;}}>
   <summary className={s.primary+" flex cursor-pointer list-none items-center gap-2"}><span aria-hidden="true" className="text-xl leading-none">+</span>Erstellen</summary>
   <div className="absolute right-0 z-30 grid w-48 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg">
     {(["Strategie","Ziel","Aufgabe"] as const).map(kind=>(kind==="Aufgabe"?editTasks:manage)&&
       <button key={kind} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm hover:bg-[var(--surface-2)]" type="button" onClick={()=>{
         if(menu.current)menu.current.open=false;
         show(kind==="Strategie");setMode(kind==="Strategie"?null:kind);pick("");
       }}>{kind==="Strategie"?<Flag size={17} data-icon-tone="inherit" className={s.strategyIcon} aria-hidden/>:kind==="Ziel"?<Target size={17} data-icon-tone="inherit" className={s.goalIcon} aria-hidden/>:<Square size={17} data-icon-tone="inherit" className={s.taskIcon} aria-hidden/>}{kind}</button>)}
   </div>
 </details>}</div>}
 {!detail&&mode&&canAssign&&(mode==="Ziel"?manage:editTasks)&&<div className="mb-4 rounded-xl border border-[var(--border)] p-3">
   <label className="text-sm">{mode==="Ziel"?"Strategie":"Ziel"}
     <select aria-label={mode==="Ziel"?"Strategie":"Ziel"} className="fca-input ml-2 max-w-full" value={parent} onChange={e=>pick(e.target.value)}>
       <option value="">{mode==="Ziel"&&!org?"Ohne Strategie":"Bitte auswählen"}</option>
       {(mode==="Ziel"?activeGroups:activeGoals).map(x=><option key={x.id} value={x.id}>{x.title}</option>)}
     </select>
   </label>
   {parent||mode==="Ziel"&&!org?<InlineAdd key={mode} autoOpen kind={mode} parent={parent||undefined} onClose={()=>setMode(null)}/>:
     <button className="ml-3 min-h-11" onClick={()=>setMode(null)}>Abbrechen</button>}
 </div>}
 {!detail&&manage&&canAssign&&<Create canCreate hideToolbarTrigger expanded={creating} onExpandedChange={show} orgUnitOptions={options} timeZone={zone}/>}
 {(!detail||visible.some(group=>group.goals.length>0))&&<ColumnHead assign={canAssign&&(manage||editTasks)}/>}
 <List all={groups} rows={visible} scope="root" edit={edit&&!detail} render={(b,h)=>{
 const open=detail||filtered||expanded.includes(b.id)||focus===b.id||b.goals.some(g=>g.id===focus);
 return <>{!detail&&<Line priority={<DevelopmentPriority compact kind="ClubStrategy" label={b.title} value={b.priority} id={b.id} editable={manage&&canAssign}/>} level={0} reference={b.publicReference} remove={<RowMenu row={strategyRow(b)}>{deleteGoals&&manage&&<DeleteRow kind="Strategie" id={b.id} title={b.title}/>}</RowMenu>} handle={h} title={b.title} titleEdit={manage&&canAssign?{kind:"ClubStrategy",id:b.id,before:b.storedTitle}:undefined} href={home+"?strategyId="+encodeURIComponent(b.id)} assignment={manage&&canAssign?{kind:"ClubStrategy",id:b.id}:undefined} owner={b.owner} image={b.image} resolvedOwner={b.resolvedOwner} progress={<CompletionCount count={b.goalProgress} unit="Ziele"/>} status={<StrategyStatus group={b} manage={manage&&canAssign}/>} open={open} toggle={()=>toggle(b.id)}/>}
 {open&&(b.goals.length?goals(b.goals,"strategy:"+b.id):<p>Noch keine Ziele</p>)}{open&&manage&&!filtered&&<InlineAdd kind="Ziel" parent={b.id} existing={detail&&canAssign&&availableGoals ? <ExistingGoalPicker strategyId={b.id} goals={availableGoals}/> : undefined} details={<GoalCreator group={b}/>}/>}</>;
 }}/>
 {!detail&&manage&&canAssign&&!filtered&&<InlineAdd kind="Strategie" org={org}/>}
 {!!loose.length&&<><h3>Noch nicht zugeordnet</h3>{goals(loose,"independent",false,independent)}{manage&&!filtered&&!org&&<InlineAdd kind="Ziel"/>}</>}
 {!archive.length&&!visible.length&&!loose.length&&<p>{filtered?"Keine Treffer":"Noch keine Strategien"}</p>}
 {(!detail||parkedRows.length>0)&&<BacklogPanel rows={parkedRows} storageKey={storageKey} counts={[parkedRows.filter(r=>r.kind==="ClubStrategy").length,allGoals.filter(g=>g.status!=="COMPLETED").length-activeGoals.length,readTasks?taskCount:0]} choices={[...(!detail?activeGroups.map(strategyRow):[]),...activeGoals.map(goalRow)].filter(r=>r.edit)}>
 <div data-backlog-owner="">
 {ranked.length>0&&<ColumnHead assign={canAssign&&ranked.some(r=>r.row.edit)}/>}
 <List key={JSON.stringify(ranked.map(r=>r.id).sort())} scope="backlog:rank" rows={ranked}
   edit={canAssign&&ranked.every(r=>r.row.edit)} render={({row,id},handle)=>{
     const b=row.kind==="ClubStrategy"?groups.find(x=>x.id===row.id):undefined;
     const g=row.kind==="Target"?allGoals.find(x=>x.id===row.id):undefined;
     const t=row.kind==="Task"?backlog.tasks.find(x=>x.id===row.id):undefined;
     const item=b??g??t;
     if(!item)return null;
     const key="backlog:"+id,open=!expanded.includes(key);
     const children=b?.goals.filter(x=>x.status!=="COMPLETED"&&!parkedGoals.has(x.id)&&!activeIds.has(x.id));
     const canExpand=!!children?.length||!!(g&&readTasks);
     return <>
       <Line assignment={canAssign&&row.edit?{kind:row.kind,id:row.id}:undefined} parent={row.parent} level={b?0:g?1:2} handle={handle} title={row.title} titleEdit={canAssign&&row.edit&&t?.status!=="CANCELLED"?{kind:row.kind,id:row.id,before:b?.storedTitle}:undefined} href={row.href}
         reference={item.publicReference} owner={b?.owner??g?.responsibleLabel??t?.responsibleLabel}
         image={b?.image??g?.ownerImage??t?.people?.[0]?.imageUrl} resolvedOwner={b?b.resolvedOwner:g?!!g.ownerId&&!!g.responsibleLabel:t?.people?.[0]?.resolvedPerson} date={g?.endsAt??t?.dueAt}
         done={t?.status==="DONE"} open={open} toggle={canExpand?()=>toggle(key):undefined}
         priority={<DevelopmentPriority compact kind={row.kind} id={row.id} label={row.title} value={item.priority} editable={row.edit}/>}
         progress={b?<CompletionCount count={b.goalProgress} unit="Ziele"/>:g&&readTasks?<CompletionCount count={g.deliveryProgressCount}/>:null}
         status={b?<StrategyStatus group={b} manage={row.edit}/>:g?<GoalStatus id={g.id} title={g.title} status={g.status} editable={row.edit}/>:t?<BacklogTaskStatus task={t} editable={row.edit&&!filtered}/>:null}
         remove={<RowMenu parked row={row}/>}/>
       {open&&b&&children?.length?goals(children,"strategy:"+b.id,true,b.goals):null}
       {open&&g&&readTasks&&<TaskList inBacklog id={g.id} parked={parkedTasks} edit={editTasks&&canAssign} returnTo={row.href}/>}
     </>;
   }}/>
 </div></BacklogPanel>}
 {archive.length>0&&<details className="mt-5 rounded-xl border border-[var(--border)]" open={filtered||detail}>
   <summary className="cursor-pointer bg-[var(--surface-2)] p-4 font-semibold">Archiv · {archive.length}</summary>
   {archive.map(row=><a key={row.href} href={row.href} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border)] p-4 hover:bg-[var(--surface-2)]">
     <span className="text-xs">{row.type} · {row.ref}</span>
     <span className="min-w-0 flex-1 basis-60 break-words">{row.parent&&<small className="block">{row.parent}</small>}{row.title}</span>
     <span className="text-sm">{row.owner||"Nicht zugewiesen"}</span>
     <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-900">Abgeschlossen</span>
   </a>)}
 </details>}
 </section></SceContextDirtyGuardProvider>;
}
