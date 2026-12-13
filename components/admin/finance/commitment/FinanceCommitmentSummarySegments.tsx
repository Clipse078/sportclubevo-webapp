"use client";
import { useFinanceRange } from "@/components/admin/finance/useFinanceRange";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import Link from "next/link";
import { Clock3, FileEdit, CircleDot } from "lucide-react";
import type { CommitmentPeriod } from "@/lib/finance/commitment/commitment-periods";
import { formatFinanceMoneyMinor } from "@/lib/finance/presentation/finance-money-presentation";
import style from "../planning.module.css";
import { cn } from "@/lib/cn";
import {
  FINANCE_SUMMARY_STRIP_GRID_CLASS,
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

function Segment({
  icon,
  label,
  count,
  accent,
  href,
  linkLabel,
  dataAttr,
}: {
  icon: ReactNode;
  label: string;
  count: number;
  accent?: "attention" | "default";
  href?: string;
  linkLabel?: string;

  dataAttr?: string;
}) {
  const inner = (
    <div className="flex min-w-0 items-center gap-2.5">
      <span
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-sm,0.25rem)]",
          accent === "attention" && count > 0
            ? "bg-[var(--sce-warning-light)] text-[var(--sce-color-status-warning)]"
            : "bg-[var(--surface-2)]/70 text-[var(--muted)]",
        )}
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div
          className={cn(
            "text-[0.6875rem] font-medium leading-tight",
            accent === "attention" && count > 0
              ? "text-[var(--foreground)]"
              : "text-[var(--muted)]",
          )}
        >
          {label}
        </div>
        <div className="text-lg font-semibold tabular-nums leading-none tracking-tight text-[var(--foreground)]">
          {count}

        </div>
      </div>
    </div>
  );

  const className = cn(
    "min-w-0 px-3 py-2 sm:px-4 sm:py-2.5",
    accent === "attention" &&
      count > 0 &&
      "bg-[var(--sce-warning-light)]/15 sm:rounded-none",
    href && count > 0 && "transition-colors hover:bg-[var(--surface-2)]/50",
  );

  if (href && count > 0) {
    return (
      <Link
        href={href}
        className={className}
        data-finance-commitment-summary-segment={dataAttr}
        data-finance-commitment-approval-inbox-link={dataAttr === "pending" && linkLabel ? true : undefined}
        aria-label={(linkLabel ?? label) + " · " + count}
        title={linkLabel}
      >
        {inner}
      </Link>
    );
  }

  return (
    <div className={className} data-finance-commitment-summary-segment={dataAttr}>
      {inner}
    </div>
  );
}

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
  const filters=(lifecycle:string)=>"/dashboard/finance/commitments?"+new URLSearchParams({lifecycle,...(yearId?{yearId}:{}),...(lifecycle==="SUBMITTED"?{approval:"PENDING"}:{})}).toString()
  const pendingHref =
    canApprove && pendingCount > 0 ? "/dashboard/finance/commitments/approvals" + (yearId ? "?yearId=" + encodeURIComponent(yearId) : "") : undefined;

  return (
    <div
      className={cn(FINANCE_SUMMARY_STRIP_SURFACE_CLASS, style.expenses)}
      data-finance-commitment-status-summary
    >
      <div className={FINANCE_SUMMARY_STRIP_GRID_CLASS}>
        <Segment
          dataAttr="pending"
          icon={<Clock3 className="h-3.5 w-3.5" strokeWidth={2} />}
          label={t("summaryPending")}
          count={pendingCount}
          accent={pendingCount > 0 ? "attention" : "default"}
          href={pendingHref??filters("SUBMITTED")}
          linkLabel={pendingHref ? t("summaryPendingOpenApprovals") : undefined}
        />
        <Segment
          href={filters("ACTIVE")} dataAttr="active"
          icon={<CircleDot className="h-3.5 w-3.5" strokeWidth={2} />}
          label={t("summaryActive")}
          count={activeCount}
        />
        <Segment
          href={filters("DRAFT")} dataAttr="drafts"
          icon={<FileEdit className="h-3.5 w-3.5" strokeWidth={2} />}
          label={t("summaryDrafts")}
          count={draftCount}
        />
      </div>
      {period.control}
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
