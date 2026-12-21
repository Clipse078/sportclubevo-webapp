"use client";

import { useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import ZielgruppeCreateTrigger from "@/components/admin/communication/zielgruppen/ZielgruppeCreateTrigger";

type Props = {
  canManage: boolean;
  showCreateAction?: boolean;
};

export default function ZielgruppenListToolbar({
  canManage,
  showCreateAction = true,
}: Props) {
  const search = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const searchParams = useSearchParams();
  const q = searchParams.get("q") ?? "";
  const status = searchParams.get("status") ?? "active";

  function updateParams(next: Record<string, string>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(next)) {
      if (!value) params.delete(key);
      else params.set(key, value);
    }
    if (params.toString() !== searchParams.toString()) {
      router.push(`/dashboard/communication/zielgruppen${params.size ? "?" + params.toString() : ""}`);
    }
  }

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <form
        role="search"
        className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_11rem] sm:items-center"
        onSubmit={(event) => {
          event.preventDefault();
          updateParams({ q: search.current?.value.trim() ?? "" });
        }}
      >
        <div className="relative min-w-0 flex-1">
          <input
            key={q}
            ref={search}
            type="search"
            enterKeyHint="search"
            aria-label="Zielgruppen suchen"
            defaultValue={q}
            placeholder="Name oder Beschreibung…"
            className="fca-input fca-search-input min-h-11 w-full min-w-0 rounded-xl pl-12 text-base sm:text-sm"
          />
          <button
            type="submit"
            aria-label="Suche ausführen"
            className="absolute inset-y-0 left-0 flex w-11 items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] text-[var(--muted)] hover:text-[var(--sce-primary)]"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <select
          className="fca-select min-h-11 w-full min-w-0 rounded-xl text-base sm:text-sm"
          value={status}
          aria-label="Statusfilter"
          onChange={(e) => updateParams({ status: e.target.value, q: search.current?.value.trim() ?? "" })}
        >
          <option value="active">Aktiv (ohne Archiv)</option>
          <option value="archived">Archiviert</option>
          <option value="all">Alle</option>
        </select>
      </form>
      {canManage && showCreateAction ? (
        <ZielgruppeCreateTrigger className="fca-button-primary inline-flex min-h-11 shrink-0 items-center justify-center [&_svg]:text-white" />
      ) : null}
    </div>
  );
}
