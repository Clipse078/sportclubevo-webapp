"use client";
import {useState,useMemo} from "react";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {type Contact,money,debtorSchema} from "@/lib/finance/invoicing/model";
import type {Tariff} from "@/lib/finance/invoicing/pricing";
import {type Household,choices,calculateFamily} from "@/lib/finance/invoicing/household";
import {familyPayers,confirmFamily} from "./family-actions";
import styles from "./invoices.module.css";

export function FamilyFees({tenantId,people,rules,season,due,done}:{tenantId:string;people:Contact[];rules:Tariff[];season:string;due:string;done:()=>void}){
 const [draft,set]=useState<Household>({season,due,guardian:"",members:[],mode:"Gemeinsam",percent:0,later:0,from:2,cap:0,fixed:0});
 const [q,search]=useState("");
 const [payers,choose]=useState<Awaited<ReturnType<typeof familyPayers>>>([]);
 const [busy,wait]=useState(false),[error,fail]=useState(""),[review,check]=useState(false);
 const [issued,finish]=useState<string[]>([]);
 const members=useMemo(()=>people.filter(p=>p.key.startsWith("member:")),[people]);
 const found=q.trim()?members.filter(p=>p.name.toLowerCase().includes(q.trim().toLowerCase())&&!draft.members.some(m=>m.key===p.key)).slice(0,8):[];
 const payer=payers.find(p=>p.id===draft.guardian);
 const calc=useMemo(()=>{try{return calculateFamily(draft, members,rules)}catch{return null}},[draft,members,rules]);
 function patch(value:Partial<Household>){set({...draft,...value});fail("");check(false)}
 function selection(list:Household["members"]){choose([]);patch({members:list,guardian:""});search("")}
 async function find(){
  wait(true);fail("");
  try{
   const list=await familyPayers(tenantId,draft.members.map(m=>m.key));
   choose(list);
   if(!list.length)fail("Keine gemeinsame Bezugsperson. Verknüpfungen im Personenprofil prüfen.");
  }catch{fail("Zuordnung nicht verfügbar.")}finally{wait(false)}
 }
 async function create(){
  if(!calc||!payer||busy||!review)return;
  wait(true);
  try{
   const res=await confirmFamily(tenantId,draft,JSON.stringify([payer.debtor,calc]));
   if(res.numbers)finish(res.numbers);else fail(res.error??"Bitte erneut prüfen.");
  }catch{fail("Status unklar. Vor erneutem Versuch Rechnungsliste prüfen.")}finally{wait(false)}
 }
 if(issued.length)return <section className={styles.card}><h2>Erstellt · {issued.join(", ")}</h2><p>Noch nicht versendet.</p><button className={styles.primary} onClick={done}>Rechnungen öffnen</button></section>;
 const valid=!!calc?.net&&payer&&debtorSchema.safeParse(payer.debtor).success&&calc.invoices.every(i=>i.items.length<=5);
 return <fieldset className="min-w-0 space-y-4" disabled={busy}>
 <section className={styles.card}>
 <div className={styles.bar}><h2>Familienbeitrag · {season}</h2><strong>{calc?money(calc.net):"Zu prüfen"}</strong></div>
 {!review&&<>
 <label>Mitglieder suchen<input type="search" value={q} onChange={e=>search(e.target.value)} placeholder="Name eingeben"/></label>
 {found.map(p=><button key={p.key} type="button" disabled={draft.members.length>=10} onClick={()=>{
 const ts=choices(p,rules);
 selection([...draft.members,{key:p.key,tariff:ts.length===1?ts[0].name:"",role:"normal"}])
 }}><PersonAvatar name={p.name} imageUrl={p.imageUrl} size={32}/>{p.name} +</button>)}
 {q&&!found.length&&<p>Kein weiteres Mitglied gefunden.</p>}
 {draft.members.map((m,i)=>{
 const p=members.find(x=>x.key===m.key)!;
 const ts=choices(p,rules);
 const update=(v:Partial<typeof m>)=>patch({members:draft.members.map(a=>a.key===m.key?{...a,...v}:a)});
 return <div key={m.key} className="grid items-center gap-3 border-b border-[var(--border)] py-3 md:grid-cols-[1fr_1fr_1fr_auto]">
 <span className="flex items-center gap-2"><PersonAvatar name={p.name} imageUrl={p.imageUrl} size={32}/>{p.name}</span>
 <label>Beitragsklasse<select value={m.tariff} onChange={e=>update({tariff:e.target.value})}><option value="">{ts.length?"Tarif wählen":"Kein passender Tarif"}</option>{ts.map(t=><option key={t.name} value={t.name}>{t.name} · {money(t.amountMinor)}</option>)}</select></label>
 <label>Familienrabatt<select value={m.role} onChange={e=>update({role:e.target.value as typeof m.role})}><option value="normal">Ohne Rabatt</option><option value="count">Nur mitzählen</option><option value="discount">Rabattberechtigt</option></select></label>
 <button aria-label={p.name+" entfernen"} onClick={()=>selection(draft.members.filter((_,j)=>j!==i))}>Entfernen</button></div>
 })}
 {!!draft.members.length&&!payers.length&&<button onClick={find}>Verknüpfte Eltern prüfen</button>}
 {!!payers.length&&<label>Rechnung an<select value={draft.guardian} onChange={e=>patch({guardian:e.target.value})}><option value="">Bezugsperson wählen</option>{payers.map(p=><option key={p.id} value={p.id}>{p.debtor.name} · {p.debtor.city}</option>)}</select></label>}
 <details className="my-4 rounded-xl bg-[var(--surface-2)] p-4"><summary>Beitragsregeln · {draft.fixed?money(draft.fixed):draft.percent+" %"} ab Platz {draft.from}</summary>
 <p>Höchster Beitrag zuerst. Der Fixbetrag ersetzt die Prozente. Die Obergrenze gilt für die ganze Familie.</p>
 <div className={styles.grid}>{([["from","Ab Platz"],["percent","Rabatt (%)"],["later","Weitere Plätze (%)"],["fixed","Fixbetrag (CHF)"],["cap","Obergrenze (CHF)"]] as const).map(([key,label])=>{
 const scale=key==="fixed"||key==="cap"?100:1;
 return <label key={key}>{label}<input type="number" min={key==="from"?1:0} step={1/scale} disabled={!!draft.fixed&&(key==="percent"||key==="later")} value={draft[key]/scale} onChange={e=>patch({[key]:Math.round(Number(e.target.value)*scale)})}/></label>
 })}</div></details>
 <div className={styles.bar}><div className={styles.actions}>{(["Gemeinsam","Getrennt","Kombiniert"] as const).map(mode=><button key={mode} aria-pressed={draft.mode===mode} className={draft.mode===mode?styles.primary:undefined} onClick={()=>patch({mode})}>{mode}</button>)}</div>
 <label>Fällig am<input type="date" value={draft.due} onChange={e=>patch({due:e.target.value})}/></label></div>
 <p>Gemeinsam für alle, getrennt pro Mitglied oder kombiniert für Elternteil und Kinder. Alle Belege gehen an dieselbe Bezugsperson.</p></>}
 {payer&&<p className="my-3">Rechnung an {payer.debtor.name} · {payer.debtor.street} {payer.debtor.houseNumber}, {payer.debtor.postalCode} {payer.debtor.city} · {payer.debtor.email||"Nur PDF"} · {draft.due}</p>}
 {calc&&<><div className="my-4 grid gap-3 md:grid-cols-2">{calc.invoices.map((bill,i)=><article key={i} className="rounded-xl border border-[var(--border)] p-4">
 <strong>QR-Rechnung {i+1}</strong>{bill.items.map(r=><div key={r.key} className={styles.bar}><span>{r.name} · {r.tariff}{r.gross>r.net&&<small> (Rabatt {money(r.gross-r.net)})</small>}</span><span>{money(r.net)}</span></div>)}<strong>{money(bill.amount)}</strong></article>)}</div>
 <p aria-live="polite">{money(calc.gross)} · Rabatt {money(calc.gross-calc.net)} · <strong>{money(calc.net)}</strong></p></>}
 {payer&&!valid&&<p role="alert">Tarife, Adresse und Beträge prüfen. Maximal fünf Personen pro Beleg.</p>}
 {error&&<p role="alert">{error}</p>}
 <div className={styles.actions}>{review?<><button onClick={()=>check(false)}>Bearbeiten</button><button className={styles.primary} disabled={!valid} onClick={create}>Geprüft · {calc?.invoices.length} QR-Rechnung(en) erstellen</button></>:<button className={styles.primary} disabled={!valid} onClick={()=>check(true)}>Vorschau prüfen</button>}</div>
 </section></fieldset>
}
