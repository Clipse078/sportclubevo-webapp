/**
 * CmsStatCard
 *
 * Compact KPI card for the CMS overview dashboard.
 * Displays a headline metric with an optional sub-label and link.
 * Server component — purely presentational.
 */

import Link from "next/link";
import type { ReactNode } from "react";

type Props = {
  label: string;
  value: number | string;
  subLabel?: string;
  href?: string;
  icon: ReactNode;
  iconBg: string;
  iconColor: string;
  /** Optional attention indicator (e.g. action needed). */
  alert?: boolean;
};

export function CmsStatCard({
  label,
  value,
  subLabel,
  href,
  icon,
  iconBg,
  iconColor,
  alert = false,
}: Props) {
  const inner = (
    <div className="flex h-full min-w-0 flex-wrap items-start gap-3 px-4 py-4 [overflow-wrap:anywhere]">
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{ background: iconBg, color: iconColor }}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-[1_1_7rem]">
        <p className="text-xs font-medium text-[var(--text-2)]">{label}</p>
        <p
          className="mt-0.5 text-2xl font-bold leading-tight tabular-nums"
          style={{ color: alert ? "#92400E" : "var(--foreground)" }}
        >
          {value}
        </p>
        {subLabel && (
          <p className="mt-1 text-xs text-[var(--muted)]">{subLabel}</p>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <div className="min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] shadow-sm overflow-hidden transition-shadow hover:shadow-md">
        <Link href={href} className="block h-full rounded-[18px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
          {inner}
        </Link>
      </div>
    );
  }

  return (
    <div className="min-w-0 rounded-[18px] border border-[var(--border)] bg-[var(--surface)] shadow-sm overflow-hidden">
      {inner}
    </div>
  );
}
