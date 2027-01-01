"use client";

import { CalendarRange, ChevronDown } from "lucide-react";

// Same-page, native fragment navigation. No route fetch, data loader,
// draft reset or additional authorization is implied by either destination.
export function BudgetFundingJumpLinks({label,seasonLabel,crossYearLabel,onSeasonIntent,onCrossYearIntent}:{
  label:string;seasonLabel:string;crossYearLabel:string;onSeasonIntent?:()=>void;onCrossYearIntent?:()=>void;
}) {
  const linkClass="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold text-[var(--foreground)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]";
  return <nav aria-label={label} className="flex flex-wrap gap-2">
    <a href="#finance-season-funding" className={linkClass} onFocus={onSeasonIntent} onPointerEnter={onSeasonIntent}>
      <CalendarRange size={17} className="shrink-0" aria-hidden="true"/>
      <span className="min-w-0 break-words">{seasonLabel}</span>
      <ChevronDown size={16} className="shrink-0" aria-hidden="true"/>
    </a>
    <a href="#finance-cross-year-funding" className={linkClass} onFocus={onCrossYearIntent} onPointerEnter={onCrossYearIntent}>
      <CalendarRange size={17} className="shrink-0" aria-hidden="true"/>
      <span className="min-w-0 break-words">{crossYearLabel}</span>
      <ChevronDown size={16} className="shrink-0" aria-hidden="true"/>
    </a>
  </nav>;
}
