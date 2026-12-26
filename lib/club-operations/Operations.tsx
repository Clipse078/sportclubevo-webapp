import {reviewerLabels} from "../reviewer-labels";
import { requestNotices as notices, operationFailure } from "./operation-feedback";
import { OperationForm } from "./OperationForm";
import { MaterialFields } from "./MaterialFields";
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
import type { RequestState } from "./workflows";
import { type Inventory } from "./inventory";
import { inventoryHandoff, changedFields, changeDraftArchive, articleLabel, issuePreview, reviewChoice, decideRequest, visibleTo, type Application } from "./requests";

type Row = {id:string; revision:number; body:Application; action:string; changed:Date;actor:string};
type Article = {id:string;revision:number;body:Inventory};
const path="/dashboard/formulare-freigaben";
const dayLabel=(iso:string)=>/^\d{4}-\d{2}-\d{2}$/.test(iso)?iso.split("-").reverse().join("."):iso;
const states = {draft:"Entwurf",submitted:"Eingereicht",returned:"Zur Ergänzung",approved:"Genehmigt",rejected:"Abgelehnt",withdrawn:"Zurückgezogen"};


class Collision extends Error {}
async function save(tenant:string,actor:string,id:string,rev:number,data:FormData) {
  "use server";
  const {t,user,today,teams}=await inventoryContext("forms");
  if(t!==tenant||actor!==user||typeof id!=="string"||!/^[\w-]{1,110}$/.test(id)||!Number.isSafeInteger(rev)||rev<0) notFound();
  const value=(k:string)=>String(data.get(k)??"").trim();
  let action=value("action");
  const fail=(code:keyof typeof notices)=>operationFailure(data,notices,code,path+"?notice="+code+(rev?"&item="+encodeURIComponent(id):"")+"#desk");
  for(const key of ["action","title","category","note","reviewer","reason","acknowledge","article","team","quantity","due"]){
    const entries=data.getAll(key);
    if(entries.length>1 || entries.some(v=>typeof v!=="string" || v.includes("\0")))return fail("invalid");
  }
  const archiving=action==="park"||action==="resume";
  const direct=action==="send";
  if(action==="review"){
    try{action=reviewChoice(data)}catch{return fail("decision")}
  }else if(!archiving&&!["edit","send","withdrawn","submitted"].includes(action))return fail("decision");
  const [old]=await prisma.$queryRaw<Row[]>`
    SELECT * FROM (SELECT body,revision FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND id=${id}
      ORDER BY revision DESC LIMIT 1) latest
    WHERE body->>'owner'=${user} OR (body->>'reviewer'=${user} AND body->>'state'<>'draft')`;
  if((old?.revision??0)!==rev)return fail("stale");
  let b:Application=old?.body??{title:"",category:"",note:"",owner:user,reviewer:"",state:"draft",reason:""};
  let label="";
  const returned=b.state==="returned";
  let selected:Article|undefined;
  let issue:{article:Article;issued:Inventory}|undefined;
  if(archiving){
    if(!old||b.owner!==user||b.state!=="draft")notFound();
    try{b=changeDraftArchive(b,user,action==="park")}catch{return fail("stale")}
    label=b.archived?"Entwurf archiviert":"Entwurf wiederhergestellt";
  }else if(b.archived)return fail("stale");
  if(action==="edit" || direct){
    if(b.owner!==user || !["draft","returned"].includes(b.state))notFound();
    if(!b.sheet)b.title=value("title");
    b.category=value("category");b.note=value("note");b.reviewer=value("reviewer");
    if(b.assignedReviewer && b.assignedReviewer!==b.reviewer)return fail("decision");
    if(direct && (!b.reviewer || b.reviewer===user))return fail("decision");
    if(b.sheet){
      try {b.sheet=answers(b.sheet.template,data,!direct)}catch{return fail("template")}
    }
    if(!b.title||b.title.length>100||(direct&&!b.sheet&&!b.note)||b.note.length>1600||b.category.length>70)return fail("invalid");
    if(!direct && !b.assignedReviewer && b.reviewer && (b.reviewer===user || !await prisma.user.findFirst({where:{...activeAdmin(t),id:b.reviewer},select:{id:true}})))return fail("invalid");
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
      selected=item;
      b.material={article:item.id,title:articleLabel(item.body),team:team.id,teamName:team.name,quantity:Number(value("quantity")),due};
    }
    if(old && b.state==="returned"){b.state="draft";b.reason="";}
    label=old?"Entwurf geändert":"Entwurf erstellt";
    if(direct)action="submitted";
  }
  if(!archiving&&action!=="edit"){
    if((!old&&!direct) || !visibleTo(b,user))notFound();
    const reason=["withdrawn","submitted"].includes(action)?"":value("reason");
    if(action==="submitted" && (!b.sheet && !b.note.trim()))return fail("invalid");
    if(b.sheet && action==="submitted"){
      if(data.get("acknowledge")!=="yes")return fail("confirmation");
      b.sheet.acknowledged=true;
    }
    if(reason.length>500)return fail("invalid");
    if(action==="submitted"&&!await prisma.user.findFirst({where:{...activeAdmin(t),id:b.reviewer},select:{id:true}}))return fail("decision");
    if(action==="approved" && (b.reviewer!==user || b.state!=="submitted" ||
       !await prisma.user.findFirst({where:{...activeAdmin(t),id:b.owner},select:{id:true}})))return fail("inactive");
    let article=selected;
    if(!article && b.material && (action==="approved" || action==="submitted")){
      if(!teams || (action==="approved" ? b.reviewer!==user || b.state!=="submitted" : b.owner!==user))notFound();
      const m=b.material;
      if(!await prisma.team.findFirst({where:{tenantId:t,id:m.team,name:m.teamName,isActive:true},select:{id:true}}))return fail("stock");
      [article]=await prisma.$queryRaw<Article[]>`SELECT id,revision,body FROM "ClubOperation"
        WHERE tenant=${t} AND kind='stock' AND id=${m.article} ORDER BY revision DESC LIMIT 1`;
    }
    try{
      const result=decideRequest(b,user,action as RequestState,reason,today,article?.body);
      if(result.issued && article)issue={article,issued:result.issued};
      b=result.request;
    }catch{return fail(b.material&&["submitted","approved"].includes(action)?"stock":"decision")}
    label=direct && returned?"Erneut eingereicht":states[b.state];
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

const input="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base";
const button="fca-button-secondary min-h-11";
const primary="fca-button-primary min-h-11";
const panel="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5";

export default async function Operations({notice,q="",item="",inbox=false,expanded=false}:{kind:"request";notice?:string;q?:string;item?:string;inbox?:boolean;expanded?:boolean}){
  const {t,user,teams:canIssue,people:canLookup,today}=await inventoryContext("forms");
  const [rows,people,audit]=await Promise.all([
    prisma.$queryRaw<Row[]>`
      SELECT id,revision,changed,CASE WHEN id=${item} THEN body ELSE
        jsonb_build_object('state',body->>'state','title',body->>'title','category',body->>'category',
          'archived',body->'archived','owner',body->>'owner','reviewer',body->>'reviewer','material',body ? 'material') END AS body
        FROM (SELECT DISTINCT ON (id) id,revision,body,changed FROM "ClubOperation"
        WHERE tenant=${t} AND kind='request' ORDER BY id,revision DESC) latest
      WHERE body->>'owner'=${user} OR (body->>'reviewer'=${user} AND body->>'state'<>'draft')
      ORDER BY changed DESC`,
    prisma.user.findMany({where:activeAdmin(t),select:{id:true,firstName:true,lastName:true},orderBy:{lastName:"asc"}}),
    canLookup&&!item&&!inbox?canAudit(t,user):false
  ]);
  const current=rows.filter(r=>visibleTo(r.body,user));
  const review=current.filter(r=>r.body.reviewer===user&&r.body.state==="submitted");
  const list=inbox?review:current;
  const row=current.find(r=>r.id===item);
  if(item&&!row)notFound();
  const history=row?await prisma.$queryRaw<(Omit<Row,"id"|"body">&{reason:string;prior:Application|null})[]>`SELECT revision,action,changed,actor,
      CASE WHEN body->>'reviewer'=${user} AND body->>'state'='submitted'
        AND revision=(SELECT max(revision) FROM "ClubOperation" WHERE tenant=${t} AND kind='request'
          AND id=${item} AND revision<${row.revision} AND body->>'state'='submitted')
        THEN body END AS prior,body->>'reason' AS reason FROM "ClubOperation" h
    WHERE tenant=${t} AND kind='request' AND id=${item}
      AND (SELECT max(revision) FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND id=${item})=${row.revision}
      AND (body->>'owner'=${user} OR (body->>'reviewer'=${user} AND body->>'state'<>'draft'))
      ORDER BY revision DESC`:[];
  // A new revision can remove the reviewer between the list and history
  // queries. Never render a stale body after that scope check fails.
  if(row&&history[0]?.revision!==row.revision)notFound();
  const b=row?.body;
  const labels=new Map(reviewerLabels(people.map(p=>({
    id:p.id,name:[p.firstName,p.lastName].join(" ")
  }))).map(p=>[p.id,p.name] as const));
  const name=(id:string)=>labels.get(id)??(id?"Nicht mehr berechtigt":"Nicht zugewiesen");
  const awaitingReview=b!==undefined && b.reviewer===user && b.state==="submitted";
  const unavailable=awaitingReview && !labels.has(b.owner);
  const inReview=b?awaitingReview:inbox;
  const changed=b?changedFields(history.find(entry=>entry.prior)?.prior??undefined,b,user):null;
  const send=save.bind(null,t,user,row?.id??randomUUID(),row?.revision??0);
  const ownerDraft=b!==undefined && b.owner===user && !b.archived && (b.state==="draft"||b.state==="returned");
  const editable=ownerDraft&&(!b?.material||canIssue);
  const check=canIssue&&awaitingReview?b.material:undefined;
  const issued=canIssue&&b?.state==="approved"?b.material:undefined;
  const focus=check??issued;
  // Fetch only labels and aggregate counts. Never pass
  // stock notes, borrower keys or individual loans to the forms workspace.
  const [articles,teams]=canIssue && (editable||(!item&&!inbox)||focus)?await Promise.all([
    prisma.$queryRaw<{id:string;title:string;variant?:string;location:string;free:number;held:number|null}[]>`
      SELECT id,body->>'title' AS title,body->>'variant' AS variant,body->>'location' AS location,
        CASE WHEN ${Boolean(issued)} THEN COALESCE((body#>'{stock,loans}'->>(${"team:"+(issued?.team??"")}::text))::float8,0) END AS held,
        ((body#>>'{stock,total}')::numeric-(body#>>'{stock,repair}')::numeric-
        COALESCE((SELECT SUM(value::numeric) FROM jsonb_each_text(body#>'{stock,loans}')),0))::float8 AS free
      FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
        WHERE tenant=${t} AND kind='stock' AND (${!focus} OR id=${focus?.article??""})
        ORDER BY id,revision DESC) latest
      WHERE COALESCE((body->>'archived')::boolean,false)=false ORDER BY title,variant,location,id`,
    prisma.team.findMany({where:{tenantId:t,isActive:true,...(focus?{id:focus.team}:{})},select:{id:true,name:true},orderBy:{name:"asc"}}),
  ]):[[],[]];
  const offers=articles.filter(a=>Number.isSafeInteger(a.free)&&a.free>=0)
    .map(a=>({id:a.id,name:articleLabel(a),free:a.free}));
  const preview=check?issuePreview(check,today,offers[0],teams[0]):undefined;
  const handoff=issued?inventoryHandoff(issued,articles[0],teams[0]):null;
  const reviewers=people.filter(p=>p.id!==user && (!b?.assignedReviewer || b.assignedReviewer===p.id));
  const editor=<OperationForm key={JSON.stringify([t,user,row?.id,row?.revision])} action={send} className="grid gap-3 py-4 sm:grid-cols-2">
    {b?.sheet?<input type="hidden" name="title" value={b.title}/>:<label>Betreff<input className={input} name="title" required maxLength={100} defaultValue={b?.title}/></label>}
    <label className={b?.sheet?"sm:col-span-2":undefined}>Kategorie<input className={input} name="category" maxLength={70} defaultValue={b?.category}/></label>
    {b?.sheet&&<div className="sm:col-span-2"><Questions fields={b.sheet.template.definition.fields} values={b.sheet.answers}/></div>}
    <label className="sm:col-span-2">{b?.sheet?"Ergänzung (optional)":"Antrag"}<textarea className={input} name="note" required={!b?.sheet} rows={3} maxLength={1600} defaultValue={b?.note}/></label>
    <label className="min-w-0 sm:col-span-2">Freigabe durch<select required className={input} name="reviewer" defaultValue={b?.reviewer||""}>
      {!b?.assignedReviewer&&<option value="">Person wählen</option>}{reviewers.map(p=><option key={p.id} value={p.id}>{name(p.id)}</option>)}
    </select></label>
    {b?.assignedReviewer&&!reviewers.length&&<input type="hidden" name="reviewer" value={b.assignedReviewer}/>}
    {!reviewers.length&&<p>Für die Freigabe fehlt eine berechtigte zweite Person.</p>}
    {canIssue&&<MaterialFields today={today} teams={teams}
      articles={offers}
      initial={b?.material?{article:b.material.article,team:b.material.team,quantity:b.material.quantity,due:b.material.due}:undefined}/>}
    {b?.sheet&&reviewers.length>0&&<label className="flex min-h-11 items-center gap-3 sm:col-span-2">
      <input name="acknowledge" value="yes" type="checkbox" required/>Ich bestätige meine Angaben für Version {b.sheet.template.version}. Keine E-Signatur.</label>}
    <div className="flex flex-wrap gap-2 sm:col-span-2">
      <button className={reviewers.length?button:primary} name="action" value="edit" formNoValidate>Entwurf speichern</button>
      {reviewers.length>0&&<button name="action" className={primary} value="send">{b?.state==="returned"?"Erneut einreichen":"Einreichen"}</button>}
    </div>
  </OperationForm>;
  return <PageShell fullWidth><div id="desk" className="mx-auto max-w-6xl scroll-mt-24 space-y-4 text-sm [overflow-wrap:anywhere]">
    <h1 className="text-3xl font-bold">Formulare & Freigaben</h1>
    {notice&&Object.hasOwn(notices,notice)&&<p role="status" className={(notice==="assigned"||notice==="batch")?"rounded-xl bg-emerald-50 p-3 text-emerald-950":"rounded-xl bg-amber-50 p-3 text-amber-950"}>{notices[notice as keyof typeof notices]}</p>}
    <nav aria-label="Formulare" className="flex flex-wrap gap-x-5 border-b border-[var(--border)]">
      {([["Anträge",path,current.filter(r=>!r.body.archived).length,!inReview],["Zur Freigabe",path+"?inbox=1",review.length,inReview]] as const)
        .map(([label,href,count,active])=><a key={href} href={href} aria-current={active?"page":undefined}
            className={"inline-flex min-h-11 items-center gap-2 border-b-2 font-semibold "+(active?
              "border-current text-[color:var(--sce-primary)]":"border-transparent text-[color:var(--text-2)]")}>
            {label}<span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-xs tabular-nums">{count}</span>
          </a>)}
    </nav>
    {b&&row?<article className={panel}>
      <header className="space-y-1">
        <p className="text-xs text-[color:var(--text-2)]">{[b.archived?"Archivierter Entwurf":states[b.state],b.category,row.id.slice(-8)].filter(Boolean).join(" · ")}</p>
        <h2 className="text-xl font-semibold">{b.title}</h2>
      </header>
      {changed&&<p className="rounded-xl bg-[var(--surface-2)] p-3">
        <strong>Erneut eingereicht</strong> · {changed.length?"Geändert seit der letzten Einreichung · "+changed.join(", "):"Angaben unverändert"}
      </p>}
      {b.sheet&&<section className="space-y-2 rounded-xl bg-[var(--surface-2)] p-4">
        <strong>{b.sheet.template.definition.title!==b.title&&b.sheet.template.definition.title+" · "}Version {b.sheet.template.version}</strong>
        <p className="whitespace-pre-wrap">{b.sheet.template.definition.instructions}</p>
        {!editable&&b.sheet.answers.length>0&&<dl className="grid gap-x-5 md:grid-cols-2">{b.sheet.template.definition.fields.map((field,i)=><div className="min-w-0 border-t border-[var(--border)] py-2" key={i}>
          <dt className="font-semibold">{field.label}</dt>
          <dd className="whitespace-pre-wrap">{field.type==="date"?dayLabel(b.sheet?.answers[i]||"–"):field.type==="check"?(b.sheet?.answers[i]==="yes"?"Bestätigt":"Nicht bestätigt"):b.sheet?.answers[i]||"–"}</dd>
        </div>)}</dl>}
        {!editable&&b.sheet.acknowledged&&<p>Angaben bei Einreichung bestätigt · keine E-Signatur</p>}
      </section>}
      {!editable&&<>{b.note&&<p className="whitespace-pre-wrap">{b.note}</p>}
      <p>Von {name(b.owner)} · Freigabe durch {name(b.reviewer)}</p>
      {b.material&&<p className="rounded-xl bg-[var(--surface-2)] p-3">{b.material.quantity} × {b.material.title} · {canIssue?b.material.teamName:"Team"} · bis <time className="whitespace-nowrap" dateTime={b.material.due}>{dayLabel(b.material.due)}</time></p>}</>}
      {handoff&&<div className="flex flex-wrap items-center justify-between gap-3">
        <p>Beim Team · <strong>{handoff.held} Stück</strong> <span className="text-[color:var(--text-2)]">aus allen Ausgaben dieses Artikels</span></p>
        <a className={button} href={handoff.href}>Zum Artikel</a>
      </div>}
      {b.reason&&<p className="rounded-xl bg-[var(--surface-2)] p-3"><strong>{b.state==="returned"?"Bitte ergänzen":"Begründung"}</strong> · {b.reason}</p>}
      {ownerDraft&&!editable&&<p role="status" className="rounded-xl bg-amber-50 p-3 text-amber-950">Für Änderungen am Materialantrag fehlt die Berechtigung für Material und Teams.</p>}
      {editable&&editor}
      <OperationForm key={JSON.stringify([t,user,row.id,row.revision])} action={send} className="flex flex-wrap gap-2">
        {b.owner===user&&b.state==="draft"&&(b.archived?
          <button name="action" value="resume" className={button}>Entwurf wiederherstellen</button>:
          <details><summary className="cursor-pointer py-3">Entwurf archivieren</summary>
            <p className="mb-2">Die gespeicherte Version bleibt privat. Ungespeicherte Eingaben werden verworfen.</p>
            <button name="action" value="park" className={button}>Ins Archiv verschieben</button>
          </details>)}
        {b.owner===user&&["returned","submitted"].includes(b.state)&&<button name="action" value="withdrawn" formNoValidate className={button}>Zurückziehen</button>}
        {b.reviewer===user&&b.state==="submitted"&&<>
          <fieldset className="min-w-0 w-full space-y-3 rounded-xl bg-[var(--surface-2)] p-4">
            <legend className="font-semibold">Entscheidung</legend>
            {unavailable&&<p role="status" className="text-[color:var(--sce-warning)]">{notices.inactive}</p>}
            <div className="flex flex-wrap gap-x-5">
              <label className="flex min-h-11 items-center gap-2"><input type="radio" required name="decision" value="approved" disabled={unavailable|| (!!b.material&&!preview?.ready)}/>{b.material?"Genehmigen und ausgeben":"Genehmigen"}</label>
              <label className="flex min-h-11 items-center gap-2"><input type="radio" required name="decision" value="returned"/>Ergänzung anfordern</label>
              <label className="flex min-h-11 items-center gap-2"><input type="radio" required name="decision" value="rejected"/>Ablehnen</label>
            </div>
            {b.material&&<p role="status" className={preview?.ready?"text-[color:var(--sce-success)]":"text-[color:var(--sce-warning)]"}>
              {preview?.message??"Zur Ausgabe fehlt die Berechtigung für Material und Teams."}
              {!unavailable&&preview?.ready&&" Bei Genehmigung wird der Bestand erneut geprüft und die Ausleihe sofort gebucht."}
            </p>}
            <label className="block">Begründung<textarea required name="reason" maxLength={500} rows={2} className={input}/></label>
            <button className={primary} name="action" value="review">Entscheidung bestätigen</button>
          </fieldset>
        </>}
      </OperationForm>
      <details><summary className="cursor-pointer py-3">Verlauf · {history.length}</summary>
        <ol>{history.map(h=><li key={h.revision} className="border-t border-[var(--border)] py-2">
          <strong>{h.action}</strong> · {name(h.actor)}
          <time dateTime={h.changed.toISOString()} className="block text-xs tabular-nums text-[color:var(--text-2)]">{h.changed.toLocaleString("de-CH",{timeZone:"UTC"})} UTC</time>
          {h.reason&&<p className="mt-1 whitespace-pre-wrap">{h.reason}</p>}
        </li>)}</ol></details>
    </article>:<>
      {!inbox&&await TemplatePanel({t,user,people,expanded})}
      {audit&&<ConsentHistory lookup={findHolders.bind(null,t,user)} review={reviewConsent.bind(null,t,user)}/>}
      {!inbox&&<details className={panel}><summary className="cursor-pointer font-semibold">+ Antrag erstellen</summary>{editor}</details>}
      <RequestQueue key={JSON.stringify([t,user,inbox])} inbox={inbox} initial={q.slice(0,100)} rows={list.map(r=>({
        id:r.id,title:r.body.title,category:r.body.category,state:r.body.state,material:Boolean(r.body.material),
        archived:r.body.archived===true,mine:r.body.owner===user,
        changed:r.changed.toLocaleString("de-CH",{timeZone:"UTC",dateStyle:"medium",timeStyle:"short"})+" UTC"
      }))}/>
    </>}
  </div></PageShell>;
}
