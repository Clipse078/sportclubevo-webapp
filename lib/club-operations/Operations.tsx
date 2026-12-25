import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect, notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { PageShell } from "@/components/ui/page";
import { available, move, decide, type Stock, type Movement, type RequestState } from "./workflows";

type Kind = "stock" | "request";
type Data = { title:string; category:string; note:string; owner:string; reviewer:string; state:RequestState;
 stock:Stock; location:string; minimum:number; archived:boolean; reason:string; detail:string };
type Row = {id:string; revision:number; body:Data; action:string; changed:Date};
const paths={stock:"/vereinsleitung/material",request:"/dashboard/formulare-freigaben"};
const moves = {receive:"Zugang",issue:"Ausgabe",return:"Rückgabe",damage:"Defekt",repair:"Repariert",loss:"Verlust"};
const states = {draft:"Entwurf",submitted:"Eingereicht",returned:"Zur Ergänzung",approved:"Genehmigt",rejected:"Abgelehnt",withdrawn:"Zurückgezogen"};
async function context(){
 const tenant=await getActiveTenant();
 if(!tenant) notFound();
 const session=await requireAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS,tenant.id);
 if(session.user.isImpersonating || session.user.activeTenantId!==tenant.id) notFound();
 return {t:tenant.id,user:session.user.id};
}
async function save(kind:Kind,tenant:string,actor:string,id:string,rev:number,data:FormData){
 "use server";
 const {t,user}=await context();
 if(t!==tenant||actor!==user||!(kind==="stock"||kind==="request")) notFound();
 const value=(k:string)=>String(data.get(k)??"").trim();
 const action=value("action");
 const fail=(code:string):never=>redirect(paths[kind]+"?notice="+code+"#desk");
 const num=(key:string)=>{
   const n=value(key);
   if(!/^\d{1,7}$/.test(n))return fail("invalid");
   return Number(n);
 };
 const [old]=await prisma.$queryRaw<Row[]>`select body,revision from "ClubOperation" where tenant=${t} and kind=${kind} and id=${id} order by revision desc limit 1`;
 if((old?.revision??0)!==rev) return fail("stale");
 const b:Data=old?.body??{title:"",category:"",note:"",owner:user,reviewer:"",state:"draft",stock:{total:0,repair:0,loans:{}},location:"",minimum:0,archived:false,reason:"",detail:""};
 b.detail="";
 let label="";
 if(action==="edit"){
   if(b.archived || (kind==="request" && (b.owner!==user || !["draft","returned"].includes(b.state)))) notFound();
   b.title=value("title"); b.category=value("category"); b.note=value("note");
   if(!b.title||b.title.length>100||b.category.length>70||b.note.length>1600)return fail("invalid");
   if(kind==="stock"){
     b.location=value("location"); b.minimum=num("minimum");
     if(b.location.length>100)return fail("invalid");
     if(!old)b.stock.total=num("total");
   }else{
     b.reviewer=value("reviewer");
     if(b.reviewer && (b.reviewer===user || !await prisma.user.findFirst({where:{tenantId:t,id:b.reviewer,isActive:true,userRoles:{some:{tenantId:t,orgUnitId:null,role:{rolePermissions:{some:{permission:{key:"users.manage_memberships"}}}}}}},select:{id:true}})))return fail("invalid");
   }
   label=old?"Geändert":"Erstellt";
 }else if(!old) return fail("invalid");
 else if(kind==="stock"){
   if(action==="archive"||action==="restore"){
     if(Object.keys(b.stock.loans).length||b.stock.repair)return fail("stock");
     b.archived=action==="archive";label=b.archived?"Archiviert":"Wiederhergestellt";
   }else{
     if(b.archived||!Object.prototype.hasOwnProperty.call(moves,action))return fail("invalid");
     const holder=value("holder"),qty=num("quantity");
     if(action==="issue" && (!holder.startsWith("team:") || !await prisma.team.findFirst({where:{tenantId:t,id:holder.slice(5),isActive:true},select:{id:true}})))return fail("invalid");
     try{ b.stock=move(b.stock,action as Movement,qty,holder); }catch{return fail("stock")}
     label=moves[action as Movement]+" · "+qty;
     if(action==="issue"||action==="return") b.detail=holder;
   }
 }else{
   b.reason=value("reason");
   if(b.reason.length>500)return fail("invalid");
   try{b.state=decide(b,user,action as RequestState,b.reason)}catch{return fail("decision")}
   label=states[b.state];
 }
 const ok=await prisma.$executeRaw`insert into "ClubOperation"(tenant,id,kind,revision,body,actor,action) values(${t},${id},${kind},${rev+1},${JSON.stringify(b)}::jsonb,${user},${label}) on conflict do nothing`;
 if(!ok)return fail("stale");
 revalidatePath(paths[kind]);redirect(paths[kind]+"#item-"+id);
}

const notices:Record<string,string>={invalid:"Bitte Eingaben und Zuständigkeit prüfen.",stock:"Menge oder offene Ausgaben prüfen.",stale:"Eintrag wurde inzwischen geändert. Bitte erneut prüfen.",decision:"Freigabeperson und Begründung prüfen."};
export default async function Operations({kind,notice,q=""}:{kind:Kind;notice?:string;q?:string}){
 const {t,user}=await context(), stock=kind==="stock";
 const [rows,teams,people]=await Promise.all([
   prisma.$queryRaw<Row[]>`select id,revision,body,changed,action from "ClubOperation" where tenant=${t} and kind=${kind} order by changed desc,revision desc`,
   stock?prisma.team.findMany({where:{tenantId:t},select:{id:true,name:true,isActive:true},orderBy:{name:"asc"}}):[],
   stock?[]:prisma.user.findMany({where:{tenantId:t,isActive:true,userRoles:{some:{tenantId:t,orgUnitId:null,role:{rolePermissions:{some:{permission:{key:"users.manage_memberships"}}}}}}},select:{id:true,firstName:true,lastName:true}})
 ]);
 const history=new Map<string,Row[]>();
 for(const row of rows){
   if(!stock && user!==row.body.owner && (user!==row.body.reviewer || row.body.state==="draft"))continue;
   const group=history.get(row.id)??[];group.push(row);history.set(row.id,group);
 }
 const current=Array.from(history.values()).map(group=>group[0]).filter(({body:b})=>[b.title,b.category,b.location].join(" ").toLowerCase().includes(q.toLowerCase()));
 const teamName=(key:string)=>teams.find(x=>"team:"+x.id===key)?.name??"Ehemaliges Team";
 const input="mt-1 block min-h-11 w-full rounded-xl border border-[var(--border)] bg-white px-3 text-sm";
 const button="fca-button-secondary min-h-11";
 function editor(row?:Row){
   const b=row?.body;
   return <form action={save.bind(null,kind,t,user,row?.id??randomUUID(),row?.revision??0)} className="grid gap-3 py-4 sm:grid-cols-2">
    <label>{stock?"Artikel":"Betreff"}<input className={input} name="title" required maxLength={100} defaultValue={b?.title}/></label>
    <label>Kategorie<input className={input} name="category" maxLength={70} defaultValue={b?.category}/></label>
    {stock?<><label>Standort<input className={input} name="location" defaultValue={b?.location}/></label>
    <label>Mindestbestand<input className={input} type="number" min="0" name="minimum" defaultValue={b?.minimum??0} required/></label>
    {!row&&<label>Anfangsbestand<input className={input} type="number" min="0" name="total" required/></label>}</>:
    <label>Freigabe durch<select className={input} name="reviewer" defaultValue={b?.reviewer}><option value="">Später zuweisen</option>{people.filter(p=>p.id!==user).map(p=><option key={p.id} value={p.id}>{p.firstName} {p.lastName}</option>)}</select></label>}
    <label className="sm:col-span-2">{stock?"Notiz":"Antrag"}<textarea className={input} name="note" required={!stock} maxLength={1600} defaultValue={b?.note}/></label>
    <button className="fca-button-primary justify-self-start" name="action" value="edit">{stock?"Speichern":"Entwurf speichern"}</button>
   </form>;
 }
 return <PageShell fullWidth><div id="desk" className="mx-auto max-w-6xl space-y-4 text-sm">
   <h1 className="text-3xl font-bold">{stock?"Material & Inventar":"Formulare & Freigaben"}</h1>
   {notice&&notices[notice]&&<p role="alert" className="rounded-xl bg-amber-50 p-3">{notices[notice]}</p>}
   <details className="rounded-2xl border border-[var(--border)] p-4"><summary className="cursor-pointer font-semibold text-[var(--sce-accent)]">{stock?"+ Artikel erfassen":"+ Antrag erstellen"}</summary>{editor()}</details>
   <form className="flex items-end gap-2"><input name="q" aria-label="Suche" className={input} defaultValue={q} placeholder={stock?"Artikel, Kategorie oder Standort":"Betreff oder Kategorie"}/><button className={button}>Suchen</button></form>
   {!current.length&&<p className="py-8 text-center">{q?"Keine Treffer":stock?"Noch keine Artikel erfasst.":"Keine eigenen oder zugewiesenen Anträge."}</p>}
   {current.map(row=>{
     const {id,body:b}=row,send=save.bind(null,kind,t,user,id,row.revision);
     const canEdit=!b.archived&&(stock||b.owner===user&&["draft","returned"].includes(b.state));
     return <details key={id} id={"item-"+id} className="scroll-mt-24 rounded-2xl border border-[var(--border)] p-4">
       <summary className="cursor-pointer"><strong>{b.title}</strong> · {b.category} {b.location}
       <span className="ml-2 inline-block rounded-lg bg-[var(--surface-2)] px-2 py-1">{stock?b.archived?"Archiv":available(b.stock)+" / "+b.stock.total+" verfügbar"+(available(b.stock)<=b.minimum?" · Nachbestellen":""):states[b.state]}</span></summary>
       <div className="mt-4 space-y-3 border-t pt-3">
       <p className="whitespace-pre-wrap break-words">{b.note}</p>{b.reason&&<p>{b.reason}</p>}
       {canEdit&&<details><summary className="cursor-pointer font-semibold">Bearbeiten</summary>{editor(row)}</details>}
       {stock?<><p>In Reparatur · {b.stock.repair}</p>
       {Object.entries(b.stock.loans).map(([k,n])=><p key={k}>{teamName(k)} · {n} ausgegeben</p>)}
       {!b.archived&&<form action={send} className="grid items-end gap-2 sm:grid-cols-4">
       <label>Bewegung<select name="action" className={input}>{Object.entries(moves).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
       <label>Menge<input className={input} name="quantity" type="number" min="1" required/></label>
       <label>Ausgabe / Rückgabe<select name="holder" className={input}><option value="">Team wählen</option>{teams.filter(x=>x.isActive||b.stock.loans["team:"+x.id]).map(x=><option key={x.id} value={"team:"+x.id}>{x.name}</option>)}</select></label>
       <button className="fca-button-primary">Buchen</button></form>}
       <form action={send}><button className={button} name="action" value={b.archived?"restore":"archive"}>{b.archived?"Wiederherstellen":"Archivieren"}</button></form></>:
       <form action={send} className="flex flex-wrap gap-2">
         {canEdit&&<button disabled={!b.reviewer} name="action" value="submitted" className="fca-button-primary">{b.reviewer?"Einreichen":"Zuerst Freigabeperson wählen"}</button>}
         {b.owner===user&&["returned","submitted"].includes(b.state)&&<button name="action" value="withdrawn" className={button}>Zurückziehen</button>}
         {b.reviewer===user&&b.state==="submitted"&&<><input name="reason" className={input} placeholder="Begründung bei Rückfrage oder Ablehnung" aria-label="Begründung"/>
         <button className="fca-button-primary" name="action" value="approved">Genehmigen</button>
         <button className={button} name="action" value="returned">Ergänzung anfordern</button><button className={button} name="action" value="rejected">Ablehnen</button></>}
       </form>}
       <details><summary className="cursor-pointer">Verlauf · {row.revision}</summary>{history.get(id)?.map(h=><p key={h.revision} className="py-1">{h.changed.toLocaleString("de-CH")} · {h.action} {h.body.detail&&teamName(h.body.detail)}</p>)}</details>
       </div></details>;
   })}
 </div></PageShell>;
}