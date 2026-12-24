"use client";

import { useState } from "react";

export function SponsorMark({ name, logoUrl, compact = false, loading }: {
  name: string;
  logoUrl: string | null;
  compact?: boolean;
  loading?: "lazy" | "eager";
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const initials = name.trim().split(/\s+/).slice(0, 2)
    .map(word => Array.from(word)[0]).join("").toLocaleUpperCase("de-CH");
  if (!logoUrl || logoUrl === failed) {
    return (
      <div aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-xl bg-[var(--surface-2)] font-bold text-[var(--sce-primary)] ${compact ? "size-16 text-xl" : "size-20 text-2xl"}`}>
        {initials}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Tenant-uploaded logos have variable hosts and aspect ratios.
    <img src={logoUrl} alt={compact ? "" : `Logo ${name}`} loading={loading}
      onError={() => setFailed(logoUrl)}
      className={`shrink-0 rounded-lg bg-white object-contain ${compact ? "h-20 w-32" : "h-20 w-full max-w-64 sm:h-28"}`}
    />
  );
}
