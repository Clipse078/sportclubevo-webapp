"use client";

import { useRouter, useSearchParams } from "next/navigation";
import KampagneCreateTrigger from "@/components/admin/communication/kampagnen/KampagneCreateTrigger";
import type { KampagneComposerBootstrap } from "@/components/admin/communication/kampagnen/KampagneCreateComposerDialog";
import { Search } from "lucide-react";

const STATUS_OPTIONS = [
  { value: "", label: "Alle Status" },
  { value: "DRAFT", label: "Entwürfe" },
  { value: "READY", label: "Bereit" },
  { value: "scheduled", label: "Geplant" },
  { value: "PUBLISHED", label: "Veröffentlicht" },
  { value: "ARCHIVED", label: "Archiviert" },
] as const;

type Props = {
  canSend: boolean;
  composerBootstrap?: KampagneComposerBootstrap | null;
};

export function KampagnenListToolbar({ canSend, composerBootstrap }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const q = searchParams.get("q") ?? "";
  const status = searchParams.get("status") ?? "";
  const mine = searchParams.get("mine") === "1";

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
          <span className="sr-only">Kampagnen suchen</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            defaultValue={q}
            placeholder="Titel, Name oder Inhalt…"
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
          value={status}
          aria-label="Statusfilter"
          onChange={(e) => updateParams({ status: e.target.value })}
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value || "all"} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {canSend ? (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2 text-sm font-medium hover:bg-[var(--surface-2)]">
            <input
              type="checkbox"
              className="size-4 accent-[var(--sce-primary)]"
              checked={mine}
              onChange={(e) => updateParams({ mine: e.target.checked ? "1" : "" })}
            />
            Meine Kampagnen
          </label>
        ) : null}
      </div>
      {canSend && composerBootstrap ? (
        <KampagneCreateTrigger
          {...composerBootstrap}
          className="fca-button-primary inline-flex min-h-11 max-w-full items-center justify-center"
        />
      ) : null}
    </div>
  );
}
