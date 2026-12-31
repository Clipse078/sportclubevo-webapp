"use client";
import {useState,useMemo,useEffect,useRef} from "react";
import {PersonAvatar} from "@/components/shared/PersonAvatar";
import {type Contact,money,debtorSchema} from "@/lib/finance/invoicing/model";
import type {Tariff} from "@/lib/finance/invoicing/pricing";
import {type Household,choices,calculateFamily} from "@/lib/finance/invoicing/household";
import {familyPayers,confirmFamily} from "./family-actions";
import {runInvoiceCommand} from "./actions";
import styles from "./invoices.module.css";

export function FamilyFees({seed=[],tenantId,people,rules,season,due,done,canSave,onSaved}:{seed?:Contact[];canSave:boolean;onSaved:(v:Tariff[])=>void;tenantId:string;people:Contact[];rules:Tariff[];season:string;due:string;done:()=>void}){
 const defaults=rules.find(t=>t.familyDefaults?.season===season)?.familyDefaults;
 const [notice,tell]=useState("");
 const headingRef=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{
  // The launch button is removed when this lazy workspace opens. Recover
  // keyboard focus only if the user has not already moved it elsewhere.
  if(document.activeElement===document.body)headingRef.current?.focus();
 },[]);
 const [roles,assign]=useState(()=>new Map<string,Household["members"][number]["role"]>(rules.map(r=>[r.name,r.familyDefaults?.season===season?r.familyDefaults.role:"normal"] as const)));
 const [draft,set]=useState<Household>({season,due,guardian:"",members:seed.map(p=>{
 const ts=choices(p,rules);
 return {key:p.key,tariff:ts.length===1?ts[0].name:"",role:ts.length===1?roles.get(ts[0].name)??"normal":"normal"};
 }),mode:"Gemeinsam",percent:defaults?.percent??0,later:defaults?.later??0,from:defaults?.from??2,cap:defaults?.cap??0,fixed:defaults?.fixed??0});
 const [q,search]=useState("");
 const [payers,choose]=useState<Awaited<ReturnType<typeof familyPayers>>>([]);
 const [busy,wait]=useState(false),[error,fail]=useState(""),[review,check]=useState(false);
 const [issued,finish]=useState<string[]>([]);
 const members=useMemo(()=>people.filter(p=>p.key.startsWith("member:")),[people]);
 const index=useMemo(()=>members.map(p=>({p,term:p.name.toLocaleLowerCase()})),[members]);
 const found=useMemo(()=>{
  const term=q.trim().toLocaleLowerCase();
  const hits:Contact[]=[];
  if(term)for(const item of index){
    if(item.term.includes(term)&&!draft.members.some(m=>m.key===item.p.key))hits.push(item.p);
    if(hits.length===8)break;
  }
  return hits;
 },[q,index,draft.members]);
 const common=payers.filter(p=>draft.members.every(m=>p.eligible.includes(m.key)));
 const payer=common.find(p=>p.id===draft.guardian);
 const calc=useMemo(()=>{if(!draft.guardian||!draft.members.length)return null;try{return calculateFamily(draft, members,rules)}catch{return null}},[draft,members,rules]);
 function patch(value:Partial<Household>){tell("");set({...draft,recipients:value.mode||value.members||value.guardian?[]:draft.recipients,...value});fail("");check(false)}
 function selection(list:Household["members"]){choose([]);patch({members:list,guardian:""});search("")}
 async function save(){
  const {from,percent,later,fixed,cap}=draft;
  const next=rules.map(t=>({...t,familyDefaults:{from,percent,later,fixed,cap,role:roles.get(t.name)??"normal" as const,season}}));
  wait(true);fail("");
  try{
   const result=await runInvoiceCommand(tenantId,{kind:"tariffs",rules:next,previous:rules});
   if(result.error)fail(result.error);
   else if(result.tariffs){onSaved(result.tariffs);tell("Vereinsvorlage gespeichert · "+season)}
   else fail("Speichern nicht bestätigt. Seite neu laden.");
  }catch{fail("Speichern fehlgeschlagen.")}finally{wait(false)}
 }
 async function find(){
  wait(true);fail("");
  try{
   const list=await familyPayers(tenantId,draft.members.map(m=>m.key));
   choose(list);
   if(!list.some(p=>draft.members.every(m=>p.eligible.includes(m.key))))fail("Keine gemeinsame Bezugsperson. Verknüpfungen im Personenprofil prüfen.");
  }catch{fail("Zuordnung nicht verfügbar.")}finally{wait(false)}
 }
 async function create(){
  if(!calc||!payer||busy||!review)return;
  wait(true);
  try{
   const res=await confirmFamily(tenantId,draft,JSON.stringify([recipients.map(r=>r?.debtor),calc]));
   if(res.numbers)finish(res.numbers);else fail(res.error??"Bitte erneut prüfen.");
  }catch{fail("Status unklar. Vor erneutem Versuch Rechnungsliste prüfen.")}finally{wait(false)}
 }
 if(issued.length)return <section className={styles.card}><h2>Erstellt · {issued.join(", ")}</h2><p>Noch nicht versendet.</p><button className={styles.primary} onClick={done}>Rechnungen öffnen</button></section>;
 const recipients=calc?.invoices.map((bill,i)=>payers.find(p=>p.id===(draft.recipients?.[i]||draft.guardian)&&bill.items.every(r=>p.eligible.includes(r.key))))??[];
 const valid=!!calc?.net&&payer&&recipients.every(p=>p&&debtorSchema.safeParse(p.debtor).success)&&calc.invoices.every(i=>i.items.length<=5);
 return <fieldset className={styles.household} disabled={busy}>
 <section className={styles.card} aria-label="Familienbeitragsvorschau">
 <div className={styles.bar}><h2 ref={headingRef} tabIndex={-1} className="scroll-mt-24">{review?"Vorschau":"Familie"} · {season}</h2><strong>{calc?money(calc.net):draft.members.length+" ausgewählt"}</strong></div>
 {!review&&<>

 <label>Mitglieder suchen<input type="search" value={q} onChange={e=>search(e.target.value)} placeholder="Elternteil oder Kind hinzufügen"/></label>
 <div className={styles.searchHits}>{found.map(p=><button key={p.key} type="button" disabled={draft.members.length>=10} onClick={()=>{
 const ts=choices(p,rules);
 selection([...draft.members,{key:p.key,tariff:ts.length===1?ts[0].name:"",role:ts.length===1?roles.get(ts[0].name)??"normal":"normal"}])
 }}><PersonAvatar name={p.name} imageUrl={p.imageUrl} size={32}/>{p.name} +</button>)}</div>
 {q&&!found.length&&<p>Kein weiteres Mitglied gefunden.</p>}
 {draft.members.map((m,i)=>{
 const p=members.find(x=>x.key===m.key)!;
 const ts=choices(p,rules);
 const update=(v:Partial<typeof m>)=>patch({members:draft.members.map(a=>a.key===m.key?{...a,...v}:a)});
 return <div key={m.key} className={styles.memberLine}>
 <span className="flex items-center gap-2"><PersonAvatar name={p.name} imageUrl={p.imageUrl} size={32}/>{p.name}</span>
 <label>Beitragsklasse<select aria-label={"Beitragsklasse für "+p.name} value={m.tariff} onChange={e=>update({tariff:e.target.value,role:roles.get(e.target.value)??"normal"})}><option value="">{ts.length?"Tarif wählen":"Kein passender Tarif"}</option>{ts.map(t=><option key={t.name} value={t.name}>{t.name} · {money(t.amountMinor)}</option>)}</select></label>
 <label>Familienrabatt<select aria-label={"Familienrabatt für "+p.name} value={m.role} onChange={e=>update({role:e.target.value as typeof m.role})}><option value="normal">Ohne Rabatt</option><option value="count">Nur mitzählen</option><option value="discount">Rabattberechtigt</option></select></label>
 <button aria-label={p.name+" entfernen"} onClick={()=>selection(draft.members.filter((_,j)=>j!==i))}>Entfernen</button></div>
 })}
 {!!draft.members.length&&!common.length&&<button className={styles.primary} onClick={find}>{busy?"Prüfung läuft …":"Bezugspersonen prüfen"}</button>}
 {!!common.length&&<label>Familie verknüpft über<select aria-label="Familie verknüpft über" value={draft.guardian} onChange={e=>patch({guardian:e.target.value})}><option value="">Bezugsperson wählen</option>{common.map(p=><option key={p.id} value={p.id}>{p.debtor.name} · {p.debtor.city}</option>)}</select></label>}
 <details className="my-4 rounded-xl bg-[var(--surface-2)] p-4"><summary>Beitragsregeln · {draft.fixed?money(draft.fixed):draft.percent+" %"} ab Platz {draft.from}</summary>
 <p>Höchster Beitrag zuerst. Der Fixbetrag ersetzt die Prozente. Die Obergrenze gilt für die ganze Familie.</p>
 <div className={styles.grid}>{([["from","Ab Platz"],["percent","Rabatt (%)"],["later","Weitere Plätze (%)"],["fixed","Fixbetrag (CHF)"],["cap","Obergrenze (CHF)"]] as const).map(([key,label])=>{
 const scale=key==="fixed"||key==="cap"?100:1;
 return <label key={key}>{label}<input type="number" min={key==="from"?1:0} step={1/scale} disabled={!!draft.fixed&&(key==="percent"||key==="later")} value={draft[key]/scale} onChange={e=>patch({[key]:Math.round(Number(e.target.value)*scale)})}/></label>
 })}</div>
 <h3>Vorgaben pro Beitragsklasse</h3>
 <div className={styles.grid}>{rules.map(t=><label key={t.name}>{t.name}<select value={roles.get(t.name)??"normal"} onChange={e=>{
 const role=e.target.value as Household["members"][number]["role"];
 assign(new Map(roles).set(t.name,role));
 patch({members:draft.members.map(m=>m.tariff===t.name?{...m,role}:m)});
 }}><option value="normal">Ohne Rabatt</option><option value="count">Nur mitzählen</option><option value="discount">Rabattberechtigt</option></select></label>)}</div>
 <p>Ersetzt die bisherige Vereinsvorlage für neue Familienrechnungen. Bestehende Rechnungen bleiben unverändert.</p>
 <button disabled={!canSave||!rules.length} onClick={save}>Vereinsvorlage speichern</button>
 <span role="status">{notice}</span>
 </details>
 {!!draft.members.length&&<div className={styles.bar}><div className={styles.segment}>{(["Gemeinsam","Getrennt","Kombiniert"] as const).map(mode=><button key={mode} aria-pressed={draft.mode===mode} className={draft.mode===mode?styles.primary:undefined} onClick={()=>patch({mode})}>{mode}</button>)}</div>
 <label>Fällig am<input type="date" value={draft.due} onChange={e=>patch({due:e.target.value,recipients:draft.recipients})}/></label></div>}
 {!!draft.members.length&&<p>{draft.mode==="Gemeinsam"?"Eine Rechnung für alle.":draft.mode==="Getrennt"?"Eine Rechnung pro Mitglied.":"Separate Rechnungen für Elternteil und Kinder."} Empfänger pro Rechnung wählbar.</p>}</>}
 {payer&&review&&<p className="my-3">Fällig am {draft.due}</p>}
 {calc&&<><div className={styles.billGrid}>{calc.invoices.map((bill,i)=><article key={i} className="rounded-xl border border-[var(--border)] p-4">
 <strong>QR-Rechnung {i+1}</strong>
 {payer&&!review&&<label>Rechnung an<select value={recipients[i]?.id??""} onChange={e=>{const list=recipients.map(r=>r?.id??"");list[i]=e.target.value;patch({recipients:list})}}>{payers.filter(p=>bill.items.every(r=>p.eligible.includes(r.key))).map(p=><option key={p.id} value={p.id}>{p.debtor.name} · {p.debtor.city}</option>)}</select></label>}
 {recipients[i]&&<p>{[recipients[i]?.debtor.name,recipients[i]?.debtor.street,recipients[i]?.debtor.houseNumber,recipients[i]?.debtor.postalCode,recipients[i]?.debtor.city,recipients[i]?.debtor.email||"Nur PDF"].join(" ")}</p>}{bill.items.map(r=><div key={r.key} className={styles.bar}><span>{r.name} · {r.tariff}{r.gross>r.net&&<small> (Rabatt {money(r.gross-r.net)})</small>}</span><span>{money(r.net)}</span></div>)}<strong>{money(bill.amount)}</strong></article>)}</div>
 {calc.rows.filter(r=>r.net===0).map(r=><p key={r.key}>{r.name} · beitragsfrei</p>)}<dl aria-label="Beitragsübersicht" aria-live="polite" className="mt-3 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] px-3 text-sm tabular-nums"><div className="flex justify-between gap-2 py-2"><dt>Zwischensumme</dt><dd>{money(calc.gross)}</dd></div><div className="flex justify-between gap-2 py-2"><dt>Familienrabatt</dt><dd>− {money(calc.gross-calc.net)}</dd></div><div className="flex justify-between gap-2 py-2 font-semibold"><dt>Vorschau gesamt</dt><dd>{money(calc.net)}</dd></div></dl><p className="mt-2 text-sm text-[var(--muted)]">Vorschau: Noch keine Rechnung erstellt oder versendet.</p></>}
 {payer&&!valid&&<p role="alert">Tarife, Adresse und Beträge prüfen. Maximal fünf Personen pro Beleg.</p>}
 {error&&<p role="alert">{error}</p>}
 {(payer||review)&&<div className={styles.actions}>{review?<><button onClick={()=>check(false)}>Bearbeiten</button><button className={styles.primary} disabled={!valid} onClick={create}>Geprüft · {calc?.invoices.length} QR-Rechnung(en) erstellen</button></>:<button className={styles.primary} disabled={!valid} onClick={()=>check(true)}>Vorschau prüfen</button>}</div>}
 </section></fieldset>
}
