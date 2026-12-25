"use client";
import {useId,useMemo,useState} from "react";
import type {FinanceForecastTimingVisualModel as Model} from "@/lib/finance/forecast/finance-forecast-timing-visual-types";
import s from "./liquidity.module.css";

export function liquiditySeries(visual:Pick<Model,"markers"|"window"|"isOverallocated">){
  if(visual.isOverallocated)return [];
  const start=visual.window.actualsThroughDateIso;
  const buckets=new Map<string,{income:number;expenses:number}>();
  for(const marker of visual.markers){
    const {startDateIso:a,endDateIso:b}=marker.interval;
    const month=a.slice(0,7);
    if(marker.temporalPositionAtCutoff!=="FUTURE_TIMED"||a<=start||month!==b.slice(0,7))continue;
    const item=buckets.get(month)??{income:0,expenses:0};
    item[marker.accountType==="INCOME"?"income":"expenses"]+=marker.expectedAmountMinor;
    buckets.set(month,item);
  }
  const last=[...buckets.keys()].sort().at(-1);
  if(!last)return [];
  const points=[{key:start,income:0,expenses:0,net:0}];
  const d=new Date(start.slice(0,7)+"-01T00:00:00Z");
  let net=0;
  for(let i=0;i<1200;i++){
    const key=d.toISOString().slice(0,7);
    const item=buckets.get(key);
    if(item||key!==start.slice(0,7)){
      const {income,expenses}=item??{income:0,expenses:0};
      net+=income-expenses;
      points.push({key,income,expenses,net});
    }
    if(key===last)return points;
    d.setUTCMonth(d.getUTCMonth()+1);
  }
  return [];
}
const copy:Record<string,string[]>={
 de:["Liquiditätsplanung","Kumulierte Veränderung","Simulierter Saldo","Tiefster Monatswert","Startsaldo am","Eingänge","Ausgänge","Monatswerte","Nur eindeutig terminierte Planbeträge. Kein Bankstand. Eingaben werden nicht gespeichert.","Keine eindeutige Monatsplanung verfügbar.","Betrag mit maximal zwei Dezimalstellen eingeben."],
 en:["Liquidity outlook","Cumulative change","Simulated balance","Lowest month-end","Opening balance on","Inflows","Outflows","Monthly figures","Only plans assigned to one month. No bank balance. Inputs are temporary.","No reliable monthly plan available.","Enter an amount with up to two decimals."],
 fr:["Trésorerie prévisionnelle","Variation cumulée","Solde simulé","Minimum mensuel","Solde initial au","Entrées","Sorties","Détail mensuel","Prévisions attribuées à un seul mois. Aucun solde bancaire. Saisie temporaire.","Aucune prévision mensuelle fiable.","Deux décimales maximum."],
 it:["Liquidità prevista","Variazione cumulata","Saldo simulato","Minimo mensile","Saldo iniziale al","Entrate","Uscite","Dati mensili","Solo importi assegnati a un mese. Nessun saldo bancario. Dati temporanei.","Nessuna previsione mensile affidabile.","Massimo due decimali."]
};
export function LiquidityLine({visual,currency,locale}:{visual:Model;currency:string;locale:string}){
 const id=useId();
 const [raw,set]=useState("");
 const [focus,select]=useState("");
 const w=copy[locale.slice(0,2)]??copy.en;
 const series=useMemo(()=>liquiditySeries(visual),[visual]);
 const labels=useMemo(()=>{
   const month=new Intl.DateTimeFormat(locale,{timeZone:"UTC",month:"short",year:"numeric"});
   const date=new Intl.DateTimeFormat(locale,{timeZone:"UTC",month:"short",year:"numeric",day:"numeric"});
   return new Map(series.map(({key})=>{
     const monthly=key.length===7;
     const instant=new Date(key+(monthly?"-01":"")+"T00:00:00Z");
     return [key,(monthly?month:date).format(instant)];
   }));
 },[series,locale]);
 const money=useMemo(()=>{
   const whole=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
   const fractional=new Intl.NumberFormat(locale,{maximumFractionDigits:2,minimumFractionDigits:2});
   return (n:number)=>(n%100?fractional:whole).format(n/100);
 },[locale]);
 if(!series.length)return <p>{w[9]}</p>;
 const input=raw.trim().replace(/(?<=\d)[’'](?=\d{3}(?:[’']|[.,]|$))/g,"").replace(",",".");
 const invalid=raw.trim()!==""&&!/^-?\d{1,12}(\.\d{1,2})?$/.test(input);
 const opening=invalid?0:Math.round(Number(input)*100);
 const points=series.map(p=>({...p,value:p.net+opening}));
 const label=(key:string)=>labels.get(key) ?? key;
 const values=points.map(p=>p.value);
 const low=points.slice(1).reduce((a,b)=>a.value<=b.value?a:b);
 const last=points[points.length-1];
 const active=points.find(p=>p.key===focus)??last;
 const top=Math.max(...values),bottom=Math.min(...values);
 const pad=Math.max(100,(top-bottom)*0.15);
 const y=(v:number)=>100*(top+pad-v)/(top-bottom+2*pad);
 const x=(i:number)=>100*i/(points.length-1);
 const path=points.map((p,i)=>(i?"L":"M")+x(i)+" "+y(p.value)).join(" ");
 const title=input&&!invalid?w[2]:w[1];
 const amount=(n:number)=><b data-sign={Math.sign(n)}>{money(n||0)} {currency}</b>;
 return <section className={s.wrap} aria-label={w[0]}>
   <div className={s.head}>
    <div>{title} · {label(last.key)}{amount(last.value)}</div>
    <div>{w[3]} · {label(low.key)}{amount(low.value)}</div>
    <label>{w[4]} {label(points[0].key)} · {currency}
     <input value={raw} placeholder="—" inputMode="decimal" aria-invalid={invalid} onChange={e=>set(e.target.value)}/>
    </label>
   </div>
   {invalid&&<p role="alert">{w[10]}</p>}
   <p>{w[8]}</p>
   {!invalid && <><div className={s.plot}>
    <div className={s.axis}>{[top+pad,(top+bottom)/2,bottom-pad].map(v=><span key={v}>{money(Math.round(v))}</span>)}</div>
    <div className={s.viewport}>
     <div className={s.canvas} style={{minWidth:(points.length-1)*30}}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
       <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="#17856f" stopOpacity=".19"/><stop offset="1" stopColor="#17856f" stopOpacity=".01"/></linearGradient></defs>
       {[0,50,100].map(n=><path key={n} d={"M0 "+n+"H100"} stroke="#e6dfd6" vectorEffect="non-scaling-stroke"/>)}
       {bottom-pad<=0&&top+pad>=0&&<path d={"M0 "+y(0)+"H100"} stroke="#975629" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>}
       <path d={path+" L100 100 H0 Z"} fill={"url(#"+id+")"}/>
       <path d={path} fill="none" stroke="var(--sce-primary, #a3501a)" strokeDasharray="7 5" strokeLinecap="round" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
      </svg>
      {points.map((p,i)=><button key={p.key} type="button" aria-label={label(p.key)+" · "+money(p.value)+" "+currency} aria-pressed={active===p} style={{left:x(i)+"%",width:100/points.length+"%"}} onClick={()=>select(p.key)} onFocus={()=>select(p.key)} onPointerEnter={()=>select(p.key)}>
       <i style={{top:y(p.value)+"%"}}/><span>{i===0?label(p.key).split(" ").slice(0,2).join(" "):label(p.key).split(" ")[0]}</span>
      </button>)}
     </div>
    </div>
   </div>
   <div className={s.info} aria-live="polite"><strong>{label(active.key)}</strong><div>{w[5]}{amount(active.income)}</div><div>{w[6]}{amount(-active.expenses)}</div><div>{title}{amount(active.value)}</div></div>
   <details><summary>{w[7]}</summary><table><thead><tr>{[w[7],w[5],w[6],title].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{points.map(p=><tr key={p.key}><th scope="row">{label(p.key)}</th><td>{money(p.income)}</td><td>{money(-p.expenses||0)}</td><td>{money(p.value)}</td></tr>)}</tbody></table></details></>}
 </section>
}
