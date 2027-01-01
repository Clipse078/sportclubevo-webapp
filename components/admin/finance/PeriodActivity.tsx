"use client";
import { useTranslations } from "next-intl";
import { ChartColumnIncreasing, ChevronDown } from "lucide-react";
import { formatFinanceManagementMoneyMinor } from "@/lib/finance/presentation/finance-money-presentation";
import { trendWindow, type Trends } from "@/lib/finance/reporting/overview-trends";
import { useFinanceRange } from "./useFinanceRange";
import s from "./financePeriod.module.css";

type Props = { data:Trends; locale:string; currency:string; year:string };
export function PeriodActivity({data,locale,currency,year}:Props) {
  const t=useTranslations("Finance.overview.charts");
  const labels:Record<string,string[]> = {
    de:["Ist-Buchungen","Nur diese Auswertung wird gefiltert. Die Jahreswerte bleiben unverändert.","Konten"],
    en:["Actual entries","Only this breakdown is filtered. Annual values stay unchanged.","Accounts"],
    fr:["Écritures réelles","Le filtre concerne uniquement cette analyse. Les valeurs annuelles restent inchangées.","Comptes"],
    it:["Movimenti effettivi","Il filtro riguarda solo questa analisi. I valori annuali restano invariati.","Conti"],
  };
  const [label,note,accounts]=labels[locale.slice(0,2)]??labels.en;
  const period=useFinanceRange(data.series.map(x=>x.key),locale,label+" · "+year);
  const {rows,series}=trendWindow(data,period.start,period.end);
  const posted=series.flatMap(m=>m.current??[]);
  const money=(n:number)=>formatFinanceManagementMoneyMinor(n,currency,locale);
  const booked=rows.filter(r=>Object.keys(r.monthly).length).sort((a,b)=>Math.abs(b.actual)-Math.abs(a.actual));
  const peak=Math.max(1,...booked.map(r=>Math.abs(r.actual)));
  return <section className={s.activity} aria-label={label}>
    {period.control??<b>{label} · {year}</b>}
    <div className={s.kpis} aria-live="polite">
      {(["incomeMinor","expenseMinor","resultMinor"] as const).map((key,i)=>{
        const value=posted.reduce((sum,p)=>sum+p[key],0);
        return <div key={key}><small>{[t("income"),t("expenses"),t("net")][i]}</small>
          <strong data-change={i===2&&value!==0?(value>0?"gain":"loss"):undefined}>{posted.length?money(value):"—"}</strong></div>
      })}
      <details>
        <summary><ChartColumnIncreasing size={16}/>{accounts} · {booked.length}<ChevronDown size={15}/></summary>
        <div className={s.breakdown}>
          {booked.map(r=><div key={r.id}><span>{r.name}<small>{r.group} · {r.income?t("income"):t("expenses")}</small></span>
            <b>{money(r.actual)}</b><i data-income={r.income} style={{width:Math.abs(r.actual)*100/peak+"%"}}/></div>)}
        </div>
      </details>
    </div>
    <small>{posted.length?"":t("missing")+" · "}{note}</small>
  </section>;
}
