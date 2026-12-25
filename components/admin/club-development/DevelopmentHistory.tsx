import { TASK_PRIORITY_LABELS } from "@/lib/tasks/management-labels";
import {prisma} from "@/lib/db/prisma";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
const fields:Record<string,string>={priority:"Priorität",category:"Kategorie",title:"Titel",status:"Status",position:"Position",periodLabel:"Zeitraum",periodStartsAt:"Beginn",periodEndsAt:"Ende",nextReviewAt:"Nächste Prüfung",startsAt:"Beginn",endsAt:"Termin",personId:"Verantwortlich",responsiblePersonId:"Verantwortlich",contentRevision:"Version",reviewStage:"Freigabe"};
const actions:Record<string,string>={UPDATE:"Bearbeitet",GOAL_CREATED:"Ziel erstellt",GOAL_ASSIGNED:"Verantwortung zugewiesen",GOAL_UNASSIGNED:"Zuweisung entfernt",DATAPOINT_CREATE:"Messwert erfasst",LINKS_UPDATE:"Verknüpfungen geändert",UPDATED:"Bearbeitet",ORDER_CHANGED:"Reihenfolge geändert",STATUS_CHANGED:"Status geändert",CREATE:"Erstellt",STAGE_CHANGE:"Freigabe geändert"};
const status:Record<string,string>={ACTIVE:"Aktiv",DRAFT:"Entwurf",PAUSED:"Pausiert",COMPLETED:"Erreicht",CANCELLED:"Abgebrochen"};
function record(v:unknown):Record<string,unknown>{return v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{}}

// Server only. Call after the detail loader has authorized the exact record.
// Legacy strategy events use Target; the tenant and entity id are always required.
export default async function DevelopmentHistory({tenantId,id,strategy=false}:{tenantId:string;id:string;strategy?:boolean}){
 const rows=await prisma.auditLog.findMany({where:{tenantId,moduleKey:"targets",entityType:{in:strategy?["ClubStrategy","Target"]:["Target"]},entityId:id,action:{in:Object.keys(actions)}},
 orderBy:[{createdAt:"desc"},{id:"desc"}],take:101,
 select:{id:true,action:true,createdAt:true,beforeJson:true,afterJson:true,actorUser:{select:{firstName:true,lastName:true,person:{select:{tenantId:true,imageUrl:true,isActive:true}}}}}});
 const ids=new Set<string>();
 for(const row of rows)for(const obj of [record(row.beforeJson),record(row.afterJson)])for(const key of ["responsiblePersonId","personId"]){
 const value=obj[key];if(typeof value==="string")ids.add(value);
 }
 const people=new Map((ids.size?await prisma.person.findMany({where:{tenantId,id:{in:[...ids]}},select:{id:true,firstName:true,lastName:true}}):[]).map(p=>[p.id,p.firstName+" "+p.lastName]));
 function value(key:string,v:unknown){
 if(v===undefined)return "Nicht protokolliert";
 if(v===null||v==="")return "—";
 if(key==="personId"||key==="responsiblePersonId")return people.get(String(v))??"Unbekannt";
 if(key==="priority")return typeof v==="string"&&Object.prototype.hasOwnProperty.call(TASK_PRIORITY_LABELS,v)?TASK_PRIORITY_LABELS[v as keyof typeof TASK_PRIORITY_LABELS]:"—";
 if(key==="status")return status[String(v)]??String(v);
 if(key.endsWith("At")&&typeof v==="string"&&Number.isFinite(Date.parse(v)))return new Date(v).toLocaleDateString("de-CH",{timeZone:"Europe/Zurich"});
 return typeof v==="string"||typeof v==="number"?String(v):"—";
 }
 return <details className="min-w-0">
 <summary className="min-h-10 py-2 cursor-pointer font-semibold">Verlauf · {rows.length>100?"100 neueste Änderungen":rows.length}</summary>
 {!rows.length&&<p className="py-3 text-sm">Noch keine Änderungen protokolliert.</p>}
 <ol>{rows.slice(0,100).map(row=>{
 const user=row.actorUser,person=user?.person;
 const name=user&&person?.tenantId===tenantId?[user.firstName,user.lastName].join(" ").trim()||"Unbekannt":"Unbekannt";
 const before=record(row.beforeJson),after=record(row.afterJson);
 const changed=Object.keys(fields).filter(k=>k in after&&before[k]!==after[k]);
 return <li key={row.id} className="border-b border-[var(--border)] py-3 text-sm [overflow-wrap:anywhere]">
 <div className="flex flex-wrap items-center gap-2"><PersonAvatar name={name} imageUrl={person?.tenantId===tenantId&&person.isActive?person.imageUrl:null} size={24}/><strong>{name}</strong>
 <span>{changed.includes("priority")?"Priorität geändert":actions[row.action]}</span><time className="text-xs text-[var(--muted)]" dateTime={row.createdAt.toISOString()}>{row.createdAt.toLocaleString("de-CH",{timeZone:"Europe/Zurich"})}</time></div>
 {changed.map(k=><p key={k} className="mt-1 pl-8">{fields[k]} · {value(k,before[k])} → <strong>{value(k,after[k])}</strong></p>)}
 {["situationText","alignmentText","description"].some(k=>k in after&&before[k]!==after[k])&&<p className="pl-8">Dokumentation geändert</p>}
 </li>;
 })}</ol></details>;
}
