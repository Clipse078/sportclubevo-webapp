import { sceStatusTone } from "@/lib/design-system/status-tone";
import Link from "next/link";
import { cn } from "@/lib/cn";

export type CenterSummaryMetric = {
  key: string;
  label: string;
  value: number;
  /** Semantic color tone. */
  tone?: "default" | "amber" | "emerald" | "muted";
  /** When provided, metric is rendered as a link (e.g. to apply a filter). */
  href?: string;
  /** Whether this metric's filter is currently active. */
  active?: boolean;
  "data-testid"?: string;
};

type CenterSummaryStripProps = {
  metrics: CenterSummaryMetric[];
  className?: string;
};

const TONE_CLASSES: Record<NonNullable<CenterSummaryMetric["tone"]>, string> = {
  default: "text-[var(--foreground)]",
  amber: "text-amber-800",
  emerald: "text-emerald-800",
  muted: "text-[var(--text-2)]",
};

/**
 * CenterSummaryStrip
 *
 * A compact horizontal KPI summary bar shared by Centers-family pages.
 * Replaces the tall 4-column KPI card grid with a single-line strip that
 * consumes far less vertical space — MATCHCENTER-UX-03 §6.
 *
 * Metrics with `href` are rendered as links enabling actionable filtering
 * (e.g. clicking "Offen" filters to open matches).
 */
export function CenterSummaryStrip({ metrics, className }: CenterSummaryStripProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2",
        className,
      )}
      role="region"
      aria-label="Zusammenfassung"
    >
      {metrics.map((metric, idx) => {
        const toneClass = TONE_CLASSES[metric.tone ?? "default"];
        const content = (
          <>
            <span
              className={cn(
                "text-lg font-bold leading-none tabular-nums",
                toneClass,
                metric.active && "underline underline-offset-2",
              )}
            >
              {metric.value}
            </span>
            <span
              className={cn(
                "ml-2 min-w-0 [overflow-wrap:anywhere] text-sm font-medium",
                metric.active ? "text-[var(--foreground)]" : "text-[var(--text-2)]",
              )}
            >
              <span data-sce-status-tone={sceStatusTone(metric.label)}>{metric.label}</span>
            </span>
          </>
        );

        const sharedClass = cn(
          "inline-flex min-h-11 min-w-0 max-w-full items-center rounded-xl px-2 py-1 motion-safe:transition-colors",
          metric.href && "hover:bg-[var(--surface-2)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]",
          metric.active && "bg-[var(--surface-2)] ring-1 ring-inset ring-[var(--sce-primary)]",
        );

        return (
          <div key={metric.key} className="flex min-w-0 max-w-full items-center gap-2">
            {idx > 0 && (
              <span className="hidden h-4 w-px sm:block bg-[var(--border)]" aria-hidden="true" />
            )}
            {metric.href ? (
              <Link
                href={metric.href}
                className={sharedClass}
                data-testid={metric["data-testid"]}
                aria-current={metric.active ? "true" : undefined}
              >
                {content}
              </Link>
            ) : (
              <span className={sharedClass} data-testid={metric["data-testid"]}>
                {content}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
