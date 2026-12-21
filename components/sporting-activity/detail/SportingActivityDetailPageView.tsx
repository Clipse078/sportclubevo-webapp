"use client";

import Link from "next/link";
import type { SportingActivityDetail } from "@/lib/sporting-activity-detail/types";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import { SportingActivityDetailContent } from "./SportingActivityDetailContent";

export function SportingActivityDetailPageView({
  detail,
  fmtCfg,
  backHref,
}: {
  detail: SportingActivityDetail;
  fmtCfg: TenantFormatConfig;
  backHref: string;
}) {
  return (
    <div
      className="mx-auto min-w-0 w-full max-w-2xl [overflow-wrap:anywhere]"
      data-testid="sporting-activity-detail-page"
    >
      <div className="mb-4">
        <Link href={backHref} className="sce-link-primary inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
          ← Zurück
        </Link>
      </div>
      <div className="rounded-[18px] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
        <SportingActivityDetailContent detail={detail} fmtCfg={fmtCfg} layout="page" />
      </div>
    </div>
  );
}
