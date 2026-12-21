"use client";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import {
  AnalyticsSceIcon,
  ArchiveSceIcon,
  CommunicationSceIcon,
  ContactSceIcon,
  SponsorSceIcon,
} from "@/components/icons/domain-sce-icon-components";

/**
 * ReusableComponentsLibrary
 *
 * Premium admin UI for the Reusable Content Component Library (CMS V2 Slice 12).
 *
 * Features:
 * - Search + type filter + status filter
 * - Usage count badges
 * - Publishing status badges
 * - Last modified + last editor
 * - Preview panel
 * -/ duplicate / version history
 * - Create new component
 */

import { useEffect, useState, useCallback, useRef } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { SceOverflowMenu, SceOverflowMenuDivider, SceOverflowMenuItem } from "@/components/sce/actions/SceOverflowMenu";
import { useRouter } from "next/navigation";
import {
  Search,
  Plus,
  RefreshCw,
  MoreHorizontal,
  Copy,
  History,
  Eye,
  MousePointerClick,
  CircleHelp,
  Quote,
  FileText,
  Filter,
  ChevronDown,
  CheckCircle2,
  Clock,
  Pencil,
  LayoutTemplate,
  Newspaper,
  Calendar,
  Users,
  CalendarDays,
  LayoutPanelLeft,
  Blocks } from "lucide-react";
import type { ReusableComponentAdminItem } from "@/lib/reusable-components/types";
import {
  REUSABLE_COMPONENT_TYPES,
  BLOCK_SECTION_TYPE_LABELS,
  getTypeLabel } from "@/lib/reusable-components/component-types";
import { SECTION_PUBLISH_STATUS, SECTION_APPROVAL_STATUS_LABELS } from "@/lib/cms/section-publishing";
import { CMS_ROUTES } from "@/lib/cms/routes";

// ── Icon map ─────────────────────────────────────────────────────────────────

const TYPE_ICONS: Record<string, React.ReactNode> = {
  // Inline component types
  CTA:            <MousePointerClick className="h-4 w-4" />,
  SPONSOR_BANNER: <SponsorSceIcon className="h-4 w-4" />,
  CONTACT_CARD:   <ContactSceIcon className="h-4 w-4" />,
  FAQ:            <CircleHelp className="h-4 w-4" />,
  QUOTE:          <Quote className="h-4 w-4" />,
  STATISTICS:     <AnalyticsSceIcon className="h-4 w-4" />,
  ANNOUNCEMENT:   <CommunicationSceIcon className="h-4 w-4" />,
  RICH_TEXT:      <FileText className="h-4 w-4" />,
  // Block section types (saved from Homepage / Page Builder)
  hero:                   <LayoutTemplate className="h-4 w-4" />,
  newsTeaser:             <ProductDomainSceIcon name="news" size={16} />,
  eventsTeaser:           <Calendar className="h-4 w-4" />,
  teamsTeaser:            <ProductDomainSceIcon name="people" size={16} />,
  weekplanTeaser:         <CalendarDays className="h-4 w-4" />,
  callToAction:           <MousePointerClick className="h-4 w-4" />,
  sponsorsTeaser:         <SponsorSceIcon className="h-4 w-4" />,
  splitContentCards:      <LayoutPanelLeft className="h-4 w-4" />,
  customContentPlaceholder: <Blocks className="h-4 w-4" /> };

// ── Status badge ─────────────────────────────────────────────────────────────

function PublishBadge({ status }: { status: string }) {
  if (status === SECTION_PUBLISH_STATUS.PUBLISHED) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium bg-green-100 text-green-800">
        <CheckCircle2 className="h-3 w-3" />
        Veröffentlicht
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium bg-amber-100 text-amber-700">
      <Clock className="h-3 w-3" />
      Entwurf
    </span>
  );
}

function ApprovalBadge({ status }: { status: string }) {
  if (status === "NOT_REQUIRED") return null;
  const label = SECTION_APPROVAL_STATUS_LABELS[status as keyof typeof SECTION_APPROVAL_STATUS_LABELS] ?? status;
  const colours: Record<string, string> = {
    DRAFT:             "bg-gray-100 text-gray-600",
    IN_REVIEW:         "bg-blue-100 text-blue-700",
    APPROVED:          "bg-green-100 text-green-700",
    CHANGES_REQUESTED: "bg-red-100 text-red-700" };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${colours[status] ?? "bg-gray-100 text-gray-600"}`}>
      {label}
    </span>
  );
}

// ── Relative time helper ──────────────────────────────────────────────────────

function relativeTime(date: Date | string): string {
  const ms = Date.now() - new Date(date).getTime();
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "Gerade eben";
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `vor ${days} Tag${days === 1 ? "" : "en"}`;
  return new Date(date).toLocaleDateString("de-CH", { day: "numeric", month: "short", year: "numeric" });
}

// ── Main component ────────────────────────────────────────────────────────────

export default function ReusableComponentsLibrary() {
  const router = useRouter();

  const [components, setComponents] = useState<ReusableComponentAdminItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [included, setIncluded] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [previewComponent, setPreviewComponent] = useState<ReusableComponentAdminItem | null>(null);
  const [usageCounts, setUsageCounts] = useState<Record<string, number>>({});

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Load ──────────────────────────────────────────────────────────────────

  const load = useCallback(async (q: string, type: string, status: string, archived: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q) params.set("search", q);
      if (type) params.set("type", type);
      if (status) params.set("publishStatus", status);
      if (archived) params.set("included", "true");

      const res = await fetch(`/api/reusable-components?${params}`);
      if (!res.ok) throw new Error("Laden fehlgeschlagen.");
      const data = await res.json();
      setComponents(data.components ?? []);

      // Load usage counts
      const ids: string[] = (data.components ?? []).map((c: ReusableComponentAdminItem) => c.id);
      if (ids.length > 0) {
        await loadUsageCounts(ids);
      }
    } catch {
      setError("Komponenten konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, []);

  async function loadUsageCounts(ids: string[]) {
    if (ids.length === 0) return;
    try {
      const res = await fetch(
        `/api/reusable-components/usage-counts?ids=${ids.join(",")}`,
      );
      if (res.ok) {
        const data = await res.json();
        setUsageCounts(data.counts ?? {});
      }
    } catch {
      // best-effort
    }
  }

  useEffect(() => {
    load(search, typeFilter, statusFilter, included);
    // search is intentionally excluded here — handled by the debounced effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeFilter, statusFilter, included, load]);

  // Debounce search
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      load(search, typeFilter, statusFilter, included);
    }, 300);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [search, typeFilter, statusFilter, included, load]);

  // ── Actions ───────────────────────────────────────────────────────────────

  async function handleDuplicate(id: string) {
    setOpenMenuId(null);
    const res = await fetch(`/api/reusable-components/${id}/duplicate`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      router.push(`/dashboard/website/components/${data.component.id}/edit`);
    }
  }

  async function handleArchive(id: string) {
    setOpenMenuId(null);
    if (!confirm("Komponente archivieren? Sie ist danach nicht mehr öffentlich sichtbar.")) return;
    const res = await fetch(`/api/reusable-components/${id}`, { method: "DELETE" });
    if (res.ok) {
      load(search, typeFilter, statusFilter, included);
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
      {/* ── Toolbar ──────────────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3 xl:flex-row xl:flex-wrap xl:items-center xl:justify-between">
        <div className="flex min-w-0 w-full items-center gap-2 xl:max-w-sm">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="search"
              aria-label="Komponenten durchsuchen"
              placeholder="Komponenten suchen…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 pl-9 pr-3 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:ring-2 focus:ring-[var(--tenant-primary)]"
            />
          </div>
          <button
            aria-label="Komponenten aktualisieren"
            onClick={() => load(search, typeFilter, statusFilter, included)}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-2)]"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2 [&>div]:min-w-0 [&>div]:max-w-full">
          {/* Type filter */}
          <div className="relative">
            <select
              aria-label="Komponententyp"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="min-h-11 max-w-full appearance-none rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 pl-3 pr-8 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--tenant-primary)]"
            >
              <option value="">Alle Typen</option>
              <optgroup label="Komponenten">
                {REUSABLE_COMPONENT_TYPES.map((t) => (
                  <option key={t.key} value={t.key}>{t.label}</option>
                ))}
              </optgroup>
              <optgroup label="Sektion-Vorlagen">
                {Object.entries(BLOCK_SECTION_TYPE_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </optgroup>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
          </div>

          {/* Status filter */}
          <div className="relative">
            <select
              aria-label="Veröffentlichungsstatus"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-11 max-w-full appearance-none rounded-lg border border-[var(--border)] bg-[var(--surface)] py-2 pl-3 pr-8 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[var(--tenant-primary)]"
            >
              <option value="">Alle Status</option>
              <option value="DRAFT">Entwurf</option>
              <option value="PUBLISHED">Veröffentlicht</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
          </div>

          {/*d toggle */}
          <button
            aria-pressed={included}
            onClick={() => setIncluded((v) => !v)}
            className={`flex min-h-11 items-center gap-1.5 rounded-lg border px-3 py-2 text-sm transition-colors ${
              included
                ? "border-[var(--tenant-primary)] bg-[var(--tenant-accent)] text-[var(--tenant-primary)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            Archiviert
          </button>

          {/* New button */}
          <a
            href={CMS_ROUTES.componentsNew}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-white transition-colors hover:opacity-90"
            style={{ background: "var(--tenant-primary)" }}
          >
            <Plus className="h-4 w-4" />
            Neue Komponente
          </a>
        </div>
      </div>

      {/* ── Error ──────────────────────────────────────────────────────────── */}
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* ── Table ────────────────────────────────────────────────────────────── */}
      <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <RefreshCw className="h-6 w-6 animate-spin text-[var(--muted)]" />
          </div>
        ) : components.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-2xl"
              style={{ background: "var(--tenant-accent)", color: "var(--tenant-primary)" }}
            >
              <FileText className="h-7 w-7" />
            </div>
            <p className="text-sm font-semibold text-[var(--foreground)]">
              Keine Komponenten gefunden
            </p>
            <p className="text-sm text-[var(--muted)]">
              Erstelle die erste wiederverwendbare Komponente.
            </p>
            <a
              href={CMS_ROUTES.componentsNew}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-white"
              style={{ background: "var(--tenant-primary)" }}
            >
              <Plus className="h-4 w-4" />
              Neue Komponente
            </a>
          </div>
        ) : (
          <table aria-label="Wiederverwendbare Inhalte" className="block w-full text-sm lg:table lg:table-fixed">
            <thead className="sr-only lg:not-sr-only lg:table-header-group">
              <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                <th scope="col" className="px-2 py-3 text-left text-xs font-semibold uppercase tracking-wide w-[23%] text-[var(--muted)]">Komponente</th>
                <th scope="col" className="px-2 py-3 text-left text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Typ</th>
                <th scope="col" className="px-2 py-3 text-left text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Status</th>
                <th scope="col" className="px-2 py-3 text-left text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Verwendungen</th>
                <th scope="col" className="px-2 py-3 text-left text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Zuletzt geändert</th>
                <th scope="col" className="px-2 py-3 text-right text-xs font-semibold uppercase tracking-wide w-44 text-[var(--muted)]">Aktionen</th>
              </tr>
            </thead>
            <tbody className="block lg:table-row-group divide-y divide-[var(--border)]">
              {components.map((c) => (
                <tr
                  key={c.id}
                  className="group flex flex-col items-start gap-2 px-4 py-4 lg:table-row lg:p-0 hover:bg-[var(--surface-2)] transition-colors"
                >
                  {/* Title + slug */}
                  <td className="min-w-0 max-w-full lg:px-2 lg:py-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium text-[var(--foreground)]">{c.title}</span>
                      <span className="text-xs text-[var(--muted)]">/{c.slug}</span>
                      {c.description && (
                        <span className="text-xs text-[var(--text-2)] line-clamp-1">{c.description}</span>
                      )}
                      {c.archivedAt && (
                        <span className="inline-flex items-center gap-1 text-xs text-amber-600 font-medium">
                          <ArchiveSceIcon className="h-3 w-3" /> Archiviert
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Type */}
                  <td className="min-w-0 max-w-full lg:px-2 lg:py-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-2.5 py-0.5 text-xs font-medium text-[var(--foreground)]">
                      <span className="text-[var(--tenant-primary)]">{TYPE_ICONS[c.type] ?? <FileText className="h-4 w-4" />}</span>
                      {getTypeLabel(c.type)}
                    </span>
                  </td>

                  {/* Status */}
                  <td className="min-w-0 max-w-full lg:px-2 lg:py-3">
                    <div className="flex flex-col gap-1">
                      <PublishBadge status={c.publishStatus} />
                      <ApprovalBadge status={c.approvalStatus} />
                    </div>
                  </td>

                  {/* Usage count */}
                  <td className="min-w-0 max-w-full lg:px-2 lg:py-3">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-semibold text-[var(--foreground)]">
                      <span className="lg:hidden">Verwendungen</span> {usageCounts[c.id] ?? 0}×
                    </span>
                  </td>

                  {/* Last modified */}
                  <td className="min-w-0 max-w-full lg:px-2 lg:py-3 text-xs text-[var(--muted)]">
                    <div className="flex flex-col gap-0.5">
                      <span><span className="lg:hidden">Geändert </span>{relativeTime(c.updatedAt)}</span>
                      {c.createdByUser && (
                        <span className="text-[var(--text-2)]">
                          {c.createdByUser.firstName} {c.createdByUser.lastName}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Actions */}
                  <td className="min-w-0 max-w-full lg:px-2 lg:py-3">
                    <div className="flex items-center justify-end gap-1">
                      {/* Edit */}
                      <a
                        href={`/dashboard/website/components/${c.id}/edit`}
                        className="inline-flex size-11 items-center justify-center rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)] transition-colors"
                        aria-label={`Bearbeiten · ${c.title}`} title="Bearbeiten"
                      >
                        <Pencil className="h-4 w-4" />
                      </a>

                      {/* Preview */}
                      <button
                        onClick={() => setPreviewComponent(c)}
                        className="inline-flex size-11 items-center justify-center rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)] transition-colors"
                        aria-label={`Vorschau · ${c.title}`} title="Vorschau"
                      >
                        <Eye className="h-4 w-4" />
                      </button>

                      <LibraryActions entry={c} open={openMenuId === c.id}
                        onOpenChange={open => setOpenMenuId(open ? c.id : null)}
                        duplicate={handleDuplicate} archive={handleArchive} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Preview Panel ─────────────────────────────────────────────────────── */}
      {previewComponent && (
        <Dialog open onClose={() => setPreviewComponent(null)}
          title={previewComponent.title}
          description={`${getTypeLabel(previewComponent.type)} · /${previewComponent.slug}`}
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setPreviewComponent(null)}
                className="fca-button-secondary min-h-11">
                Schliessen
              </button>
              <a href={`/dashboard/website/components/${previewComponent.id}/edit`}
                className="fca-button-primary inline-flex min-h-11 items-center gap-1.5">
                <Pencil className="size-4" aria-hidden />
                Bearbeiten
              </a>
            </div>
          }>
          <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
            {previewComponent.description && (
              <p className="text-sm text-[var(--text-2)]">{previewComponent.description}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <PublishBadge status={previewComponent.publishStatus} />
              <ApprovalBadge status={previewComponent.approvalStatus} />
            </div>
            <details className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <summary className="cursor-pointer text-sm font-medium">Konfiguration</summary>
              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-xs text-[var(--text-2)]">
                {JSON.stringify(previewComponent.config, null, 2)}
              </pre>
            </details>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function LibraryActions({entry, open, onOpenChange, duplicate, archive}: {
  entry: ReusableComponentAdminItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  duplicate: (id: string) => Promise<void>;
  archive: (id: string) => Promise<void>;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <div className="[&>button]:min-h-11 [&>button]:min-w-11">
      <SceOverflowMenu open={open} onOpenChange={onOpenChange} anchorRef={ref}
        triggerIcon={<MoreHorizontal size={16} aria-hidden />}
        triggerLabel={`Mehr Aktionen · ${entry.title}`} menuLabel={`Aktionen für ${entry.title}`}>
        <SceOverflowMenuItem icon={<Copy size={16} />} label="Duplizieren" onSelect={() => void duplicate(entry.id)} />
        <SceOverflowMenuItem icon={<History size={16} />} label="Versionshistorie"
          href={`/dashboard/website/components/${entry.id}/edit?tab=history#component-details`}
          onSelect={() => onOpenChange(false)} />
        {!entry.archivedAt && (
          <>
            <SceOverflowMenuDivider />
            <SceOverflowMenuItem icon={<ArchiveSceIcon className="size-4" />} destructive
              label="Archivieren" onSelect={() => void archive(entry.id)} />
          </>
        )}
      </SceOverflowMenu>
    </div>
  );
}
