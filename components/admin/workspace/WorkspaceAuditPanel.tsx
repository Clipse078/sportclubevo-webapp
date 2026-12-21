"use client";

import { formatWorkspaceDateTime } from "./workspace-document-formatters";

import { useCallback, useState } from "react";

import type { WorkspaceAuditListDto } from "@/lib/workspace/audit/workspace-audit-dto";

type Props = {
  initialData: WorkspaceAuditListDto;
};

const columns = ["Zeit", "Aktion", "Ergebnis", "Akteur", "Ressource"] as const;

export function WorkspaceAuditPanel({ initialData }: Props) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(async (cursor?: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (cursor) params.set("cursor", cursor);
      const response = await fetch(`/api/workspace/audit?${params.toString()}`);
      if (!response.ok) {
        throw new Error("Audit konnte nicht geladen werden.");
      }
      const json = (await response.json()) as WorkspaceAuditListDto;
      setData((prev) =>
        cursor
          ? {
              ...json,
              items: [...prev.items, ...json.items],
            }
          : json,
      );
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Audit konnte nicht geladen werden.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <div className="min-w-0 space-y-4">
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="@container/audit min-w-0">
        <table role="table" aria-label="Arbeitsbereich – Ereignisse" className="block w-full table-fixed text-left text-sm [overflow-wrap:anywhere] @[48rem]/audit:table">
          <thead role="rowgroup" className="sr-only @[48rem]/audit:not-sr-only @[48rem]/audit:table-header-group">
            <tr role="row" className="bg-[var(--surface-2)] text-[var(--text-2)]">
              {columns.map(label => (
                <th key={label} role="columnheader" scope="col" className="px-3 py-3 font-medium">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="block space-y-3 @[48rem]/audit:table-row-group @[48rem]/audit:space-y-0">
            {data.items.map((item) => (
              <tr key={item.id} role="row" className="block rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 @[48rem]/audit:table-row @[48rem]/audit:border-x-0">
                {[
                  formatWorkspaceDateTime(item.createdAt),
                  item.actionLabel,
                  item.outcome,
                  item.actorDisplayName ?? item.actorUserId ?? "—",
                  item.resourceLabel ?? item.entityId,
                ].map((value, index) => (
                  <td key={columns[index]} role="cell" className="block min-w-0 py-1.5 align-top tabular-nums [&:nth-child(2)]:font-semibold @[48rem]/audit:table-cell @[48rem]/audit:p-3">
                    <span aria-hidden="true" className="block text-xs font-medium text-[var(--text-2)] @[48rem]/audit:hidden">
                      {columns[index]}
                    </span>
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!data.items.length && (
          <p className="rounded-xl bg-[var(--surface-2)] p-4 text-sm text-[var(--text-2)]">
            Keine Ereignisse vorhanden.
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--sce-primary)] enabled:hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
          disabled={loading || !data.nextCursor}
          onClick={() => void loadPage(data.nextCursor ?? undefined)}
        >
          Ältere Ereignisse
        </button>
        {loading ? <span className="text-xs text-muted-foreground">Lädt…</span> : null}
      </div>
    </div>
  );
}
