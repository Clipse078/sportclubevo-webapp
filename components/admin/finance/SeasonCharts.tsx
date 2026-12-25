"use client";
import {iso4217MinorUnitsPerMajor} from "@/lib/finance/presentation/finance-money-presentation";
import {useId,useState} from "react";
import Link from "next/link";
import s from "./overview.module.css";

type Props={income:number;expense:number;currency:string;locale:string;season:string;year:string;draft:boolean;actual?:number|null;forecast?:number|null;canForecast:boolean};

export function SeasonCharts({income,expense,currency,locale,season,year,draft,actual,forecast,canForecast}:Props){
  const id=useId();
  const [offset,setOffset]=useState(0);
  const [opening,setOpening]=useState("");
  const [month,setMonth]=useState(12);
  const divisor=iso4217MinorUnitsPerMajor(currency);
  const number=new Intl.NumberFormat(locale,{maximumFractionDigits:Math.log10(divisor)});
  const money=(v:number)=>number.format(v/divisor)+" "+currency;
  const base=opening.trim()?Number(opening.replace(",",".")):0;
  const valid=Number.isFinite(base)&&Math.abs(base)<=1e10;
  const start=valid?Math.round(base*divisor):0;
  const net=income-expense;
  const monthly=Array.from({length:13},(_,i)=>start+Math.round(i*(net+offset*divisor)/12));
  const points=monthly.map((_,i)=>start+Math.round((Math.floor(i/3)*3*(income+offset*divisor)-i*expense)/12));
  const low=Math.min(...points,...monthly),high=Math.max(...points,...monthly);
  const pad=Math.max((high-low)*.18,100);
  const y=(v:number)=>152-138*(v-low+pad)/(high-low+2*pad);
  const x=(i:number)=>12+i*46;
  const line=points.map((v,i)=>(i?"L":"M")+x(i)+" "+y(v)).join(" ");
  const reference=monthly.map((v,i)=>(i?"L":"M")+x(i)+" "+y(v)).join(" ");
  const scale=Math.max(Math.abs(income),Math.abs(expense),1);
  const link=(key:string)=>"/dashboard/finance?work="+key+"&yearId="+encodeURIComponent(year)+"#finance-work";
  return <div className={s.season}>
    <div className={s.metrics}>
      {[[draft?"Budgetentwurf":"Budget",net],["Ergebnis bisher",actual],["Prognose",forecast]].map(([label,v])=>
        <div key={label as string}><small>{label}</small><strong>{typeof v==="number"?money(v):"—"}</strong></div>)}
    </div>
    <div className={s.pair}>
      <section>
        <header><h2>Liquidität</h2><span>Simulation</span></header>
        <small>Ausgaben monatlich · kein Bankstand</small>
        {valid ? <>
          <div className={s.readout}>{opening.trim()?"Quartalsmodell · Saldo":"Quartalsmodell · Veränderung"} · {month===0?"Start":"Monat "+month} <b>{money(points[month])}</b></div>
          <svg viewBox="0 0 576 182" role="img" aria-label={"Modellrechnung von "+money(start)+" bis "+money(points[12])}>
            <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#16816f" stopOpacity=".22"/><stop offset="1" stopColor="#16816f" stopOpacity=".01"/></linearGradient></defs>
            {[16,60,104,150].map(v=><path key={v} d={"M12 "+v+"H564"} stroke="var(--border)" strokeDasharray="3 5"/>)}
            <path d={line+"L564 152H12Z"} fill={"url(#"+id+")"}/>
            <path d={line} stroke="#147766" strokeWidth="3" strokeLinejoin="round" fill="none"/>
            <path d={reference} stroke="#ad531e" strokeDasharray="7 5" strokeWidth="2.4" fill="none"/>
            <line x1={x(month)} x2={x(month)} y1="8" y2="169" stroke="currentColor" strokeOpacity=".24" strokeDasharray="3 4"/>
            {points.map((v,i)=><circle key={i} cx={x(i)} cy={y(v)} r={month===i?7:4} fill={month===i?"#a3501a":"#157766"} stroke="white" strokeWidth="2"/>)}
            {[0,3,6,9,12].map(i=><text key={i} x={x(i)} y="177" fontSize="17" textAnchor="middle" fill="currentColor">{i}</text>)}
          </svg>
          <div className={s.legend}><span>━━ Eingang zum Quartalsende</span><span>┅ Monatlich</span></div>
          <input aria-label="Monat der Simulation" type="range" min="0" max="12" value={month} onChange={e=>setMonth(+e.target.value)}/>
        </>:<p role="alert">Startsaldo prüfen</p>}
        <div className={s.model}>
          <label>Startsaldo ({currency})<input inputMode="decimal" value={opening} placeholder="Optional" onChange={e=>setOpening(e.target.value)}/></label>
          <label>Einnahmen pro Saison<select value={offset} onChange={e=>setOffset(+e.target.value)}>{[-10000,-5000,0,5000,10000].map(v=><option key={v} value={v}>{v===0?"Wie budgetiert":(v>0?"+":"")+number.format(v)+" "+currency}</option>)}</select></label>
        </div>
      </section>
      <section>
        <header><h2>{season}</h2><Link href={link("budget")} prefetch={false}>Budget öffnen</Link></header>
        <small>{draft?"Entwurf · noch nicht genehmigt":"Genehmigtes Budget"}</small>
        {[income,expense].map((v,i)=><div className={s.barRow} key={i}>
          <div>{i?"Ausgaben":"Einnahmen"} <b>{money(v)}</b></div>
          <div aria-hidden="true"><i style={{width:100*Math.abs(v)/scale+"%",background:i?"linear-gradient(90deg,#ad531e,#e39659)":"linear-gradient(90deg,#116957,#40ad98)"}}/></div>
        </div>)}
        <div className={s.balance}>Geplantes Ergebnis <strong>{money(net)}</strong></div>
        <p className={s.low}>Tiefpunkt im Quartalsmodell <b>{money(Math.min(...points.slice(1)))}</b></p>
        {canForecast && <Link prefetch={false} href={link("forecast")}>{forecast==null?"Prognose erfassen":"Prognose öffnen"} →</Link>}
      </section>
    </div>
  </div>;
}
