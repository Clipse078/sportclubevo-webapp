import { RequestQueue } from "./RequestQueue";
import { ConsentHistory } from "./ConsentHistory";
import { canAudit, reviewConsent } from "./consent-review";
import { findHolders } from "./inventory-actions";
import { TemplatePanel } from "./TemplatePanel";
import { Questions } from "./TemplateEditor";
import { answers } from "./templates";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect, notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { PageShell } from "@/components/ui/page";
import { activeAdmin, inventoryContext } from "./access";
import { available, type RequestState } from "./workflows";
import { type Inventory } from "./inventory";
import { articleLabel, reviewChoice, decideRequest, visibleTo, type Application } from "./requests";

type Row = {id:string; revision:number; body:Application; action:string; changed:Date;actor:string};
type Article = {id:string;revision:number;body:Inventory};
const path="/dashboard/formulare-freigaben";
const states = {draft:"Entwurf",submitted:"Eingereicht",returned:"Zur Ergänzung",approved:"Genehmigt",rejected:"Abgelehnt",withdrawn:"Zurückgezogen"};
const notices:Record<string,string>={
  assigned:"Formular zugewiesen. Der Entwurf ist nur für die zuständige Person sichtbar.",
  template:"Bitte eindeutige Feldnamen, Pflichtfelder und Auswahloptionen prüfen.",
  invalid:"Bitte Pflichtfelder und Zuständigkeit prüfen.",stale:"Antrag oder Bestand inzwischen geändert. Bitte erneut prüfen.",
  stock:"Artikel, Team, verfügbare Menge oder Rückgabefrist prüfen. Es wurde nichts gebucht.",
  decision:"Unabhängige Freigabeperson und Begründung prüfen."
};

class Collision extends Error {}
async function save(tenant:string,actor:string,id:string,rev:number,data:FormData) {
  "use server";
  const {t,user,today,teams}=await inventoryContext();
  if(t!==tenant||actor!==user||typeof id!=="string"||!/^[\w-]{1,110}$/.test(id)||!Number.isSafeInteger(rev)||rev<0) notFound();
  const value=(k:string)=>String(data.get(k)??"").trim();
  let action=value("action");
  const fail=(code:string):never=>redirect(path+"?notice="+code+(rev?"&item="+encodeURIComponent(id):"")+"#desk");
  if(action==="review"){
    try{action=reviewChoice(data)}catch{return fail("decision")}
  }else if(!["edit","withdrawn","submitted"].includes(action))return fail("decision");
  const [old]=await prisma.$queryRaw<Row[]>`
    SELECT * FROM (SELECT body,revision FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND id=${id}
      ORDER BY revision DESC LIMIT 1) latest
    WHERE body->>'owner'=${user} OR (body->>'reviewer'=${user} AND body->>'state'<>'draft')`;
  if((old?.revision??0)!==rev)return fail("stale");
  let b:Application=old?.body??{title:"",category:"",note:"",owner:user,reviewer:"",state:"draft",reason:""};
  let label="";
  let issue:{article:Article;issued:Inventory}|undefined;
  if(action==="edit"){
    if(b.owner!==user || !["draft","returned"].includes(b.state))notFound();
    b.title=value("title");b.category=value("category");b.note=value("note");b.reviewer=value("reviewer");
    if(b.sheet){
      try {b.sheet=answers(b.sheet.template,data)}catch{return fail("template")}
    }
    if(!b.title||b.title.length>100||(!b.sheet&&!b.note)||b.note.length>1600||b.category.length>70)return fail("invalid");
    if(b.reviewer && (b.reviewer===user || !await prisma.user.findFirst({where:{...activeAdmin(t),id:b.reviewer},select:{id:true}})))return fail("invalid");
    if(b.material && !teams)return fail("stock");
    delete b.material;
    if(value("article") || value("team") || value("quantity") || value("due")){
      if(!teams || !/^\d{1,7}$/.test(value("quantity")) || Number(value("quantity"))<1)return fail("stock");
      const team=await prisma.team.findFirst({where:{tenantId:t,id:value("team"),isActive:true},select:{id:true,name:true}});
      const [item]=await prisma.$queryRaw<Article[]>`SELECT id,revision,body FROM "ClubOperation"
        WHERE tenant=${t} AND kind='stock' AND id=${value("article")} ORDER BY revision DESC LIMIT 1`;
      const due=value("due");
      if(!team||!item||item.body.archived||!/^\d{4}-\d{2}-\d{2}$/.test(due)||due<today||
        !Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due)return fail("stock");
      b.material={article:item.id,title:articleLabel(item.body),team:team.id,teamName:team.name,quantity:Number(value("quantity")),due};
    }
    if(old && b.state==="returned"){b.state="draft";b.reason="";}
    label=old?"Entwurf geändert":"Entwurf erstellt";
  }else{
    if(!old || !visibleTo(b,user))notFound();
    const reason=value("reason");
    if(b.sheet && action==="submitted")b.sheet.acknowledged=data.get("acknowledge")==="yes";
    if(reason.length>500)return fail("invalid");
    if(action==="submitted"&&!await prisma.user.findFirst({where:{...activeAdmin(t),id:b.reviewer},select:{id:true}}))return fail("decision");
    let article:Article|undefined;
    if(b.material && action==="approved"){
      if(!teams || b.reviewer!==user || b.state!=="submitted")notFound();
      const m=b.material;
      if(!await prisma.team.findFirst({where:{tenantId:t,id:m.team,name:m.teamName,isActive:true},select:{id:true}}))return fail("stock");
      [article]=await prisma.$queryRaw<Article[]>`SELECT id,revision,body FROM "ClubOperation"
        WHERE tenant=${t} AND kind='stock' AND id=${m.article} ORDER BY revision DESC LIMIT 1`;
    }
    try{
      const result=decideRequest(b,user,action as RequestState,reason,today,article?.body);
      if(result.issued && article)issue={article,issued:result.issued};
      b=result.request;
    }catch{return fail(action==="approved"&&b.material?"stock":"decision")}
    label=states[b.state];
  }
  try {
    await prisma.$transaction(async tx=>{
      const saved=await tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
        VALUES(${t},${id},'request',${rev+1},${JSON.stringify(b)}::jsonb,${user},${label}) ON CONFLICT DO NOTHING`;
      if(!saved)throw new Collision();
      if(issue && b.material){
        const movement="Ausgabe · "+b.material.quantity+" · bis "+b.material.due+" · Antrag "+id.slice(-8);
        const booked=await tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
          VALUES(${t},${issue.article.id},'stock',${issue.article.revision+1},${JSON.stringify(issue.issued)}::jsonb,${user},${movement}) ON CONFLICT DO NOTHING`;
        if(!booked)throw new Collision();
      }
    });
  }catch(error){
    if(error instanceof Collision)return fail("stale");
    throw error;
  }
  if(issue)revalidatePath("/vereinsleitung/material");
  revalidatePath(path);
  redirect(path+"?item="+id+"#desk");
}

const input="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-white px-3 text-base";
const button="fca-button-secondary min-h-11";
const primary="fca-button-primary min-h-11";
const panel="space-y-4 rounded-2xl border border-[var(--border)] bg-white p-4 sm:p-5";

export default async function Operations({notice,q="",item="",inbox=false,expanded=false}:{kind:"request";notice?:string;q?:string;item?:string;inbox?:boolean;expanded?:boolean}){
  const {t,user,teams:canIssue,people:canLookup,today}=await inventoryContext();
  const [rows,people,articles,teams,audit]=await Promise.all([
    prisma.$queryRaw<Row[]>`
      SELECT * FROM (SELECT DISTINCT ON (id) id,revision,body,changed,actor,action FROM "ClubOperation"
        WHERE tenant=${t} AND kind='request' ORDER BY id,revision DESC) latest
      WHERE body->>'owner'=${user} OR (body->>'reviewer'=${user} AND body->>'state'<>'draft')
      ORDER BY changed DESC`,
    prisma.user.findMany({where:activeAdmin(t),select:{id:true,firstName:true,lastName:true},orderBy:{lastName:"asc"}}),
    canIssue&&(!inbox||item)?prisma.$queryRaw<Article[]>`SELECT DISTINCT ON (id) id,revision,body FROM "ClubOperation"
      WHERE tenant=${t} AND kind='stock' ORDER BY id,revision DESC`:[],
    canIssue&&(!inbox||item)?prisma.team.findMany({where:{tenantId:t,isActive:true},select:{id:true,name:true},orderBy:{name:"asc"}}):[],
    canLookup&&!item&&!inbox?canAudit(t,user):false
  ]);
  const current=rows.filter(r=>visibleTo(r.body,user));
  const review=current.filter(r=>r.body.reviewer===user&&r.body.state==="submitted");
  const list=inbox?review:current;
  const row=current.find(r=>r.id===item);
  if(item&&!row)notFound();
  const history=row?await prisma.$queryRaw<Row[]>`SELECT revision,action,changed,actor,body FROM "ClubOperation" h
    WHERE tenant=${t} AND kind='request' AND id=${item}
      AND (SELECT max(revision) FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND id=${item})=${row.revision}
      AND (body->>'owner'=${user} OR (body->>'reviewer'=${user} AND body->>'state'<>'draft'))
      ORDER BY revision DESC`:[];
  const b=row?.body;
  const name=(id:string)=>{const p=people.find(p=>p.id===id);return p?p.firstName+" "+p.lastName:"Nicht zugewiesen"};
  const send=save.bind(null,t,user,row?.id??randomUUID(),row?.revision??0);
  const editor=<form action={send} className="grid gap-3 py-4 sm:grid-cols-2">
    <label>Betreff<input className={input} name="title" required maxLength={100} defaultValue={b?.title}/></label>
    <label>Kategorie<input className={input} name="category" maxLength={70} defaultValue={b?.category}/></label>
    {b?.sheet&&<div className="sm:col-span-2"><Questions fields={b.sheet.template.definition.fields} values={b.sheet.answers}/></div>}
    <label className="sm:col-span-2">{b?.sheet?"Ergänzung (optional)":"Antrag"}<textarea className={input} name="note" required={!b?.sheet} rows={3} maxLength={1600} defaultValue={b?.note}/></label>
    <label>Freigabe durch<select className={input} name="reviewer" defaultValue={b?.reviewer}><option value="">Später zuweisen</option>{people.filter(p=>p.id!==user).map(p=><option key={p.id} value={p.id}>{name(p.id)}</option>)}</select></label>
    {people.length<2&&<p>Für die Freigabe ist eine zweite berechtigte Person erforderlich. Du kannst einen Entwurf speichern.</p>}
    {canIssue&&<details className="sm:col-span-2" open={!!b?.material}>
      <summary className="cursor-pointer py-3 font-semibold">Material für ein Team anfordern</summary>
      <p>Bei Freigabe wird das Material direkt als ausgeliehen gebucht.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label>Artikel<select className={input} name="article" defaultValue={b?.material?.article}><option value="">Kein Material</option>
          {articles.filter(a=>!a.body.archived).map(a=><option key={a.id} value={a.id}>{articleLabel(a.body)} ({available(a.body.stock)} verfügbar)</option>)}</select></label>
        <label>Team<select name="team" className={input} defaultValue={b?.material?.team}><option value="">Team wählen</option>
          {teams.map(team=><option key={team.id} value={team.id}>{team.name}</option>)}</select></label>
        <label>Menge<input type="number" min="1" className={input} name="quantity" defaultValue={b?.material?.quantity}/></label>
        <label>Rückgabe bis<input type="date" className={input} min={today} name="due" defaultValue={b?.material?.due}/></label>
      </div>
    </details>}
    <button className={primary+" justify-self-start"} name="action" value="edit">Entwurf speichern</button>
  </form>;
  return <PageShell fullWidth><div id="desk" className="mx-auto max-w-6xl scroll-mt-24 space-y-4 text-sm [overflow-wrap:anywhere]">
    <h1 className="text-3xl font-bold">Formulare & Freigaben</h1>
    {notice&&Object.hasOwn(notices,notice)&&<p role="status" className={notice==="assigned"?"rounded-xl bg-emerald-50 p-3":"rounded-xl bg-amber-50 p-3"}>{notices[notice]}</p>}
    <div className="flex flex-wrap gap-2"><a href={path} className={button}>Alle Anträge · {current.length}</a>
      <a href={path+"?inbox=1"} className={button}>Zur Freigabe · {review.length}</a></div>
    {b&&row?<article className={panel}>
      <p>{states[b.state]} · {b.category} · {row.id.slice(-8)}</p><h2 className="text-xl font-semibold">{b.title}</h2>
      {b.sheet&&<section className="space-y-2 rounded-xl bg-slate-50 p-4">
        <strong>{b.sheet.template.definition.title} · Version {b.sheet.template.version}</strong>
        <p className="whitespace-pre-wrap">{b.sheet.template.definition.instructions}</p>
        {b.sheet.answers.length>0&&<dl>{b.sheet.template.definition.fields.map((field,i)=><div className="border-t py-2" key={i}>
          <dt className="font-semibold">{field.label}</dt>
          <dd>{field.type==="check"?(b.sheet?.answers[i]==="yes"?"Bestätigt":"Nicht bestätigt"):b.sheet?.answers[i]||"–"}</dd>
        </div>)}</dl>}
        {b.sheet.acknowledged&&<p>Angaben bei Einreichung bestätigt · keine E-Signatur</p>}
      </section>}
      <p className="whitespace-pre-wrap">{b.note}</p>
      <p>Von {name(b.owner)} · Freigabe durch {name(b.reviewer)}</p>
      {b.material&&<p className="rounded-xl bg-slate-50 p-3">{b.material.quantity} × {b.material.title} · {canIssue?b.material.teamName:"Team"} · bis {b.material.due}</p>}
      {b.reason&&<p>{b.reason}</p>}
      {b.owner===user&&["draft","returned"].includes(b.state)&&<details open={!!b.sheet&&!b.sheet.answers.length}><summary className="cursor-pointer py-3 font-semibold">Entwurf bearbeiten</summary>{editor}</details>}
      <form action={send} className="flex flex-wrap gap-2">
        {b.sheet&&b.owner===user&&["draft","returned"].includes(b.state)&&<label className="flex min-h-11 w-full items-center gap-2"><input name="acknowledge" value="yes" type="checkbox" required/>Ich bestätige meine Angaben für diese Version.</label>}
        {b.owner===user&&["draft","returned"].includes(b.state)&&<button disabled={!b.reviewer||!!(b.sheet&&!b.sheet.answers.length)} name="action" value="submitted" className={primary}>{b.reviewer?"Einreichen":"Zuerst Freigabeperson wählen"}</button>}
        {b.owner===user&&["returned","submitted"].includes(b.state)&&<button name="action" value="withdrawn" formNoValidate className={button}>Zurückziehen</button>}
        {b.reviewer===user&&b.state==="submitted"&&<>
          <fieldset className="min-w-0 w-full space-y-3 rounded-xl bg-slate-50 p-4">
            <legend className="font-semibold">Entscheidung</legend>
            <div className="flex flex-wrap gap-x-5">
              <label className="flex min-h-11 items-center gap-2"><input type="radio" required name="decision" value="approved" disabled={!!b.material&&!canIssue}/>{b.material?"Genehmigen und ausgeben":"Genehmigen"}</label>
              <label className="flex min-h-11 items-center gap-2"><input type="radio" required name="decision" value="returned"/>Ergänzung anfordern</label>
              <label className="flex min-h-11 items-center gap-2"><input type="radio" required name="decision" value="rejected"/>Ablehnen</label>
            </div>
            {b.material&&<p>{canIssue?"Bei Genehmigung wird die Ausleihe sofort gebucht.":"Zur Ausgabe fehlt die Teamberechtigung."}</p>}
            <label className="block">Begründung<textarea required name="reason" maxLength={500} rows={2} className={input}/></label>
            <button className={primary} name="action" value="review">Entscheidung bestätigen</button>
          </fieldset>
        </>}
      </form>
      <details><summary className="cursor-pointer py-3">Verlauf · {history.length}</summary>
        {history.map(h=><p key={h.revision} className="py-1">{h.changed.toLocaleString("de-CH",{timeZone:"UTC"})} UTC · {name(h.actor)} · {h.action} {h.body.reason}</p>)}</details>
    </article>:<>
      {!inbox&&await TemplatePanel({t,user,people,expanded})}
      {audit&&<ConsentHistory lookup={findHolders.bind(null,t,user)} review={reviewConsent.bind(null,t,user)}/>}
      {!inbox&&<details className={panel}><summary className="cursor-pointer font-semibold">+ Antrag erstellen</summary>{editor}</details>}
      <RequestQueue inbox={inbox} initial={q.slice(0,100)} rows={list.map(r=>({
        id:r.id,title:r.body.title,category:r.body.category,state:r.body.state,material:Boolean(r.body.material),
        changed:r.changed.toLocaleString("de-CH",{timeZone:"UTC",dateStyle:"medium",timeStyle:"short"})+" UTC"
      }))}/>
    </>}
  </div></PageShell>;
}
