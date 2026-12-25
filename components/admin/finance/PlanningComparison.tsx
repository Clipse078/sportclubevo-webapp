"use client";

import { LineTools } from "./PlanningLineTools";
import { PlanningEntry, type Editors, type Edit } from "./PlanningEntry";
import { Fragment, useState, useSyncExternalStore } from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight, ArrowUpRight, CalendarDays } from "lucide-react";
import type { SerializedFinanceManagementPnlReadModel as Model, SerializedManagementPnlTreeNode as Node } from "@/lib/finance/presentation/serialize-management-pnl-read-model";
import { getFinanceMoneyPresentationFormatters, iso4217MinorUnitsPerMajor } from "@/lib/finance/presentation/finance-money-presentation";
import s from "./planning.module.css";

type Measures = Pick<Model["managementResult"], "approvedBudget" | "actual" | "currentForecast">;
const columns = ["approvedBudget", "actual", "currentForecast"] as const;

const narrow = "(max-width: 800px)";
function subscribeWidth(update:()=>void) {
  const query = window.matchMedia?.(narrow);
  query?.addEventListener("change",update);
  return ()=>query?.removeEventListener("change",update);
}

function YearPicker({years, current}: {years: {id:string;name:string}[]; current:string}) {
  const router=useRouter();
  const t=useTranslations("Finance.financeHub");
  return <select aria-label={t("year")} value={current} onChange={e=>router.push("/dashboard/finance?work=planning&yearId="+encodeURIComponent(e.target.value)+"#finance-work")}>
    {!current && <option value="" disabled>{t("year")}</option>}
    {years.map(y=><option key={y.id} value={y.id}>{y.name}</option>)}
  </select>;
}

export function PlanningComparison({ model, locale, years=[],manage=false,editors={budget:null,forecast:null,actual:null} }: { editors?:Editors; manage?:boolean; model: Model; locale: string; years?: {id:string;name:string}[] }) {
  const t = useTranslations("Finance");
  const [edit,setEdit]=useState<Edit|null>(null);
  const [parent,chooseParent]=useState("");
  const [approved,setApproved]=useState(false);
  const de=locale.startsWith("de");
  const draft=editors.budget?.version&&!editors.budget.locked?editors.budget:null;
  const mobile = useSyncExternalStore(subscribeWidth,()=>window.matchMedia?.(narrow).matches ?? false,()=>false);
  const [selection, fold] = useState<Set<string> | null>(null);
  const folded = selection ?? new Set(mobile ? ["INCOME","EXPENSE"] : []);
  const currency = model.baseCurrency;
  const year = years.length>1 || (!model.financeYearId && years.length) ? <YearPicker years={years} current={model.financeYearId}/> : model.financeYearName;
  if (!currency || !model.financeYearId || model.availability === "NO_STRUCTURE")
    return <section className={s.panel}><header className={s.toolbar}>{year}<p>{t("financeHub.unavailable")}</p></header></section>;
  const fmt = getFinanceMoneyPresentationFormatters(currency, locale);
  const divisor = iso4217MinorUnitsPerMajor(currency);
  const format = (n: number) => (fmt.fractionalMajorNumber ?? fmt.wholeMajorNumber)
    .format(n / divisor);
  const headings = [t("nav.budget"), t("nav.actuals"), t("nav.forecast"), t("financeHub.delta")];
  const values = (row: Measures) => {
    const [budget, actual, forecast] = columns.map(k =>
      model.sourceVisibility[k] && model[k].availability === "AVAILABLE" &&
      row[k].availability === "AVAILABLE" ? row[k].amountMinor : null);
    return [budget, actual, forecast, budget == null || forecast == null ? null : forecast - budget];
  };
  const sections = [model.incomeSection, model.expenseSection];
  const rows: { id:string; name:string; level:number; amounts:(number|null)[]; expense:boolean;
    node?:Node; group:boolean; href?:string; hidden:boolean }[] = [];
  const report = "/dashboard/finance/reports?yearId=" + encodeURIComponent(model.financeYearId);
  function visit(nodes:Node[], parent:string, level:number, expense:boolean, hidden:boolean) {
    for (const n of nodes) {
      const id = parent + "/" + (n.kind === "account" ? n.accountId : n.kind === "reporting_group" ? n.groupId : n.residualGroupId);
      const children = n.kind === "account" ? [] : n.kind === "reporting_group" ? n.children : n.accounts;
      rows.push({node:n,id, level, expense, hidden, group:children.length > 0, amounts:values(n),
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
  if(draft&&!approved){
    const apply=(amounts:(number|null)[],budget:number|null)=>{
      amounts[0]=budget;
      const forecast=amounts[2];
      amounts[3]=forecast==null||budget==null?null:forecast-budget;
    };
    const stack:typeof rows=[];
    const sums=new Map<string,number>();
    for(const row of rows){
      stack.length=row.level;
      if(row.node?.kind==="account"){
        const amount=draft.all[row.node.accountId]??null;
        apply(row.amounts,amount);
        if(amount!=null)for(const parent of stack)sums.set(parent.id,(sums.get(parent.id)??0)+amount);
      }
      stack.push(row);
    }
    for(const row of rows)if(row.node?.kind!=="account")apply(row.amounts,sums.get(row.id)??null);
    apply(totals,sums.size?(sums.get("INCOME")??0)-(sums.get("EXPENSE")??0):null);
  }
  const max = Math.max(1,...rows.map(r=>Math.abs(r.amounts[3] ?? 0)),Math.abs(totals[3] ?? 0));
  const groups = rows.filter(r=>r.group).map(r=>r.id);
  function cells(amounts:(number|null)[], expense:boolean,account?:{id:string;name:string}) {
    return amounts.map((amount,i)=>{
      const delta = i===3 && amount != null && amount!==0;
      const editable=account&&(i===0?(!draft||!approved)&&editors.budget?.lines:i===1?editors.actual:i===2?editors.forecast?.lines:null);
      if(account&&editable&&Object.hasOwn(editable,account.id))return <td key={i} data-label={headings[i]}>
        <button type="button" className={s.amount} aria-label={headings[i]+" · "+account.name+" · "+(amount==null?"+":format(amount))}
          aria-expanded={edit?.id===account.id&&edit.column===i}
          disabled={!!edit} onClick={()=>setEdit({...account,column:i})}>
          {amount==null?"＋":format(amount)}<span aria-hidden> ✎</span>
        </button>
      </td>;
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
  const target=rows.find(r=>r.id===parent);
  const node=target?.node;
  return <section className={s.ledger}>
    <header className={s.toolbar}>
      <div><h2><CalendarDays size={18} aria-hidden/>{year}</h2>
        <small>{t("financeHub.amounts")} {currency} · {draft&&!approved?(de?"Budgetentwurf":"Draft budget"):({de:"Nur genehmigte Budgets",en:"Approved budgets only",fr:"Budgets approuvés uniquement",it:"Solo budget approvati"} as Record<string,string>)[locale.slice(0,2)]??"Approved budgets only"}</small></div>
      {draft&&<button type="button" disabled={!!edit} onClick={()=>setApproved(!approved)}>{approved?(de?"Entwurf bearbeiten":"Edit draft"):(de?"Genehmigte Werte":"Approved values")}</button>}
      {!!groups.length && <button type="button" disabled={!!edit} onClick={()=>fold(new Set(folded.size ? [] : groups))}>
        {t(folded.size ? "financeHub.expand" : "financeHub.collapse")}</button>}
    </header>

    {manage&&<div id="new-plan-line" className={s.newLine}>
      <label>{de?"Unterposition für":"Add line under"} <select value={parent} onChange={ev=>chooseParent(ev.target.value)}>
        <option value="">{de?"Konto wählen":"Select account"}</option>
        {rows.map(r=>r.node&&r.node.kind!=="unassigned_residual"&&<option key={r.id} value={r.id}>{r.name}</option>)}
      </select></label>
      {target&&node&&node.kind!=="unassigned_residual"&&<LineTools key={parent} adding name={target.name} expense={target.expense} group={node.kind==="reporting_group"} id={node.kind==="account"?node.accountId:node.groupId}/>}
      <a href="#finance-work" onClick={()=>chooseParent("")}>{de?"Schliessen":"Close"}</a>
    </div>}
    <div className={s.resultStrip}>{totals.slice(0,3).map((value,i)=><div key={i}><small>{headings[i]}</small><strong data-positive={i===2&&value!=null&&value>0}>{value==null?"—":(value>0?"+":"")+format(value)}</strong></div>)}</div>
    <div className={s.tableCard}><table className={s.matrix} aria-label={t("financeHub.comparison")}>
      <thead><tr><th scope="col">{t("financeHub.accounts")}</th>{headings.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.filter(r=>!r.hidden).map(r=>
        <Fragment key={r.id}><tr data-section={r.level===0} data-flow={r.level===0?(r.expense?"expense":"income"):undefined}>
          <th scope="row" style={{paddingInlineStart:16+Math.min(4,r.level)*16}}>
            <div className={s.accountRow}>{r.group ? <button type="button" disabled={!!edit} aria-expanded={!folded.has(r.id)} onClick={()=>{
              const next = new Set(folded);
              if (!next.delete(r.id)) next.add(r.id);
              fold(next);
            }}><ChevronRight size={15} aria-hidden/>{r.name}</button> :
            r.href ? <Link href={r.href}>{r.name}<ArrowUpRight size={13} aria-hidden/></Link> : r.name}
          {manage && r.node && r.node.kind!=="unassigned_residual" && <LineTools
              name={r.name} expense={r.expense} group={r.node.kind==="reporting_group"}
              id={r.node.kind==="account"?r.node.accountId:r.node.groupId}/>}
          </div></th>{cells(r.amounts,r.expense,r.node?.kind==="account"?{id:r.node.accountId,name:r.name}:undefined)}
        </tr>
        {edit&&r.node?.kind==="account"&&edit.id===r.node.accountId&&<tr className={s.editRow}><td colSpan={5}>
          <PlanningEntry key={edit.id+":"+edit.column} edit={edit} editors={editors} close={()=>setEdit(null)} year={model.financeYearId!} currency={currency} divisor={divisor} de={de} label={headings[edit.column]!}/>
        </td></tr>}</Fragment>)}</tbody>
      <tfoot><tr><th scope="row">{t("financeHub.result")}</th>{cells(totals,false)}</tr></tfoot>
    </table></div>
    {rows.some(r=>r.amounts.includes(null)) && <small>— {t("financeHub.missing")}</small>}
  </section>;
}
