"use client";
import { useFinanceRange } from "@/components/admin/finance/useFinanceRange";

import { useTranslations } from "next-intl";
import Link from "next/link";
import type { CommitmentPeriod } from "@/lib/finance/commitment/commitment-periods";
import { formatFinanceMoneyMinor } from "@/lib/finance/presentation/finance-money-presentation";
import style from "../planning.module.css";
import { cn } from "@/lib/cn";
import {
  FINANCE_SUMMARY_STRIP_SURFACE_CLASS,
} from "@/lib/finance/finance-workspace-surfaces";

type TranslateFn = (key: string) => string;

export type FinanceCommitmentSummarySegmentsProps = {
  periods?:CommitmentPeriod[];
  locale?:string;
  yearId?: string|null;
  pendingCount: number;
  activeCount: number;
  draftCount: number;
  canApprove: boolean;
  activeAmountLabel: string | null;
  activeAmountFormatted: string | null;
  t: TranslateFn;
};

export function FinanceCommitmentSummarySegments({
  periods=[],
  locale="de-CH",
  yearId,
  pendingCount,
  activeCount,
  draftCount,
  canApprove,
  activeAmountLabel,
  activeAmountFormatted,
  t,
}: FinanceCommitmentSummarySegmentsProps) {
  const hub = useTranslations("Finance.financeHub");
  const month = new Intl.DateTimeFormat(locale,{year:"numeric",month:"short",timeZone:"UTC"});
  const period=useFinanceRange(periods.map(p=>p.month),locale,hub("paymentMonths"));
  const currencies = Array.from(new Set(periods.map(p=>p.currency)));
  const pendingHref =
    canApprove && pendingCount > 0 ? "/dashboard/finance/commitments/approvals" + (yearId ? "?yearId=" + encodeURIComponent(yearId) : "") : undefined;

  return (
    <div data-finance-commitment-status-summary className={cn(FINANCE_SUMMARY_STRIP_SURFACE_CLASS, style.expenses)}>
      <div className="flex flex-wrap gap-x-5 gap-y-2 px-4 py-3 text-sm">
        <span className="text-[var(--muted)]">{t("summaryDrafts")} <b className="ms-1 tabular-nums text-[var(--foreground)]">{draftCount}</b></span>
        <span className="text-[var(--muted)]">{t("summaryPending")} <b className="ms-1 tabular-nums text-[var(--foreground)]">{pendingCount}</b></span>
        <span className="text-[var(--muted)]">{t("summaryActive")} <b className="ms-1 tabular-nums text-[var(--foreground)]">{activeCount}</b></span>
      </div>
      {pendingHref && <Link className="inline-flex min-h-11 items-center px-4 text-sm font-medium" href={pendingHref} data-finance-commitment-approval-inbox-link>
        {t("summaryPendingOpenApprovals")} · {pendingCount} ↗
      </Link>}
      {currencies.length>0 && period.control}
      {currencies.map(currency=>{
        const items=periods.filter(p=>p.currency===currency&&(!p.month||period.contains(p.month)));
        const max=Math.max(1,...items.map(p=>Math.abs(p.amountMinor)));
        return <details key={currency} className={style.months}>
          <summary>{hub("paymentMonths")} · {currency}
            {(period.active||currencies.length>1) && <b>{formatFinanceMoneyMinor(items.filter(p=>!period.active||p.month).reduce((n,p)=>n+p.amountMinor,0),currency,locale)}</b>}
          </summary>
          {items.map(p=><div key={p.month??"missing"}>
            <span>{p.month ? month.format(new Date(p.month+"-01T00:00:00Z")) : hub("undated")+(period.active?" · separat":"")} · {p.count}</span>
            <i aria-hidden><i style={{width:100*Math.abs(p.amountMinor)/max+"%"}}/></i>
            <strong>{formatFinanceMoneyMinor(p.amountMinor,currency,locale)}</strong>
          </div>)}
        </details>;
      })}
      {activeAmountLabel && activeAmountFormatted ? (
        <p className="border-t border-[var(--sce-surface-border-subtle)]/80 px-4 py-2 text-xs text-[var(--muted)] sm:px-5">
          <span className="font-semibold tabular-nums text-[var(--foreground)]">
            {activeAmountFormatted}
          </span>
          <span className="ms-2">{activeAmountLabel}</span>
        </p>
      ) : null}
    </div>
  );
}
