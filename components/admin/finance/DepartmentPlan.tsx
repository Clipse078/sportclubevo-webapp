"use client";
import { lazy, Suspense, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { AllocationState, Distribution } from "@/lib/finance/budget/allocations";
import s from "./budgetPlannerShell.module.css";

export type DepartmentPlanProps = {
  expenses: number;
  currency: string;
  locale: string;
  version: string;
  readOnly?: boolean;
  pending?: boolean;
  load?: (id: string) => Promise<AllocationState>;
  persist?: (
    id: string,
    revision: number,
    total: number,
    rows: Distribution,
  ) => Promise<{ rows: Distribution; revision: number } | { error: string }>;
  onDirty?: (value: boolean) => void;
};


const Editor = lazy(() => import("./DepartmentPlanEditor").then(m => ({default:m.DepartmentPlanEditor})));

/** Render the approved disclosure immediately; load allocation validation, graph
 * and editor code only when requested. Keep the same disclosure and editor
 * instance so closing it never loses unsaved changes or keyboard focus. */
export function DepartmentPlan(props: DepartmentPlanProps) {
  const [requested, setRequested] = useState(!props.load);
  const [opened, setOpened] = useState(false);
  const number = new Intl.NumberFormat(props.locale, props.expenses % 100 ? {
    minimumFractionDigits:2,maximumFractionDigits:2
  } : {maximumFractionDigits:2}).format(props.expenses / 100);
  return <details data-finance-budget-planner className={s.plan} onToggle={e => {
    setOpened(e.currentTarget.open);
    if(e.currentTarget.open)setRequested(true);
  }}>
    <summary><ChevronDown size={18} aria-hidden /> Ausgaben nach Abteilung <span>{number} {props.currency}</span></summary>
    {requested && <Suspense fallback={<p role="status">Aufteilung wird geladen …</p>}><Editor {...props} open={opened}/></Suspense>}
  </details>;
}
