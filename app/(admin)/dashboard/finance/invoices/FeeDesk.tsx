"use client";
import {NativeSwitch} from "@/components/ui/SwitchToggle";
import {useEffect,useMemo,useRef,useState} from "react";
import {ChevronDown,ArrowRight} from "lucide-react";
import {type Contact,type Row,type Terms,money,debtorSchema} from "@/lib/finance/invoicing/model";
import {applicable,cycles,period,quote,type Tariff,type Cycle} from "@/lib/finance/invoicing/pricing";
import styles from "./invoices.module.css";

type Props={
 people:Contact[]; rows:Row[]; rules:Tariff[]; season:string; day:string; due:string; dirty:boolean;
 prepare:(people:Contact[],terms:Terms)=>void; family?:(p:Contact[])=>void;
 setup:(rule?:Tariff)=>void; manual:(p?:Contact)=>void; list:()=>void;
};
const states=["Bereit","Zu prüfen","Fakturiert","Befreit"];
const colors=["#187969","#c58032","#38546d","#a8b5bf"];
const MEMBER_PAGE_SIZE=50;
export function FeeDesk({people,rows,rules,season,day,due,dirty,prepare,family,setup,manual,list}:Props){
 const [cycle,change]=useState<Cycle>("Saison"),[date,pick]=useState(day),[dueOn,setDue]=useState(due);
 const [filter,show]=useState(-1),[search,find]=useState(""),[skip,exclude]=useState(new Set<string>());
 const canReviewFamily=!!family;
 const feeRows=useRef<HTMLDivElement>(null);
 const [expanded,setExpanded]=useState<Set<string>>(()=>new Set());
 const [limits,setLimits]=useState<Map<string,number>>(()=>new Map());
 function changeExpanded(name:string,open:boolean){
  setExpanded(previous=>{
   if(previous.has(name)===open)return previous;
   const next=new Set(previous);if(open)next.add(name);else next.delete(name);return next;
  });
 }
 // Native details can be opened before hydration. Preserve that real action.
 useEffect(()=>{
  const added=Array.from(feeRows.current?.querySelectorAll<HTMLDetailsElement>("details[data-fee-group][open]")??[]).map(el=>el.dataset.feeGroup).filter((name):name is string=>name!==undefined);
  if(!added.length)return;
  let active=true;
  queueMicrotask(()=>{if(active)setExpanded(previous=>new Set([...previous,...added]));});
  return ()=>{active=false;};
 },[]);
 const pendingFocus=useRef<string|null>(null);
 useEffect(()=>{
  const key=pendingFocus.current;if(!key)return;
  pendingFocus.current=null;
  const row=Array.from(feeRows.current?.querySelectorAll<HTMLElement>("[data-fee-member]")??[]).find(el=>el.dataset.feeMember===key);
  row?.focus();
 },[limits]);
 const service=period(cycle,season,date);
 const terms=useMemo<Terms>(()=>({service,batch:"Mitgliederbeitrag "+service,title:"Mitgliederbeitrag",amountMinor:0,rate:"none",dueOn}),[service,dueOn]);
 const bills=useMemo(()=>rows.filter(r=>r.status!=="VOID"&&(r.batch===terms.batch.toLowerCase().replace(/\s+/g," ")||(r.service===service&&r.batch.startsWith("mitgliederbeitrag")))),[rows,terms.batch,service]);
 const entries=useMemo(()=>{
  const billed=new Set(bills.flatMap(b=>b.memberKeys??[b.target]));
  return people.filter(p=>p.key.startsWith("member:")).flatMap(p=>{
   const matched=applicable(p,rules).filter(t=>t.kind!=="Zusatz");
   const base=matched.length===1?matched[0]:undefined;
   if(base&&(base.cycle??"Saison")!==cycle&&!billed.has(p.key))return [];
   const q=quote(p,terms,{automatic:true,extras:[]},rules,false);
   const reason=billed.has(p.key)?"Bereits verrechnet":q.error||(!canReviewFamily?"Zahlungsverantwortung nicht prüfbar":p.relatedKeys?.length||p.family||p.age!=null&&p.age<18?"Zahlungspflichtige prüfen":p.age==null?"Alter prüfen":!debtorSchema.safeParse(p).success?"Adresse prüfen":"");
   const state=billed.has(p.key)?2:reason==="Beitragsfrei"?3:reason?1:0;
   const group=base?.name||p.groupLabels?.[0]||"Ohne Zuordnung";
   return [{p,state,group,base,reason,amount:q.amountMinor,detail:q.lines.map(l=>l.name).join(" + ")}];
  });
 },[people,bills,rules,terms,cycle,canReviewFamily]);
 const visible=entries.filter(e=>(filter<0||e.state===filter)&&[e.p.name,e.group,e.detail,...e.p.groupLabels??[]].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 const groups=new Map<string,typeof entries>();
 for(const e of visible){if(!groups.has(e.group))groups.set(e.group,[]);groups.get(e.group)!.push(e)}
 const ready=visible.filter(e=>!e.state&&!skip.has(e.p.key));
 const sum=(arr:typeof entries)=>arr.reduce((s,e)=>s+e.amount,0);
 const count=states.map((_,i)=>entries.filter(e=>e.state===i).length);
 const paid=bills.reduce((s,b)=>s+(b.status==="PAID"?b.amountMinor:0),0),total=bills.reduce((s,b)=>s+b.amountMinor,0);
 const unpaid=bills.filter(b=>b.status==="OPEN"&&b.dueOn<day).length;
 const potential=sum(entries.filter(e=>!e.state));
 const forecast=useMemo(()=>{
   const result=[0,0,0];
   if(!["Jahr","Quartal","Monat"].includes(cycle))return [];
   const step=cycle==="Jahr"?12:cycle==="Quartal"?3:1;
   return result.map((_,i)=>{
    const next=new Date(Date.UTC(+date.slice(0,4),+date.slice(5,7)-1+step*(i+1),1));
    const label=period(cycle,season,next.toISOString());
    const done=new Set(rows.filter(r=>r.status!=="VOID"&&r.batch===("mitgliederbeitrag "+label).toLowerCase()).map(r=>r.target));
    let value=0;
    for(const {p,state,base} of entries){
      if((state!==0&&state!==2)||base?.cycle!==cycle||done.has(p.key)||p.relatedKeys?.length||p.age==null||p.age<18||!debtorSchema.safeParse(p).success)continue;
      const nextQuote=quote(p,{...terms,service:label},{automatic:true,extras:[]},rules,false);
      if(!nextQuote.error)value+=nextQuote.amountMinor;
    }
    return {label,value};
   })
 },[entries,date,cycle,season,terms,rules,rows]);
 function toggle(list:{p:Contact}[],checked:boolean){
  exclude(previous=>{
   const next=new Set(previous);
   for(const {p} of list)if(checked)next.delete(p.key);else next.add(p.key);
   return next;
  })
 }
 return <div className={styles.desk}>
 <section className={styles.pulse}>
 <div className={styles.tools}><strong>{season} · {cycle==="Saison"?"Saisonbeiträge":service}</strong>
 <label>Rhythmus <select value={cycle} onChange={e=>{change(e.target.value as Cycle);show(-1);exclude(new Set());find("")}}>{cycles.map(c=><option key={c}>{c}</option>)}</select></label>
 {cycle!=="Saison"&&cycle!=="Einmalig"&&<label>Zeitraum <input type="month" value={date.slice(0,7)} onChange={e=>{if(e.target.value){pick(e.target.value+"-01");exclude(new Set())}}}/></label>}
 <label>Fällig am <input type="date" min={day} value={dueOn} onChange={e=>setDue(e.target.value)}/></label></div>
 <div className={styles.metrics}>{["Mitglieder",...states].map((label,i)=><button key={label} aria-pressed={filter===i-1} onClick={()=>show(i-1)}><b style={{color:colors[i-1]}}>{i?count[i-1]:entries.length}</b>{label}</button>)}</div>
 <div className={styles.band}>{count.map((n,i)=>n>0&&<span key={i} style={{flex:n,background:colors[i]}}/>)}</div>
 </section>
 <div className={styles.tools}><input type="search" aria-label="Name oder Beitrag" placeholder="Name oder Beitrag suchen" value={search} onChange={e=>find(e.target.value)}/>
 {(filter!==-1||search||skip.size>0)&&<button onClick={()=>{find("");show(-1);exclude(new Set())}}>Zurücksetzen</button>}
 {family&&<button onClick={()=>family([])}>Familienrechnung</button>}<button onClick={()=>manual()}>Eigene Positionen</button></div>
 {!rules.length&&<p>Lege pro Gruppe einen Beitrag oder eine Befreiung fest. Mehrfachzuordnungen werden geprüft.</p>}
 {!family&&<p role="status">Für die Prüfung der Zahlungsverantwortung fehlt die Berechtigung für Familienbeziehungen. Keine automatische Auswahl.</p>}
 {dirty&&<p role="alert">Ungespeicherte Regeln · Vorschau mit den gespeicherten Tarifen</p>}
 <div ref={feeRows} className={styles.feeRows}>
 <div className={styles.feeLine}><b>Beitrag</b><span>Rhythmus</span><span>Personen</span><span>Tarif</span><span>Bereit · CHF</span></div>
 {Array.from(groups,([name,items])=>{
 const ok=items.filter(e=>!e.state),base=items[0].base;
 const label=items[0].p.groupLabels?.[0];
 const limit=limits.get(name)??MEMBER_PAGE_SIZE;
 const groupOpen=expanded.has(name);
 return <details key={name} data-fee-group={name} open={groupOpen} onToggle={event=>changeExpanded(name,event.currentTarget.open)}>
 <summary className={styles.feeLine}><strong><ChevronDown size={15}/>{name}</strong><span>{base?.cycle??cycle}</span><span>{items.length}</span><span>{base?base.kind==="Befreit"?"Befreit":money(base.amountMinor):"Offen"}</span>
 {ok.length?<label>{money(sum(ok.filter(e=>!skip.has(e.p.key))))}<NativeSwitch aria-label={name+" auswählen"} checked={ok.every(e=>!skip.has(e.p.key))} onChange={e=>toggle(ok,e.target.checked)}/></label>:<button onClick={e=>{e.preventDefault();setup(!base&&label&&!items.some(i=>i.reason==="Mehrere Grundtarife")?{name:name.slice(0,44),group:label,cycle,category:"",team:"",min:null,max:null,amountMinor:0,discount:0}:undefined)}}>{base?"Regeln":"Tarif festlegen"}</button>}</summary>
 {groupOpen ? <>
 {items.slice(0,limit).map(({p,state,reason,amount,detail})=><div key={p.key} data-fee-member={p.key} tabIndex={-1} className={styles.tools}>
 <strong>{p.name}</strong><span>{reason||detail}</span>
 {state===0?<label>{money(amount)}<NativeSwitch checked={!skip.has(p.key)} onChange={e=>toggle([{p}],e.target.checked)} aria-label={p.name}/></label>:state===1&&(family&&reason==="Zahlungspflichtige prüfen"&&cycle==="Saison"?<button onClick={()=>family(entries.filter(e=>e.state===1&&(e.p===p||p.relatedKeys?.includes(e.p.key))).map(e=>e.p).slice(0,10))}>Familie prüfen</button>:reason==="Zahlungsverantwortung nicht prüfbar"?<span>Prüfung erforderlich</span>:reason==="Adresse prüfen"?<button onClick={()=>manual(p)}>Adresse prüfen</button>:<button onClick={()=>setup()}>Regeln prüfen</button>)}
 </div>)}
 {items.length>limit&&<div className={styles.tools}>
   <span>{limit} von {items.length} Personen</span>
   <button type="button" onClick={()=>{pendingFocus.current=items[limit]?.p.key??null;setLimits(previous=>new Map(previous).set(name,limit+MEMBER_PAGE_SIZE));}} aria-label={"Weitere Personen in "+name+" anzeigen"}>Weitere {Math.min(MEMBER_PAGE_SIZE,items.length-limit)} anzeigen</button>
 </div>}
 </> : <p role="status">Personen werden beim Öffnen angezeigt.</p>}</details>})}
 {!visible.length&&<p>Keine Treffer für diese Auswahl.</p>}</div>
 {(total>0||forecast.length>0)&&<details className={styles.pulse}><summary>Zahlungen · {money(paid)} bezahlt · {money(total-paid)} offen · {unpaid} überfällig</summary>
 <div className={styles.band}>{[paid,total-paid,potential].map((n,i)=><span key={i} style={{flex:n,background:colors[i]}}/>)}</div>
 <div className={styles.tools}><strong>Potenzial inkl. Rechnungen · {money(total+potential)}</strong><button onClick={list}>Versand & Mahnungen</button></div>
 {forecast.length>0&&<><p>Simulation · nächste drei Perioden bei unverändertem Bestand und Tarif</p>{forecast.map(f=><div className={styles.tools} key={f.label}><strong>{f.label}</strong><meter min={0} max={Math.max(1,...forecast.map(v=>v.value))} value={f.value}/>{money(f.value)}</div>)}</>}
 <p>Aktiver Mitgliederbestand · ohne ungeklärte Fälle. Keine Zahlungszusage.</p></details>}
 {ready.length>0?<div className={styles.commit} aria-live="polite"><strong>{ready.length} ausgewählt · {money(sum(ready))}</strong><button className={styles.primary} disabled={dirty||!ready.length||dueOn<day} onClick={()=>prepare(ready.map(e=>e.p),terms)}>{ready.length} QR-Rechnungen prüfen <ArrowRight size={16}/></button></div>:<p>{count[1]?"Offene Fälle prüfen oder Beiträge bearbeiten.":"Keine Rechnungen ausgewählt."}</p>}
 </div>
}
