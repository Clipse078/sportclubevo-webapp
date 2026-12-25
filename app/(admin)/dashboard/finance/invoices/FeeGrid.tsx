"use client";
import {useMemo} from "react";
import {SceCheckbox} from "@/components/sce/forms/SceCheckbox";
import {money,rappen,type Contact} from "@/lib/finance/invoicing/model";
import {catalog,applicable,type Tariff} from "@/lib/finance/invoicing/pricing";
import s from "./invoices.module.css";

export type Edits=Map<string,{price:string;free:boolean}>;
export function FeeGrid({people,season,saved,edits,update,save,close,advanced}:{
 people:Contact[]; season:string; saved:Tariff[]; edits:Edits;
 update:(v:Edits)=>void; save:(v:Tariff[])=>void; close:()=>void; advanced:()=>void;
}){
 const members=useMemo(()=>people.filter(p=>p.key.startsWith("member:")),[people]);
 const groups=useMemo(()=>{
   const map=new Map<string,Contact[]>();
   for(const p of members){
     const group=p.groupLabels?.[0];
     if(!group)continue;
     if(!map.has(group))map.set(group,[]);
     map.get(group)!.push(p);
   }
   return Array.from(map);
 },[members]);
 const next=saved.slice();
 let filled=0,invalid=false;
 const lines=groups.map(([group,persons])=>{
   const matches=saved.filter(t=>t.group===group&&t.kind!=="Zusatz");
   const current=matches[0];
   const locked=matches.length>1||!!current&&(!!current.team||!!current.category||current.min!==null||current.max!==null||!!current.discount||(current.cycle??"Saison")!=="Saison");
   const original={price:current?.amountMinor?(current.amountMinor/100).toFixed(2):"",free:current?.kind==="Befreit"};
   const value=edits.get(group)??original;
   function patch(v:Partial<typeof original>){
     const changes=new Map(edits),merged={...value,...v};
     if(merged.price===original.price&&merged.free===original.free)changes.delete(group);
     else changes.set(group,merged);
     update(changes);
   }
   const amount=value.free?0:rappen(value.price.trim());
   const bad=!locked&&!value.free&&!amount&&(!!value.price||!!current);
   if(bad)invalid=true;
   if(locked)filled++;
   if(!locked&&(amount||value.free)){
     filled++;
     if(edits.has(group)){
       const rule:Tariff={...(current??{group,name:group.slice(0,44),category:"",team:"",min:null,max:null,discount:0,cycle:"Saison"}),amountMinor:amount,kind:value.free?"Befreit":"Grundbeitrag"};
       if(current)next[saved.indexOf(current)]=rule;
       else next.push(rule);
     }
   }
   return <div className={s.rateLine} key={group}>
    <strong>{group}</strong><span>{persons.length} <small>Mitglieder</small></span>
    {locked?<span className={s.locked}>Erweiterte Regel</span>:<>
    <label><input aria-label={group+" · Beitrag in CHF"} aria-invalid={bad} disabled={value.free} inputMode="decimal" onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();const inputs=Array.from(e.currentTarget.closest("section")!.querySelectorAll<HTMLInputElement>("input[inputmode]:enabled"));inputs[inputs.indexOf(e.currentTarget)+1]?.focus()}}} placeholder="Betrag" value={value.free?"":value.price} onChange={e=>patch({price:e.target.value})}/>{bad&&<small>Betrag prüfen</small>}</label>
    <label><SceCheckbox checked={value.free} aria-label={group+" beitragsfrei"} onChange={e=>patch({free:e.target.checked})}/> Befreit</label></>}
   </div>
 });
 const parsed=catalog.safeParse(next);
 let unpriced=0,conflicts=0,free=0,gross=0;
 for(const p of members){
   const all=applicable(p,next);
   const base=all.filter(t=>t.kind!=="Zusatz");
   if(!base.length)unpriced++;
   else if(base.length>1||all.some(t=>p.age==null&&(t.min!=null||t.max!=null)))conflicts++;
   else if(base[0].kind==="Befreit")free++;
   else if((base[0].cycle??"Saison")==="Saison")gross+=base[0].amountMinor;
 }
 return <div className={s.desk}>
 <div className={s.facts}>
   <div><small>Mitglieder</small><strong>{members.length}</strong></div>
   <div><small>Gruppen mit Tarif oder Befreiung</small><strong>{filled} / {groups.length}</strong></div>
   <div><small>Ohne Tarif</small><strong>{unpriced}</strong></div>
 </div>
 <section className={s.pulse}>
 <div className={s.tools}><strong>{season}</strong><span>Grundbeiträge vor Rabatten · {money(gross)}</span></div>
 <div className={s.band}><span style={{width:(100*filled/Math.max(1,groups.length))+"%",background:"#167969"}}/></div>
 <p>Pro Gruppe den Saisonbeitrag eingeben oder «Befreit» wählen. Enter springt zum nächsten Betrag. Leere Gruppen bleiben offen.</p>
 </section>
 <section className={s.feeRows}>
 {filled<groups.length&&<button type="button" className="m-2 text-sm text-[var(--accent)]" onClick={e=>Array.from(e.currentTarget.parentElement!.querySelectorAll<HTMLInputElement>("input[inputmode]:enabled")).find(el=>!el.value.trim()||el.getAttribute("aria-invalid")==="true")?.focus()}>Zum ersten offenen Betrag ↓</button>}
 <div className={s.rateLine}><b>Gruppe</b><span>Anzahl</span><span>Beitrag · CHF</span><span>Beitragsfrei</span></div>
 {lines}
 {!lines.length&&<p>Keine Gruppen hinterlegt. Unter «Erweiterte Regeln» kannst du Beiträge nach Mitgliedschaft festlegen.</p>}
 </section>
 <div className={s.tools}><strong>{free} befreit{conflicts?" · "+conflicts+" Zuordnungen prüfen":""}</strong>
 <button disabled={!!edits.size} onClick={advanced}>Erweiterte Regeln</button>
 {saved.length>0&&<button disabled={!!edits.size} onClick={close}>Zur Übersicht</button>}</div>
 {!parsed.success&&<p role="alert">Tarifnamen, Beträge oder das Limit von 40 Tarifen prüfen.</p>}
 <div className={s.commit}><div aria-live="polite"><strong>{money(gross)}</strong><small>Saison-Grundbeiträge vor Rabatten · kein Versand</small></div>
 {edits.size>0&&<button onClick={()=>update(new Map())}>Änderungen verwerfen</button>}
 <button className={s.primary} disabled={!parsed.success||invalid||!edits.size||!next.length} onClick={()=>save(next)}>Tarife speichern & prüfen →</button></div>
 </div>
}
