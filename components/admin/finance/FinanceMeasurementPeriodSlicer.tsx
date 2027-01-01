"use client";

import { cn } from "@/lib/cn";
import {
  SCE_FORM_CONTROL_MICRO_UX_FOCUS_RING_CLASS,
  SCE_FORM_CONTROL_MICRO_UX_MARKERS,
} from "@/lib/design-system/sce-form-control-micro-ux";
import type {
  FinanceMonthSlicerOption,
  FinanceQuarterSlicerOption,
} from "@/lib/finance/actual/finance-measurement-period-slicer";
import { FinancePeriod } from "./FinancePeriod";
import s from "./financePeriod.module.css";

type MonthSlicerProps = {
  locale?: string;
  options: FinanceMonthSlicerOption[];
  startIndex: number;
  endIndex: number;
  onRangeChange: (startIndex: number, endIndex: number) => void;
  ariaLabel: string;
  selectedRangeAriaLabel: string;
  disabled?: boolean;
};

type QuarterSlicerProps = {
  options: FinanceQuarterSlicerOption[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  ariaLabel: string;
  useCompactLabels: boolean;
  disabled?: boolean;
};

const SLICER_SCROLL_CLASS =
  "min-w-0 max-w-full overflow-x-auto overscroll-x-contain [-ms-overflow-style:none] [scrollbar-width:thin]";

const SLICER_ROW_CLASS = "flex min-w-0 flex-wrap gap-2 p-1";

function slicerButtonClass(selected: boolean, inRange: boolean): string {
  return cn(
    "min-h-11 min-w-0 max-w-full flex-auto rounded-xl border px-2.5 py-2 text-sm font-medium tabular-nums [overflow-wrap:anywhere] motion-safe:transition-colors sm:px-3",
    SCE_FORM_CONTROL_MICRO_UX_FOCUS_RING_CLASS,
    "disabled:cursor-not-allowed disabled:opacity-50",
    selected
      ? "border-[color-mix(in_srgb,var(--sce-accent)_45%,var(--border-strong))] bg-[color-mix(in_srgb,var(--sce-accent)_14%,var(--surface))] text-[var(--foreground)] shadow-sm"
      : inRange
        ? "border-[color-mix(in_srgb,var(--sce-accent)_28%,var(--border))] bg-[color-mix(in_srgb,var(--sce-accent)_8%,var(--surface))] text-[var(--foreground)]"
        : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]",
  );
}

export function FinanceMonthPeriodSlicer({
  locale="de-CH",
  options,
  startIndex,
  endIndex,
  onRangeChange,
  ariaLabel,
  selectedRangeAriaLabel,
  disabled = false,
}: MonthSlicerProps) {
  const keys=options.map(m=>m.startDateIso.slice(0,7));
  if (!keys.length) return null;
  return (
    <fieldset disabled={disabled} className={s.period} aria-label={ariaLabel} data-finance-month-slicer>
      <span className="sr-only">{selectedRangeAriaLabel}</span>
      <FinancePeriod key={keys[0]} keys={keys} locale={locale} cutoff={null}
        start={keys[startIndex]} end={keys[endIndex]}
        update={(a,b)=>onRangeChange(a?keys.indexOf(a):0,b?keys.indexOf(b):keys.length-1)}/>
    </fieldset>
  );
}

export function FinanceQuarterPeriodSlicer({
  options,
  selectedIndex,
  onSelect,
  ariaLabel,
  useCompactLabels,
  disabled = false,
}: QuarterSlicerProps) {
  return (
    <div
      className={SLICER_SCROLL_CLASS}
      data-finance-quarter-slicer
      {...{ [SCE_FORM_CONTROL_MICRO_UX_MARKERS.SEGMENTED_CONTROL]: "true" }}
    >
      <div role="radiogroup" aria-label={ariaLabel} className={SLICER_ROW_CLASS}>
        {options.map((option) => {
          const selected = option.index === selectedIndex;
          return (
            <button
              key={option.index}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              data-finance-quarter-index={option.index}
              title={option.label}
              onClick={() => onSelect(option.index)}
              className={slicerButtonClass(selected, false)}
            >
              {useCompactLabels ? option.compactLabel : option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
