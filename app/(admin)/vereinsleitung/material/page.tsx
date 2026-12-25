import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/ui/page";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "@/lib/club-operations/access";
import { findHolders, saveInventory } from "@/lib/club-operations/inventory-actions";
import { available } from "@/lib/club-operations/workflows";
import { loans, moves, type Inventory } from "@/lib/club-operations/inventory";
import { PersonPicker } from "@/lib/club-operations/PersonPicker";

export const dynamic = "force-dynamic";
type Row={id:string;revision:number;body:Inventory};
const path="/vereinsleitung/material";
const input="block w-full min-h-11 mt-1 rounded-xl border border-slate-300 bg-white px-3 text-base";
const button="fca-button-secondary min-h-11";
const primary="fca-button-primary min-h-11";
const panel="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
const grid="grid gap-4 sm:grid-cols-2";
const notices:Record<string,string>={
  stale:"Bestand inzwischen geändert. Bitte erneut prüfen.",invalid:"Bitte Eingaben prüfen.",
  holder:"Bitte eine berechtigte Person oder ein Team auswählen.",open:"Zuerst Ausleihen und Reparaturen abschliessen.",
  stock:"Menge, Bestand und Rückgabedatum prüfen."
};
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const [ctx,params]=await Promise.all([inventoryContext(),searchParams]);
  const {t,user,today}=ctx;
  const pick=(name:string)=>typeof params[name]==="string"?String(params[name]):"";
  const id=pick("item"),creating=pick("new")==="1"&&!id,notice=pick("notice"),q=pick("q").trim().slice(0,100),filter=pick("filter");
  const rows=await prisma.$queryRaw<Row[]>`
    SELECT DISTINCT ON (id) id,revision,body FROM "ClubOperation"
    WHERE tenant=${t} AND kind='stock' AND (${id}='' OR id=${id})
    ORDER BY id,revision DESC`;
  const row=id?rows[0]:undefined;
  if(id && !row)notFound();
  const b=row?.body;
  const send=saveInventory.bind(null,t,user,row?.id??randomUUID(),row?.revision??0);
  const lookup=findHolders.bind(null,t,user);
  const [teams,history]=await Promise.all([
    ctx.teams&&b?prisma.team.findMany({where:{tenantId:t},select:{id:true,name:true,isActive:true},orderBy:{name:"asc"}}):[],
    b?prisma.$queryRaw<{action:string;revision:number;changed:Date;holder:string;actor:string}[]>`
      SELECT action,revision,changed,body->>'detail' AS holder,actor FROM "ClubOperation"
      WHERE tenant=${t} AND kind='stock' AND id=${id} ORDER BY revision DESC`:[]
  ]);
  const personIds=new Set<string>();
  for(const r of rows) {
    if(r.body.responsible)personIds.add(r.body.responsible.slice(7));
  }
  if(b)for(const key of [...Object.keys(b.stock.loans),...history.map(h=>h.holder)]){
    if(key?.startsWith("person:"))personIds.add(key.slice(7));
  }
  const people=ctx.people&&personIds.size?await prisma.person.findMany({where:{tenantId:t,id:{in:Array.from(personIds)}},select:{id:true,firstName:true,lastName:true}}):[];
  const names=new Map<string,string>();
  for(const p of people)names.set("person:"+p.id,p.firstName+" "+p.lastName);
  for(const team of teams)names.set("team:"+team.id,team.name);
  const who=(key?:string)=>key?names.get(key)||"Nicht verfügbar":"Nicht zugewiesen";
  const overdue=(item:Inventory)=>loans(item).some(l=>l.due && l.due<today);
  const low=(item:Inventory)=>available(item.stock)<=item.minimum;
  const matches=rows.filter(({body:x})=>[x.title,x.variant,x.category,x.location,who(x.responsible)].join(" ").toLowerCase().includes(q.toLowerCase())
    && (filter==="archive"?x.archived:!x.archived)
    && (filter!=="late"||overdue(x)) && (filter!=="low"||low(x)) && (filter!=="repair"||x.stock.repair)
    && (filter!=="out"||Object.keys(x.stock.loans).length))
    .sort((a,b)=>Number(overdue(b.body))-Number(overdue(a.body))||a.body.title.localeCompare(b.body.title,"de"));
  const page=Math.max(1,Math.min(Math.ceil(matches.length/25),Number.parseInt(pick("p"),10)||1));
  const url=(p:number)=>path+"?"+new URLSearchParams({q,filter,p:String(p)});
  const quantity=<label>Menge<input className={input} type="number" name="quantity" min={1} max={9999999} defaultValue={1} required/></label>;
  const due=<label>Rückgabe bis<input className={input} type="date" name="due" min={today} required/></label>;
  const editor=<form action={send} className={grid}>
    <label>Artikel<input className={input} name="title" maxLength={100} required defaultValue={b?.title}/></label>
    <label>Variante / Grösse<input className={input} name="variant" maxLength={60} defaultValue={b?.variant}/></label>
    <label>Kategorie<input name="category" className={input} maxLength={70} defaultValue={b?.category}/></label>
    <label>Standort<input name="location" className={input} maxLength={100} defaultValue={b?.location}/></label>
    <label>Mindestbestand<input name="minimum" type="number" min={0} required defaultValue={b?.minimum??0} className={input}/></label>
    {!b&&<label>Anfangsbestand<input name="total" type="number" min={0} required defaultValue={0} className={input}/></label>}
    {ctx.people&&<PersonPicker staff lookup={lookup}/>}
    <label className="sm:col-span-2">Notiz<textarea className={input} name="note" maxLength={1600} defaultValue={b?.note}/></label>
    <button className={primary+" justify-self-start"} name="action" value="edit">Speichern</button>
  </form>;
  return <PageShell fullWidth><div id="inventory" className="sce-premium-workspace mx-auto max-w-[1200px] scroll-mt-24 space-y-4 text-sm [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold">Material & Inventar</h1>
      {b||creating?<a className={button} href={path}>Zur Liste</a>:<a className={primary} href={path+"?new=1"}>+ Artikel erfassen</a>}
    </div>
    {Object.hasOwn(notices,notice)&&<p role="alert" className="rounded-xl bg-amber-50 p-3">{notices[notice]}</p>}
    {creating?<section className={panel}><h2 className="text-lg font-semibold">Artikel erfassen</h2>{editor}</section>:b?
    <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
      <div className="min-w-0 space-y-4">
        <section className={panel}>
          <p>{b.sample&&"Testartikel · "}{b.category} · {b.location}</p>
          <h2 className="text-xl font-bold">{b.title} {b.variant}</h2>
          <div className="flex flex-wrap gap-4">
            <strong>{available(b.stock)} / {b.stock.total} verfügbar</strong><span>{b.stock.repair} in Reparatur</span>
            {low(b)&&<span className="text-amber-900">Nachbestellen · Minimum {b.minimum}</span>}
          </div>
          <p>Verantwortlich · {who(b.responsible)}</p><p className="whitespace-pre-wrap">{b.note}</p>
          {!b.archived&&<details><summary className="cursor-pointer py-3 font-semibold">Artikel bearbeiten</summary>{editor}</details>}
        </section>
        {Object.keys(b.stock.loans).length>0&&<section className={panel}>
          <h3 className="font-semibold">Offene Ausleihen</h3>
          {Object.entries(b.stock.loans).map(([holder,n])=><div key={holder} className="space-y-2 border-t pt-3">
            <strong>{who(holder)} · {n} Stück</strong>
            {loans(b).filter(l=>l.holder===holder).map((l,i)=><p key={i} className={l.due&&l.due<today?"text-red-800":""}>
              {l.due&&l.due<today&&"Überfällig · "}{l.quantity} Stück · {l.due?l.due.split("-").reverse().join("."):"Ohne Frist"}
            </p>)}
            {names.has(holder)&&<form action={send} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="holder" value={holder}/>
              <label>Älteste Frist zuerst<input className={input} type="number" min={1} max={n} name="quantity" required/></label>
              <button name="action" value="return" className={primary}>Rückgabe</button>
              <button name="action" value="missing" className={button}>Verlust buchen</button>
            </form>}
          </div>)}
        </section>}
        {!b.archived&&<section className={panel}>
          <h3 className="font-semibold">Bestand verändern</h3>
          <form action={send} className="flex flex-wrap items-end gap-3">
            <label>Bewegung<select className={input} name="action">{(["receive","damage","repair","loss"] as const).map(k=><option key={k} value={k}>{moves[k]}</option>)}</select></label>
            {quantity}<button className={button}>Buchen</button>
          </form>
        </section>}
      </div>
      <div className="min-w-0 space-y-4">
        {!b.archived&&available(b.stock)>0&&(ctx.people||ctx.teams)&&<section className={panel}>
          <h3 className="text-base font-semibold">Material ausgeben</h3>
          {ctx.teams&&<form action={send} className="space-y-3">
            <label className="block">Team<select className={input} name="holder" required defaultValue=""><option value="">Team wählen</option>
              {teams.filter(x=>x.isActive).map(x=><option key={x.id} value={"team:"+x.id}>{x.name}</option>)}</select></label>
            <div className={grid}>{quantity}{due}</div><button className={primary} name="action" value="issue">An Team ausgeben</button>
          </form>}
          {ctx.people&&<details><summary className="cursor-pointer py-3 font-semibold">An Person ausgeben</summary>
            <form action={send} className="space-y-3"><PersonPicker lookup={lookup}/><div className={grid}>{quantity}{due}</div>
              <button className={primary} name="action" value="issue">Ausgabe bestätigen</button></form>
          </details>}
        </section>}
        <details className={panel}><summary className="cursor-pointer font-semibold">Verlauf · {history.length}</summary>
          {history.map(h=><p key={h.revision}>{h.action} {h.holder&&who(h.holder)}<br/><small>{h.changed.toLocaleString("de-CH",{timeZone:"UTC"})} UTC · {h.actor===user?"Ich":"Vereinsverwaltung"}</small></p>)}
        </details>
        <form action={send}><button name="action" value={b.archived?"restore":"archive"} className={button}>{b.archived?"Wiederherstellen":"Artikel archivieren"}</button></form>
      </div>
    </div>:<>
      <form className="flex flex-wrap items-end gap-3" action={path}>
        <label className="min-w-0 grow">Suche<input className={input} name="q" placeholder="Artikel, Standort oder Person" defaultValue={q} maxLength={100}/></label>
        <label>Bestand<select className={input} name="filter" defaultValue={filter}>
          <option value="">Alle aktiven Artikel</option><option value="late">Rückgabe überfällig</option>
          <option value="out">Ausgeliehen</option><option value="repair">In Reparatur</option>
          <option value="low">Nachbestellen</option><option value="archive">Archiv</option></select></label>
        <button className={button}>Filtern</button>{(q||filter)&&<a className={button} href={path}>Zurücksetzen</a>}
      </form>
      <section className="overflow-hidden rounded-2xl border border-slate-200">
        <h2 className="sce-premium-surface p-4 font-semibold">Artikel · {matches.length}</h2>
        {!matches.length&&<p className="p-5">Keine Artikel in dieser Ansicht.</p>}
        {matches.slice((page-1)*25,page*25).map(({id,body:x})=><a key={id} href={path+"?item="+encodeURIComponent(id)+"#inventory"} className="grid items-center gap-2 border-t border-slate-200 p-4 hover:bg-slate-50 sm:grid-cols-[2fr_1fr_1fr_1fr]">
          <div><strong>{x.title} {x.variant}</strong><p>{x.sample&&"Testartikel · "}{x.category}</p></div>
          <div>{x.location}<p className="text-slate-600">{who(x.responsible)}</p></div>
          <strong>{available(x.stock)} / {x.stock.total} verfügbar</strong>
          <div>{overdue(x)&&<p className="text-red-800">Überfällig</p>}{low(x)&&<p className="text-amber-900">Nachbestellen</p>}
            {x.stock.repair>0&&<p>{x.stock.repair} in Reparatur</p>}{Object.keys(x.stock.loans).length>0&&<p>Ausgeliehen</p>}</div>
        </a>)}
      </section>
      {matches.length>25&&<div className="flex items-center justify-between">{page>1&&<a className={button} href={url(page-1)}>Zurück</a>}Seite {page}{page*25<matches.length&&<a className={button} href={url(page+1)}>Weiter</a>}</div>}
    </>}
  </div></PageShell>;
}
