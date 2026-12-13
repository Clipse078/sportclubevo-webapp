"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight, ArrowUpRight, CalendarDays } from "lucide-react";
import type { SerializedFinanceManagementPnlReadModel as Model, SerializedManagementPnlTreeNode as Node } from "@/lib/finance/presentation/serialize-management-pnl-read-model";
import { getFinanceMoneyPresentationFormatters, iso4217MinorUnitsPerMajor } from "@/lib/finance/presentation/finance-money-presentation";
import s from "./planning.module.css";

type Measures = Pick<Model["managementResult"], "approvedBudget" | "actual" | "currentForecast">;
const columns = ["approvedBudget", "actual", "currentForecast"] as const;

export function PlanningComparison({ model, locale }: { model: Model; locale: string }) {
  const t = useTranslations("Finance");
  const [folded, fold] = useState<Set<string>>(new Set());
  const currency = model.baseCurrency;
  if (!currency || !model.financeYearId || model.availability === "NO_STRUCTURE")
    return <p className={s.panel}>{t("financeHub.unavailable")}</p>;
  const fmt = getFinanceMoneyPresentationFormatters(currency, locale);
  const format = (n: number) => (fmt.fractionalMajorNumber ?? fmt.wholeMajorNumber)
    .format(n / iso4217MinorUnitsPerMajor(currency));
  const headings = [t("nav.budget"), t("nav.actuals"), t("nav.forecast"), t("financeHub.delta")];
  const values = (row: Measures) => {
    const [budget, actual, forecast] = columns.map(k =>
      model.sourceVisibility[k] && model[k].availability === "AVAILABLE" &&
      row[k].availability === "AVAILABLE" ? row[k].amountMinor : null);
    return [budget, actual, forecast, budget == null || forecast == null ? null : forecast - budget];
  };
  const sections = [model.incomeSection, model.expenseSection];
  const rows: { id:string; name:string; level:number; amounts:(number|null)[]; expense:boolean;
    group:boolean; href?:string; hidden:boolean }[] = [];
  const report = "/dashboard/finance/reports?yearId=" + encodeURIComponent(model.financeYearId);
  function visit(nodes:Node[], parent:string, level:number, expense:boolean, hidden:boolean) {
    for (const n of nodes) {
      const id = parent + "/" + (n.kind === "account" ? n.accountId : n.kind === "reporting_group" ? n.groupId : n.residualGroupId);
      const children = n.kind === "account" ? [] : n.kind === "reporting_group" ? n.children : n.accounts;
      rows.push({id, level, expense, hidden, group:children.length > 0, amounts:values(n),
        name:n.kind === "unassigned_residual" ? t("financeHub.unassigned") : n.name,
        href:n.kind === "account" ? report + "&account=" + encodeURIComponent(n.accountId) : undefined});
      visit(children,id,level+1,expense,hidden || folded.has(id));
    }
  }
  sections.forEach((section,i)=>{
    const id = section.semantic;
    rows.push({ id, level:0, amounts:values(section.sectionTotal), expense:i===1, hidden:false,
      group:section.nodes.length>0, name:t(i ? "explore.expense" : "explore.income") });
    visit(section.nodes,id,1,i===1,folded.has(id));
  });
  const totals = values(model.managementResult);
  const max = Math.max(1,...rows.map(r=>Math.abs(r.amounts[3] ?? 0)),Math.abs(totals[3] ?? 0));
  const groups = rows.filter(r=>r.group).map(r=>r.id);
  function cells(amounts:(number|null)[], expense:boolean) {
    return amounts.map((amount,i)=>{
      const delta = i===3 && amount != null && amount!==0;
      return <td key={i} data-label={headings[i]}>
        <span data-tone={delta ? ((amount>0)!==expense ? "good":"bad") : undefined}>
          {amount == null ? <span aria-label={t("financeHub.missing")}>—</span> :
            (delta && amount>0 ? "+" : "") + format(amount)}
          {i===3 && amount!=null && <i className={s.axis} aria-hidden>
            <i style={{left:50+Math.min(0,amount/max)*50+"%",width:Math.abs(amount/max)*50+"%"}}/>
          </i>}
        </span>
      </td>;
    });
  }
  return <section className={s.panel}>
    <header className={s.toolbar}>
      <div><h2><CalendarDays size={18} aria-hidden/>{model.financeYearName}</h2>
        <small>{t("financeHub.amounts")} {currency} · {t("financeHub.delta")}</small></div>
      {!!groups.length && <button type="button" onClick={()=>fold(new Set(folded.size ? [] : groups))}>
        {t(folded.size ? "financeHub.expand" : "financeHub.collapse")}</button>}
    </header>
    <table className={s.matrix} aria-label={t("financeHub.comparison")}>
      <thead><tr><th scope="col">{t("financeHub.accounts")}</th>{headings.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.filter(r=>!r.hidden).map(r=>
        <tr key={r.id} data-section={r.level===0}>
          <th scope="row" style={{paddingInlineStart:16+Math.min(4,r.level)*16}}>
            {r.group ? <button type="button" aria-expanded={!folded.has(r.id)} onClick={()=>{
              const next = new Set(folded);
              if (!next.delete(r.id)) next.add(r.id);
              fold(next);
            }}><ChevronRight size={15} aria-hidden/>{r.name}</button> :
            r.href ? <Link href={r.href}>{r.name}<ArrowUpRight size={13} aria-hidden/></Link> : r.name}
          </th>{cells(r.amounts,r.expense)}
        </tr>)}</tbody>
      <tfoot><tr><th scope="row">{t("financeHub.result")}</th>{cells(totals,false)}</tr></tfoot>
    </table>
    {rows.some(r=>r.amounts.includes(null)) && <small>— {t("financeHub.missing")}</small>}
  </section>;
}
