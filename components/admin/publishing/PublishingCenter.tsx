"use client";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { AttentionSceIcon } from "@/components/icons/domain-sce-icon-components";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { 
  PenLine,
  RefreshCw,
  CheckCircle,
  XCircle,
  Eye,
  EyeOff,
  Archive,
  FileText } from "lucide-react";
import type {
  FilterContentType,
  FilterStatus,
  PublishableContentType,
  PublishableItem,
  PublishingOverviewResponse,
  PublishingStatus,
  PublishingStatusCounts } from "@/lib/publishing/types";
import {
  CONTENT_TYPE_LABEL,
  PUBLISHING_STATUS_BADGE_CLASS,
  PUBLISHING_STATUS_CARD,
  PUBLISHING_STATUS_LABEL } from "@/lib/publishing/types";
import { SectionCard, EmptyState } from "@/components/ui/page";

// ── Formatting ─────────────────────────────────────────────────────────────────

const dateFormatter = new Intl.DateTimeFormat("de-CH", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric" });

function fmtDate(iso: string | null): string {
  return iso ? dateFormatter.format(new Date(iso)) : "–";
}

// ── Status badge ───────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: PublishingStatus }) {
  return (
    <span data-sce-status-tone={sceStatusTone(PUBLISHING_STATUS_LABEL[status])}
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${PUBLISHING_STATUS_BADGE_CLASS[status]}`}
    >
      {PUBLISHING_STATUS_LABEL[status]}
    </span>
  );
}

// ── Type chip ──────────────────────────────────────────────────────────────────

function TypeChip({ type }: { type: PublishableContentType }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-xs font-medium text-[var(--text-2)]">
      {type === "news" ? (
        <ProductDomainSceIcon name="news" size={20} />
      ) : (
        <FileText className="h-2.5 w-2.5" />
      )}
      {CONTENT_TYPE_LABEL[type]}
    </span>
  );
}

// ── Status summary cards ───────────────────────────────────────────────────────

const STATUS_ORDER: PublishingStatus[] = [
  "DRAFT",
  "IN_REVIEW",
  "SCHEDULED",
  "PUBLISHED",
  "ARCHIVED",
];

function StatusCards({
  counts,
  activeStatus,
  onSelect }: {
  counts: PublishingStatusCounts;
  activeStatus: FilterStatus;
  onSelect: (s: FilterStatus) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {STATUS_ORDER.map((s) => {
        const { cardBg, countColor, borderColor } = PUBLISHING_STATUS_CARD[s];
        const isActive = activeStatus === s;
        return (
          <button
            key={s}
            type="button"
            aria-pressed={isActive}
            onClick={() => onSelect(isActive ? "ALL" : s)}
            className={`min-h-11 min-w-0 last:col-span-2 sm:last:col-span-1 rounded-[var(--radius-xl)] border p-2.5 sm:p-3 text-left [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)] motion-safe:transition hover:shadow-sm ${cardBg} ${borderColor} ${
              isActive ? "ring-2 ring-offset-1 ring-[var(--tenant-primary,theme(colors.blue.500))]" : ""
            }`}
          >
            <p className="text-sm font-medium text-[var(--text-2)]">
              <span data-sce-status-tone={sceStatusTone(PUBLISHING_STATUS_LABEL[s])}>{PUBLISHING_STATUS_LABEL[s]}</span>
            </p>
            <p className={`mt-1 text-lg sm:text-2xl font-bold tabular-nums ${countColor}`}>
              {counts[s]}
            </p>
          </button>
        );
      })}
    </div>
  );
}

// ── Workflow action buttons ────────────────────────────────────────────────────

type WorkflowActionProps = {
  item: PublishableItem;
  approvedDataOnly: boolean;
  canManageNews: boolean;
  canManagePages: boolean;
  pending: boolean;
  onAction: (item: PublishableItem, action: string, notes?: string) => void;
};

function WorkflowActions({
  item,
  approvedDataOnly,
  canManageNews,
  canManagePages,
  pending,
  onAction }: WorkflowActionProps) {
  const canAct =
    (item.type === "news" && canManageNews) ||
    (item.type === "page" && canManagePages);

  if (!canAct) return null;

  const { status } = item;

  return (
    <div className="flex flex-wrap items-center justify-start gap-1 lg:justify-end">
      {/* Edit link — always shown */}
      <Link
        href={item.editHref}
        className="sce-icon-button inline-flex items-center justify-center min-h-11 min-w-11 focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
        title="Bearbeiten"
        aria-label={`Bearbeiten · ${item.title}`}
      >
        <PenLine className="h-3.5 w-3.5" />
      </Link>

      {/* Submit for review (when approvedDataOnly and status is DRAFT or ARCHIVED) */}
      {approvedDataOnly && (status === "DRAFT" || status === "ARCHIVED") && (
        <button
          type="button"
          disabled={pending}
          onClick={() => onAction(item, "submit")}
          className="sce-icon-button inline-flex items-center justify-center min-h-11 min-w-11 focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] text-blue-600 hover:text-blue-800"
          title="Zur Prüfung einreichen"
          aria-label={`Zur Prüfung einreichen · ${item.title}`}
        >
          <ProductDomainSceIcon name="publish" size={12} />
        </button>
      )}

      {/* Approve — when IN_REVIEW */}
      {status === "IN_REVIEW" && (
        <button
          type="button"
          disabled={pending}
          onClick={() => onAction(item, "approve")}
          className="sce-icon-button inline-flex items-center justify-center min-h-11 min-w-11 focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] text-emerald-600 hover:text-emerald-800"
          title="Genehmigen & veröffentlichen"
          aria-label={`Genehmigen & veröffentlichen · ${item.title}`}
        >
          <CheckCircle className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Reject — when IN_REVIEW */}
      {status === "IN_REVIEW" && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            const notes = window.prompt("Ablehnungsgrund (optional):");
            if (notes === null) return; // cancelled
            onAction(item, "reject", notes);
          }}
          className="sce-icon-button inline-flex items-center justify-center min-h-11 min-w-11 focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] text-rose-600 hover:text-rose-800"
          title="Ablehnen"
          aria-label={`Ablehnen · ${item.title}`}
        >
          <XCircle className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Direct publish — when NOT approvedDataOnly and DRAFT/SCHEDULED/ARCHIVED */}
      {!approvedDataOnly &&
        (status === "DRAFT" || status === "SCHEDULED" || status === "ARCHIVED") && (
          <button
            type="button"
            disabled={pending}
            onClick={() => onAction(item, "publish")}
            className="sce-icon-button inline-flex items-center justify-center min-h-11 min-w-11 focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] text-emerald-600 hover:text-emerald-800"
            title="Veröffentlichen"
            aria-label={`Veröffentlichen · ${item.title}`}
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
        )}

      {/* Unpublish — when PUBLISHED */}
      {status === "PUBLISHED" && (
        <button
          type="button"
          disabled={pending}
          onClick={() => onAction(item, "unpublish")}
          className="sce-icon-button inline-flex items-center justify-center min-h-11 min-w-11 focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
          title="Depublizieren (zurück zu Entwurf)"
          aria-label={`Depublizieren (zurück zu Entwurf) · ${item.title}`}
        >
          <EyeOff className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Archive — when PUBLISHED or DRAFT */}
      {(status === "PUBLISHED" || status === "DRAFT") && (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (!window.confirm("Inhalt archivieren?")) return;
            onAction(item, "archive");
          }}
          className="sce-icon-button inline-flex items-center justify-center min-h-11 min-w-11 focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] text-[var(--muted)] hover:text-[var(--foreground)]"
          title="Archivieren"
          aria-label={`Archivieren · ${item.title}`}
        >
          <Archive className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

const TYPE_TABS: { label: string; value: FilterContentType }[] = [
  { label: "Alle", value: "ALL" },
  { label: "News", value: "news" },
  { label: "Seiten", value: "page" },
];

const STATUS_FILTERS: { label: string; value: FilterStatus }[] = [
  { label: "Alle", value: "ALL" },
  { label: "Entwurf", value: "DRAFT" },
  { label: "In Prüfung", value: "IN_REVIEW" },
  { label: "Geplant", value: "SCHEDULED" },
  { label: "Veröffentlicht", value: "PUBLISHED" },
  { label: "Archiviert", value: "ARCHIVED" },
];

type PublishingCenterProps = {
  readOnly?: boolean;
  canReadNews?: boolean;
  canReadPages?: boolean;
};

export default function PublishingCenter({ readOnly = false, canReadNews = true, canReadPages = true }: PublishingCenterProps) {
  const [data, setData] = useState<PublishingOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<FilterContentType>("ALL");
  const [chosenStatus, setStatusFilter] = useState<FilterStatus>("ALL");
  const statusFilter = readOnly ? "PUBLISHED" : chosenStatus;
  const [actionPending, setActionPending] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [cursors, setCursors] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const anchor = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const submitting = useRef(false);
  const after = cursors.at(-1);
  const filtered = typeFilter !== "ALL" || (!readOnly && statusFilter !== "ALL");
  const reload = () => setRevision(value => value + 1);

  function changeFilter(type: FilterContentType, status: FilterStatus) {
    moveFocus.current = false;
    setCursors([]);
    setTypeFilter(type);
    setStatusFilter(status);
  }

  function changePage(next?: string) {
    moveFocus.current = true;
    setCursors(stack => next ? [...stack, next] : stack.slice(0, -1));
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError(null);
    setData(null);
    const params = new URLSearchParams({ type: typeFilter, status: statusFilter, limit: "25" });
    if (after) params.set("after", after);
    async function load() {
      try {
        const res = await fetch(`/api/publishing/overview?${params}`, { signal, cache: "no-store" });
        if (!res.ok) throw new Error();
        const result: PublishingOverviewResponse = await res.json();
        if (signal.aborted) return;
        if (!Array.isArray(result.items) || !result.context || !result.meta ||
            result.items.some(item => (readOnly && item.status !== "PUBLISHED") ||
              (typeFilter !== "ALL" && item.type !== typeFilter) ||
              (statusFilter !== "ALL" && item.status !== statusFilter))) throw new Error();
        setData(result);
      } catch {
        if (!signal.aborted) setError("Inhalte konnten nicht geladen werden. Bitte erneut aktualisieren.");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [after, typeFilter, statusFilter, revision, readOnly]);

  useEffect(() => {
    if (loading || !moveFocus.current) return;
    moveFocus.current = false;
    anchor.current?.focus({ preventScroll: true });
    anchor.current?.scrollIntoView({ block: "start" });
  }, [data, error, loading]);

  async function handleAction(item: PublishableItem, action: string, notes?: string) {
    if (submitting.current || loading || readOnly ||
        !(item.type === "news" ? data?.context.canManageNews : data?.context.canManagePages)) return;
    submitting.current = true;
    setActionPending(item.id);
    setActionError(null);
    try {
      const endpoint =
        item.type === "news"
          ? `/api/news/${item.id}/publish`
          : `/api/website-pages/${item.id}/publish`;

      const qs = action !== "publish" ? `?action=${action}` : "";
      const bodyData = action === "reject" && notes !== undefined ? { notes } : undefined;
      const res = await fetch(`${endpoint}${qs}`, {
        method: "POST",
        headers: bodyData ? { "Content-Type": "application/json" } : undefined,
        body: bodyData ? JSON.stringify(bodyData) : undefined });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(json?.error ?? "Aktion fehlgeschlagen.");
        return;
      }

      // Refresh data after successful action
      reload();
    } catch {
      setActionError("Ergebnis der Aktion unbekannt. Bitte vor einer weiteren Aktion aktualisieren.");
      reload();
    } finally {
      submitting.current = false;
      setActionPending(null);
    }
  }

  function handleStatusCardClick(s: FilterStatus) {
    changeFilter(typeFilter, s);
  }

  const counts = data?.counts;
  const displayCounts: PublishingStatusCounts | null = counts
    ? typeFilter === "news"
      ? counts.news
      : typeFilter === "page"
        ? counts.pages
        : counts.all
    : null;

  const context = data?.context;
  const items = data?.items ?? [];
  const meta = data?.meta;

  return (
    <div className="space-y-5">
      {/* Load error banner */}
      {error && (
        <div role="alert" className="rounded-[var(--radius-xl)] [overflow-wrap:anywhere] border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Action error banner */}
      {actionError && (
        <div role="alert" className="rounded-[var(--radius-xl)] [overflow-wrap:anywhere] border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {actionError}
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="ml-3 min-h-11 text-sm text-rose-800 underline hover:text-rose-700"
          >
            Schliessen
          </button>
        </div>
      )}

      {/* Status summary cards */}
      {readOnly || error ? null : displayCounts ? (
        <StatusCards
          counts={displayCounts}
          activeStatus={statusFilter}
          onSelect={handleStatusCardClick}
        />
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {STATUS_ORDER.map((s) => (
            <div
              key={s}
              className="min-h-16 last:col-span-2 sm:last:col-span-1 sm:min-h-20 motion-safe:animate-pulse rounded-[var(--radius-xl)] bg-[var(--surface-2)]"
            />
          ))}
        </div>
      )}

      {/* Content section card: filters + table + footer */}
      <SectionCard noPadding>
        {/* Filters row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3">
          {/* Type tabs */}
          <div role="group" aria-label="Inhaltstyp" className="inline-flex max-w-full flex-wrap rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-0.5 text-xs font-medium">
            {TYPE_TABS.filter(t => t.value === "ALL" || (t.value === "news" ? canReadNews : canReadPages)).map((t) => (
              <button
                key={t.value}
                type="button"
                aria-pressed={typeFilter === t.value}
                onClick={() => changeFilter(t.value, statusFilter)}
                className={`min-h-11 rounded-xl px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] motion-safe:transition-colors ${
                  typeFilter === t.value
                    ? "bg-[var(--surface)] shadow-sm sce-filter-tab-active"
                    : "text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            {readOnly ? (
              <span className="min-w-0 text-sm font-medium text-[var(--foreground)] [overflow-wrap:anywhere]">Veröffentlicht</span>
            ) : (
              <>
                {/* Status select — mobile */}
                <select
                  value={statusFilter}
                  onChange={(e) => changeFilter(typeFilter, e.target.value as FilterStatus)}
                  aria-label="Veröffentlichungsstatus"
                  className="sm:hidden fca-input min-h-11 min-w-0 max-w-full py-2 px-3 text-base"
                >
                  {STATUS_FILTERS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </>
            )}

            {filtered && <button type="button"
              className="min-h-11 rounded-lg px-2 text-sm text-[var(--sce-primary)] focus-visible:outline-2"
              onClick={() => changeFilter("ALL","ALL")}>Filter zurücksetzen</button>}
            {/* Refresh */}
            <button
              type="button"
              onClick={reload}
              disabled={loading}
              className="fca-button-secondary min-h-11 min-w-11 shrink-0 px-2.5 focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
              aria-label="Aktualisieren"
              title="Aktualisieren"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "motion-safe:animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        <div ref={anchor} tabIndex={-1} data-publishing-page={cursors.length+1}
          className="scroll-mt-28 px-4 py-3 text-sm text-[var(--text-2)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--sce-primary)]">
          <span role="status" className="tabular-nums">
            {loading ? "Inhalte werden geladen …" : error ? "Laden fehlgeschlagen" :
              `Seite ${cursors.length+1} · ${items.length} von ${meta?.total ?? 0} Einträgen`}
          </span>
        </div>
        {/* Table body */}
        {error ? null : loading && items.length === 0 ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-14 motion-safe:animate-pulse rounded-[var(--radius-xl)] bg-[var(--surface-2)]"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<AttentionSceIcon className="h-10 w-10" />}
            heading="Keine Inhalte in dieser Ansicht"
            description={readOnly ? "Für diese Auswahl gibt es keine veröffentlichten Inhalte." : "Ändere den Status oder wähle alle Inhaltstypen aus."}
          />
        ) : (
          <PublishingItemTable
            items={items}
            readOnly={readOnly}
            context={context}
            actionPending={actionPending}
            handleAction={handleAction}
          />
        )}

        {(after || meta?.nextCursor) && (
          <nav aria-label="Inhaltsseiten" className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-3">
            <button type="button" onClick={() => changePage()} disabled={!after || loading}
              className="fca-button-secondary min-h-11 rounded-lg px-3 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--sce-primary)] disabled:opacity-50">Zurück</button>
            <button type="button" onClick={() => changePage(meta?.nextCursor ?? undefined)} disabled={!meta?.nextCursor || loading}
              className="fca-button-secondary min-h-11 rounded-lg px-3 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--sce-primary)] disabled:opacity-50">Weiter</button>
          </nav>
        )}
      </SectionCard>
    </div>
  );
}


export function PublishingItemTable({ items, readOnly, context, actionPending, handleAction }: {
  items: PublishableItem[];
  readOnly: boolean;
  context: PublishingOverviewResponse["context"] | undefined;
  actionPending: string | null;
  handleAction: WorkflowActionProps["onAction"];
}) {
  return (
    <div className="min-w-0">
      <table aria-label="Publikationsübersicht" className="block w-full text-sm lg:table lg:table-fixed">
        <thead className="sr-only lg:not-sr-only lg:table-header-group border-b border-[var(--border)] bg-[var(--surface-2)]">
          <tr>
            <th scope="col" className="w-24 px-3 py-3 text-left text-xs font-medium text-[var(--text-2)] [overflow-wrap:anywhere]">
              Typ
            </th>
            <th scope="col" className="px-3 py-3 text-left text-xs font-medium text-[var(--text-2)] [overflow-wrap:anywhere]">
              Titel
            </th>
            <th scope="col" className="w-36 px-3 py-3 text-left text-xs font-medium text-[var(--text-2)] [overflow-wrap:anywhere]">
              Status
            </th>
            <th scope="col" className="px-3 py-3 text-left text-xs font-medium text-[var(--text-2)] [overflow-wrap:anywhere]">
              Autor
            </th>
            <th scope="col" className="w-28 px-3 py-3 text-left text-xs font-medium text-[var(--text-2)] [overflow-wrap:anywhere]">
              Geändert
            </th>
            <th scope="col" className="w-32 px-3 py-3 text-left text-xs font-medium text-[var(--text-2)] [overflow-wrap:anywhere]">
              Veröff. / Geplant
            </th>
            {!readOnly ? (
              <th scope="col" className="w-44 px-3 py-3 text-right text-xs font-medium text-[var(--text-2)] [overflow-wrap:anywhere]">
                Aktionen
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody className="block lg:table-row-group divide-y divide-[var(--border)]">
          {items.map((item) => (
            <tr
              key={`${item.type}-${item.id}`}
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 bg-[var(--surface)] p-4 [overflow-wrap:anywhere] lg:table-row lg:p-0 motion-safe:transition-colors hover:bg-[var(--surface-2)]"
            >
              <td className="block lg:table-cell lg:px-3 lg:py-3">
                <TypeChip type={item.type} />
              </td>
              <td className="block min-w-0 basis-full lg:table-cell lg:px-3 lg:py-3">
                {!readOnly && item.editHref && (item.type==="news" ? context?.canManageNews : context?.canManagePages)
                  ? <Link href={item.editHref} className="block min-w-0 rounded-md font-semibold text-[var(--foreground)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">{item.title}</Link>
                  : <p className="font-semibold text-[var(--foreground)]">{item.title}</p>}
                <p className="mt-1 text-xs text-[var(--text-2)]">{item.slug}</p>
              </td>
              <td className="block lg:table-cell lg:px-3 lg:py-3">
                <StatusBadge status={item.status} />
              </td>
              <td className="block min-w-0 text-xs text-[var(--text-2)] lg:table-cell lg:px-3 lg:py-3">
                  <span className="mr-1 font-medium lg:hidden">Autor</span>
                {item.authorDisplay ?? "–"}
              </td>
              <td className="block min-w-0 text-xs text-[var(--text-2)] lg:table-cell lg:px-3 lg:py-3">
                  <span className="mr-1 font-medium lg:hidden">Geändert</span>
                {fmtDate(item.updatedAt)}
              </td>
              <td className="block min-w-0 text-xs text-[var(--text-2)] lg:table-cell lg:px-3 lg:py-3">
                  <span className="mr-1 font-medium lg:hidden">Veröffentlicht / geplant</span>
                {fmtDate(item.publishedAt ?? item.scheduledAt)}
              </td>
              {!readOnly ? (
                <td className="block min-w-0 basis-full empty:hidden lg:table-cell lg:px-3 lg:py-3">
                  <WorkflowActions
                    item={item}
                    approvedDataOnly={context?.approvedDataOnly ?? false}
                    canManageNews={context?.canManageNews ?? false}
                    canManagePages={context?.canManagePages ?? false}
                    pending={actionPending !== null}
                    onAction={handleAction}
                  />
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
