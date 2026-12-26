"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import MitteilungCreateTrigger from "@/components/admin/communication/mitteilungen/MitteilungCreateTrigger";
import type { MitteilungComposerBootstrap } from "@/components/admin/communication/mitteilungen/MitteilungCreateComposerDialog";

const STATUS_OPTIONS = [
  { value: "", label: "Alle Status" },
  { value: "UNSCHEDULED", label: "Entwürfe" },
  { value: "SCHEDULED", label: "Geplant" },
  { value: "PUBLISHED", label: "Gesendet" },
  { value: "ARCHIVED", label: "Archiviert" },
] as const;

type Props = {
  canSend: boolean;
  composerBootstrap?: MitteilungComposerBootstrap | null;
};

export function MitteilungenListToolbar({ canSend, composerBootstrap }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const q = searchParams.get("q") ?? "";
  const status = searchParams.get("status") ?? "";
  const options = STATUS_OPTIONS.filter((option) =>
    canSend || (option.value !== "UNSCHEDULED" && option.value !== "SCHEDULED"));
  const current = options.some((option) => option.value === status) || (status === "DRAFT" && canSend) ? status : "";

  function updateParams(next: Record<string, string>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(next)) {
      if (!value) params.delete(key);
      else params.set(key, value);
    }
    router.push(`?${params.toString()}`);
  }

  return (
    <div className="mb-4 flex flex-col gap-3 border-b border-[var(--border)] pb-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <label className="relative block min-w-0 flex-1 sm:basis-56">
          <span className="sr-only">Mitteilungen suchen</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            defaultValue={q}
            placeholder="Titel oder Inhalt…"
            className="fca-input fca-search-input min-h-11 w-full min-w-0 rounded-xl text-base focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] sm:text-sm"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                updateParams({ q: (e.target as HTMLInputElement).value });
              }
            }}
            onBlur={(e) => updateParams({ q: e.target.value })}
          />
        </label>
        <select
          className="fca-select min-h-11 w-full min-w-0 rounded-xl text-base focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] sm:w-44 sm:text-sm"
          value={current}
          aria-label="Statusfilter"
          onChange={(e) => updateParams({ status: e.target.value })}
        >
          {current === "DRAFT" && <option value="DRAFT">Entwürfe und geplante Nachrichten</option>}
          {options.map((option) => (
            <option key={option.value || "all"} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      {canSend && composerBootstrap ? (
        <MitteilungCreateTrigger
          {...composerBootstrap}
          className="fca-button-primary inline-flex min-h-11 max-w-full items-center justify-center"
        />
      ) : null}
    </div>
  );
}
