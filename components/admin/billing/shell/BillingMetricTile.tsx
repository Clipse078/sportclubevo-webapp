import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type BillingMetricTileProps = {
  label: string;
  value: string;
  hint?: string;
  icon?: ReactNode;
  className?: string;
};

export default function BillingMetricTile({
  label,
  value,
  hint,
  icon,
  className,
}: BillingMetricTileProps) {
  return (
    <div
      className={cn(
        "relative min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm [overflow-wrap:anywhere]",
        className,
      )}
    >
      <div className="min-w-0">
        <div>
          <p className={cn("text-sm font-medium leading-5 text-[var(--text-2)]", icon && "pr-8")}>
            {label}
          </p>
          <p className="mt-3 text-xl font-semibold tabular-nums tracking-tight text-[var(--foreground)] sm:text-2xl">
            {value}
          </p>
          {hint ? (
            <p className="mt-1.5 text-sm leading-snug text-[var(--text-2)]">{hint}</p>
          ) : null}
        </div>
        {icon ? (
          <div
            className="absolute right-4 top-4 flex h-5 w-5 items-center justify-center text-[var(--sce-primary)]"
            aria-hidden
          >
            {icon}
          </div>
        ) : null}
      </div>
    </div>
  );
}
