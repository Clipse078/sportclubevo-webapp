"use client";

import { Search } from "lucide-react";

type Props = {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  className?: string;
};

/**
 * Canonical compact search field for registration lifecycle workspaces
 * (Registrierungen, Warteliste, Archiv).
 */
export function RegistrationWorkspaceSearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className,
}: Props) {
  return (
    <div className={className ?? "relative min-w-0 basis-full sm:min-w-[200px] sm:flex-1"}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
        aria-hidden
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="fca-input fca-search-input min-h-11 min-w-0 w-full rounded-xl text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
        aria-label={ariaLabel}
      />
    </div>
  );
}
