"use client";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import { RegistrationFilter } from "./RegistrationFilter";
import styles from "./registrationLists.module.css";
import { RegistrationResults } from "./RegistrationResults";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

/**
 * components/admin/registrations/WaitingListWorkspace.tsx
 *
 * REG-WAIT-01D / REG-WAIT-01E: Premium operational Warteliste cockpit.
 * Phase 01E: Compact filter bar (no legacy selects), canonical coordinator filter.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  CheckCircle2,
  ClipboardList,
  Clock,
  Filter,
  Flag,
  UserCheck,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { SceTeamName } from "@/components/design-system/typography/SceTeamName";
import { registrationTypeLabels } from "@/lib/registrations/type-labels";
import { unpackWaitingEntries, type WaitingRows } from "@/lib/registrations/registration-rows";
import type { WaitingListEntryItem } from "@/lib/registrations/waiting-list-queries";
import type { AssignableUser } from "@/lib/registrations/workflow-types";
import {
  ACTIVE_WAITING_LIST_STATUSES,
  WAITING_LIST_PRIORITY_DOT,
  WAITING_LIST_PRIORITY_LABELS,
  WAITING_LIST_STATUS_COLORS,
  WAITING_LIST_STATUS_LABELS,
  formatWaitingListDate,
  getWaitingListNextStep,
  waitingListDuration,
} from "@/lib/registrations/waiting-list-ui";
import {
  CoordinatorFilterBar,
  WaitingListResponsibleDisplay,
} from "./WaitingListCoordinatorPicker";
import { RegistrationApplicantIdentity } from "./RegistrationApplicantIdentity";
import { WaitingListDetailDrawer } from "./WaitingListDetailDrawer";
import { RegistrationWorkspaceSearchInput } from "./RegistrationWorkspaceSearchInput";
import type { WaitingListPriority, WaitingListScopeType, WaitingListStatus } from "@prisma/client";

type Props = {
  timezone?: string;
  tenantSlug: string;
  initialEntries: WaitingRows;
  canEdit: boolean;
  canDelete: boolean;
  eligibleCoordinators: AssignableUser[];
  currentUserId: string | null;
  /** Page chrome owns the h1. */
  suppressPageTitle?: boolean;
};

type StatusFilter = "active" | "all" | "ended" | WaitingListStatus;
const ended = (entry: WaitingListEntryItem) => entry.status === "WITHDRAWN" || entry.status === "REJECTED";

function MetricCard({
  icon: Icon,
  label,
  value,
  tone,
  onClick,
  active,
}: {
  icon: typeof Clock;
  label: string;
  value: number;
  tone: "amber" | "blue" | "purple" | "emerald" | "slate" | "rose";
  onClick: () => void;
  active?: boolean;
}) {
  const toneClass: Record<typeof tone, string> = {
    amber: "text-amber-800",
    blue: "text-[var(--blue)]",
    purple: "text-purple-600",
    emerald: "text-emerald-600",
    slate: "text-slate-600",
    rose: "text-rose-600",
  };

  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "sce-kpi-card text-left transition-all",
        "cursor-pointer hover:shadow-md",
        active && "ring-2 ring-[var(--tenant-primary)] ring-offset-1",
      )}
    >
      <p className="sce-data-label flex items-center gap-1.5">
        <Icon className="h-3 w-3" aria-hidden />
        <span>{label}</span>
      </p>
      <p
        className={cn("mt-1.5 text-2xl font-bold", toneClass[tone])}
        style={{ fontFamily: "var(--font-display)" }}
      >
        {value}
      </p>
    </button>
  );
}

function FilterChip({
  label,
  onRemove,
}: {
  label: string;
  onRemove: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="inline-flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--surface-2)] px-2.5 py-1 text-[0.68rem] font-medium text-[var(--text-2)] hover:bg-[var(--surface-3)]"
    >
      {label}
      <X className="h-3 w-3" aria-hidden />
    </button>
  );
}

const SCOPE_TYPE_LABELS: Record<WaitingListScopeType, string> = {
  TARGET_GROUP: "Zielgruppe",
  ORG_UNIT: "Abteilung",
  TEAM_SEASON: "Team",
};

function scopeTypeLabel(entry: Pick<WaitingListEntryItem, "scopeType">) {
  return SCOPE_TYPE_LABELS[entry.scopeType];
}

export function WaitingListWorkspace({
  timezone,
  tenantSlug,
  initialEntries,
  canEdit,
  canDelete,
  eligibleCoordinators,
  currentUserId,
  suppressPageTitle = false,
}: Props) {
  const [entries, setEntries] = useState<WaitingListEntryItem[]>(() => unpackWaitingEntries(initialEntries));
  const [selectedEntry, setSelectedEntry] = useState<WaitingListEntryItem | null>(null);
  const detail = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const selectedId = selectedEntry?.id;

  useEffect(() => {
    if (selectedId) {
      detail.current?.focus({ preventScroll: true });
      detail.current?.scrollIntoView?.({ block: "start", behavior: "instant" });
    } else if (opener.current) {
      opener.current.focus({ preventScroll: true });
      opener.current.scrollIntoView?.({ block: "nearest", behavior: "instant" });
      opener.current = null;
    }
  }, [selectedId]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [priorityFilter, setPriorityFilter] = useState<WaitingListPriority | "">("");
  const [scopeFilter, setScopeFilter] = useState<WaitingListScopeType | "">("");
  const [responsibleFilter, setResponsibleFilter] = useState<string>("");

  const metrics = useMemo(() => {
    return {
      waiting: entries.filter((entry) => entry.status === "WAITING").length,
      contacted: entries.filter((entry) => entry.status === "CONTACTED").length,
      offered: entries.filter((entry) => entry.status === "OFFERED").length,
      placed: entries.filter((entry) => entry.status === "PLACED").length,
      ended: entries.filter(ended).length,
      archived: entries.filter((entry) => entry.status === "ARCHIVED").length,
    };
  }, [entries]);

  const filtered = useMemo(() => {
    let result = entries;

    if (statusFilter === "active") {
      result = result.filter((entry) => ACTIVE_WAITING_LIST_STATUSES.includes(entry.status));
    } else if (statusFilter === "ended") {
      result = result.filter(ended);
    } else if (statusFilter !== "all") {
      result = result.filter((entry) => entry.status === statusFilter);
    }

    if (priorityFilter) {
      result = result.filter((entry) => entry.priority === priorityFilter);
    }

    if (scopeFilter) {
      result = result.filter((entry) => entry.scopeType === scopeFilter);
    }

    if (responsibleFilter) {
      result = result.filter((entry) => entry.responsibleUserId === responsibleFilter);
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter((entry) => {
        const name = `${entry.registration.firstName} ${entry.registration.lastName}`.toLowerCase();
        const personName = entry.person
          ? `${entry.person.firstName} ${entry.person.lastName}`.toLowerCase()
          : "";
        const email = entry.registration.email.toLowerCase();
        return name.includes(q) || personName.includes(q) || email.includes(q);
      });
    }

    return result;
  }, [entries, statusFilter, priorityFilter, scopeFilter, responsibleFilter, search]);

  const scopeLabel = (entry: WaitingListEntryItem) =>
    entry.targetGroup?.name ??
    entry.orgUnit?.name ??
    (entry.teamSeason
      ? `${entry.teamSeason.team.name} — ${entry.teamSeason.displayName}`
      : "—");

  const applicantFirstName = (entry: WaitingListEntryItem) =>
    entry.person?.firstName ?? entry.registration.firstName;

  const applicantLastName = (entry: WaitingListEntryItem) =>
    entry.person?.lastName ?? entry.registration.lastName;

  const registrationRawShape = (entry: WaitingListEntryItem) => ({
    id: entry.registration.id,
    firstName: entry.registration.firstName,
    lastName: entry.registration.lastName,
    email: entry.registration.email,
    phone: entry.registration.phone ?? null,
    birthDate: entry.registration.birthDate,
    birthYear: entry.registration.birthYear,
    message: entry.registration.message ?? null,
    payloadJson: entry.registration.payloadJson ?? null,
    source: entry.registration.source ?? null,
    submittedAt: entry.registration.submittedAt,
  });

  const handleUpdate = (updated: WaitingListEntryItem) => {
    setEntries((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
    setSelectedEntry(updated);
  };

  const handleDelete = () => {
    setEntries((prev) => prev.filter((entry) => entry.id !== selectedEntry?.id));
    setSelectedEntry(null);
  };

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("active");
    setPriorityFilter("");
    setScopeFilter("");
    setResponsibleFilter("");
  };

  const hasActiveFilters = Boolean(
    search.trim() ||
      statusFilter !== "active" ||
      priorityFilter ||
      scopeFilter ||
      responsibleFilter,
  );

  const activeFilterChips = [
    statusFilter !== "active"
      ? {
          key: "status",
          label:
            statusFilter === "all"
              ? "Status: Alle"
              : statusFilter === "ended" ? "Status: Abgesagt / beendet"
              : `Status: ${WAITING_LIST_STATUS_LABELS[statusFilter]}`,
          onRemove: () => setStatusFilter("active"),
        }
      : null,
    priorityFilter
      ? {
          key: "priority",
          label: `Priorität: ${WAITING_LIST_PRIORITY_LABELS[priorityFilter]}`,
          onRemove: () => setPriorityFilter(""),
        }
      : null,
    scopeFilter
      ? {
          key: "scope",
          label: `Ebene: ${SCOPE_TYPE_LABELS[scopeFilter]}`,
          onRemove: () => setScopeFilter(""),
        }
      : null,
    responsibleFilter
      ? {
          key: "responsible",
          label:
            responsibleFilter === currentUserId
              ? "Mir zugewiesen"
              : `Koordinator: ${
                  eligibleCoordinators.find((user) => user.id === responsibleFilter)?.firstName ?? ""
                } ${
                  eligibleCoordinators.find((user) => user.id === responsibleFilter)?.lastName ?? ""
                }`.trim(),
          onRemove: () => setResponsibleFilter(""),
        }
      : null,
    search.trim()
      ? {
          key: "search",
          label: `Suche: ${search.trim()}`,
          onRemove: () => setSearch(""),
        }
      : null,
  ].filter(Boolean) as { key: string; label: string; onRemove: () => void }[];

  const statusFilterOptions = [

    { value: "all" as const, label: "Alle Status" },
    { value: "ended" as const, label: "Abgesagt / beendet" },
    ...(Object.entries(WAITING_LIST_STATUS_LABELS) as [WaitingListStatus, string][]).map(([key, label]) => ({
      value: key,
      label,
    })),
  ];

  const priorityFilterOptions = (Object.entries(WAITING_LIST_PRIORITY_LABELS) as [WaitingListPriority, string][]).map(
    ([key, label]) => ({ value: key, label }),
  );

  const scopeFilterOptions = [
    { value: "TARGET_GROUP" as WaitingListScopeType, label: "Zielgruppe" },
    { value: "ORG_UNIT" as WaitingListScopeType, label: "Abteilung" },
    { value: "TEAM_SEASON" as WaitingListScopeType, label: "Team / Saison" },
  ];

  return (
    <div className="flex h-full min-h-0">
      <div
        className={cn(
          styles.workspace, "flex min-w-0 flex-1 flex-col",
          selectedEntry ? "hidden lg:flex" : "flex",
        )}
      >
        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="mb-3">
          {suppressPageTitle ? null : (
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h1
                className="flex items-center gap-2 text-xl font-bold text-[var(--foreground)]"
                style={{ fontFamily: "var(--font-display)" }}
              >
                <ProductDomainSceIcon name="requirements" size={20} className="h-5 w-5 text-[var(--tenant-primary)]" />
                Warteliste
              </h1>
              <p className="mt-0.5 text-sm text-[var(--muted)]">
                Übersicht und Verwaltung der Wartelisten-Einträge
              </p>
            </div>
          </div>
          )}

          {/* ── KPI metrics — clickable to filter by status ─────────────── */}
          <div className={styles.metrics}>
            <MetricCard
              icon={Clock}
              label="Wartend"
              value={metrics.waiting}
              tone="amber"
              active={statusFilter === "WAITING"}
              onClick={() => setStatusFilter((v) => (v === "WAITING" ? "active" : "WAITING"))}
            />
            <MetricCard
              icon={UserCheck}
              label="Kontaktiert"
              value={metrics.contacted}
              tone="blue"
              active={statusFilter === "CONTACTED"}
              onClick={() => setStatusFilter((v) => (v === "CONTACTED" ? "active" : "CONTACTED"))}
            />
            <MetricCard
              icon={Flag}
              label="Angebot gemacht"
              value={metrics.offered}
              tone="purple"
              active={statusFilter === "OFFERED"}
              onClick={() => setStatusFilter((v) => (v === "OFFERED" ? "active" : "OFFERED"))}
            />
            <MetricCard
              icon={CheckCircle2}
              label="Platziert"
              value={metrics.placed}
              tone="emerald"
              active={statusFilter === "PLACED"}
              onClick={() => setStatusFilter((v) => (v === "PLACED" ? "active" : "PLACED"))}
            />
            <MetricCard
              icon={X}
              label="Abgesagt / beendet"
              value={metrics.ended}
              tone="rose"
              active={statusFilter === "ended"}
              onClick={() => setStatusFilter(v => v === "ended" ? "active" : "ended")}
            />
            <MetricCard
              icon={Archive}
              label="Archiviert"
              value={metrics.archived}
              tone="slate"
              active={statusFilter === "ARCHIVED"}
              onClick={() => setStatusFilter((v) => (v === "ARCHIVED" ? "active" : "ARCHIVED"))}
            />
          </div>

          {/* ── Filter bar ──────────────────────────────────────────────── */}
          <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className={styles.filters}>
              <RegistrationWorkspaceSearchInput
                value={search}
                onChange={setSearch}
                placeholder="Name, E-Mail suchen…"
                ariaLabel="Suchen"
              />

              {/* Compact filter dropdowns */}
              <RegistrationFilter<StatusFilter>
                label="Status"
                resetLabel="Aktiv"
                value={statusFilter === "active" ? "" : statusFilter}
                onChange={(v) => setStatusFilter(v || "active")}
                options={statusFilterOptions as { value: StatusFilter; label: string }[]}
                active={statusFilter !== "active"}
              />

              <RegistrationFilter<WaitingListPriority>
                label="Priorität"
                value={priorityFilter}
                onChange={setPriorityFilter}
                options={priorityFilterOptions}
              />

              <RegistrationFilter<WaitingListScopeType>
                label="Ebene"
                value={scopeFilter}
                onChange={setScopeFilter}
                options={scopeFilterOptions}
              />

              <CoordinatorFilterBar
                eligibleCoordinators={eligibleCoordinators}
                value={responsibleFilter}
                onChange={setResponsibleFilter}
                currentUserId={currentUserId}
              />

              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]"
                  aria-label="Alle Filter zurücksetzen"
                >
                  <X className="h-3 w-3" aria-hidden />
                  Zurücksetzen
                </button>
              ) : null}
            </div>

            <p className="mt-2 text-xs text-[var(--text-2)]" role="status">
              {filtered.length} von {entries.length} Einträgen
              {statusFilter === "active" && " · Aktive Warteliste"}
            </p>

            {activeFilterChips.length > 0 ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-[0.68rem] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Aktive Filter
                </span>
                {activeFilterChips.map((chip) => (
                  <FilterChip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {/* ── Table ──────────────────────────────────────────────────────── */}
        <div className="sce-integrated-list flex-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-20 text-center">
              {entries.length === 0 ? (
                <>
                  <ProductDomainSceIcon name="requirements" size={48} className="h-10 w-10 text-[var(--muted)]" />
                  <div>
                    <p className="font-semibold text-[var(--foreground)]">Warteliste ist leer</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      Anmeldungen können über den Workflow-Bereich auf die Warteliste gesetzt werden.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <Filter className="h-8 w-8 text-[var(--muted)]" aria-hidden />
                  <div>
                    <p className="font-semibold text-[var(--foreground)]">Keine Einträge gefunden</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">Bitte Filter anpassen.</p>
                  </div>
                </>
              )}
            </div>
          ) : (
            <RegistrationResults rows={filtered} key={JSON.stringify([search, statusFilter, priorityFilter, scopeFilter, responsibleFilter])}>
              {visible => (
            <table className={cn(styles.waiting,"w-full text-sm")}>
              <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--surface-2)]">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-2)]">
                    Bewerber/in
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-2)]">
                    Typ
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-2)]">
                    Ziel
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-2)]">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden /> Seit
                    </span>
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-2)]">
                    Priorität
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-2)]">
                    <span className="flex items-center gap-1">
                      <UserCheck className="h-3 w-3" aria-hidden /> Verantwortlich
                    </span>
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-2)]">
                    Status
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-[var(--text-2)]">
                    Nächster Schritt
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {visible.map((entry) => {
                  const isSelected = selectedEntry?.id === entry.id;
                  return (
                    <tr
                      key={entry.id}
                      onClick={event => {
                        opener.current = event.currentTarget.querySelector<HTMLButtonElement>("[data-open-applicant]");
                        setSelectedEntry(entry);
                      }}
                      className={cn(
                        "cursor-pointer transition-colors hover:bg-[var(--surface-2)]",
                        isSelected &&
                          "border-l-[3px] border-l-[var(--tenant-primary)] bg-[var(--tenant-primary)]/5 hover:bg-[var(--tenant-primary)]/8",
                      )}
                    >
                      <td className="px-4 py-3">
                        <RegistrationApplicantIdentity
                          onOpen={button => {
                            opener.current = button;
                            setSelectedEntry(entry);
                          }}
                          firstName={applicantFirstName(entry)}
                          lastName={applicantLastName(entry)}
                          registration={registrationRawShape(entry)}
                          personId={entry.personId ?? entry.registration.personId}
                          personDateOfBirth={entry.person?.dateOfBirth ?? null}
                          timezone={timezone}
                          metadataVariant="inline"
                          showClubManagementState
                        />
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs text-[var(--foreground)]">{registrationTypeLabels[entry.registration.type] ?? entry.registration.type}</p>
                      </td>
                      <td className="px-4 py-3">
                        {entry.teamSeason ? (
                          <p className="text-xs font-medium text-[var(--foreground)]">
                            <SceTeamName density="COMPACT" lineClamp={1}>
                              {entry.teamSeason.team.name}
                            </SceTeamName>
                            {entry.teamSeason.displayName?.trim() &&
                              entry.teamSeason.displayName.trim().toLowerCase() !== entry.teamSeason.team.name.trim().toLowerCase() && (
                              <span className="block text-[var(--text-2)]">{entry.teamSeason.displayName}</span>
                            )}
                          </p>
                        ) : (
                          <p className="text-xs font-medium text-[var(--foreground)]">{scopeLabel(entry)}</p>
                        )}
                        <p className="text-[0.68rem] text-[var(--muted)]">{scopeTypeLabel(entry)}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="text-[var(--foreground)]">{formatWaitingListDate(entry.addedAt, timezone)}</p>
                        <p className="text-[var(--muted)]">{waitingListDuration(entry.addedAt, timezone)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--foreground)]">
                          <span
                            className={cn("h-2 w-2 rounded-full", WAITING_LIST_PRIORITY_DOT[entry.priority])}
                            aria-hidden
                          />
                          {WAITING_LIST_PRIORITY_LABELS[entry.priority]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {entry.responsibleUser ? (
                          <WaitingListResponsibleDisplay
                            firstName={entry.responsibleUser.firstName}
                            lastName={entry.responsibleUser.lastName}
                            email={entry.responsibleUser.email}
                            compact
                          />
                        ) : (
                          <span className="text-xs italic text-[var(--muted)]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span data-sce-status-tone={sceStatusTone(WAITING_LIST_STATUS_LABELS[entry.status])}
                          className={cn(
                            "inline-flex min-h-6 max-w-full items-center rounded-xl border px-2 text-xs font-semibold",
                            WAITING_LIST_STATUS_COLORS[entry.status],
                          )}
                        >
                          {WAITING_LIST_STATUS_LABELS[entry.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--foreground)]">
                        {getWaitingListNextStep(entry.status)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
              )}
            </RegistrationResults>
          )}
        </div>
      </div>

      {selectedEntry ? (
        <aside ref={detail} aria-label="Wartelistendetails" tabIndex={-1}
          className="w-full min-w-0 flex-shrink-0 scroll-mt-16 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] lg:ml-3 lg:w-[480px]">
          <WaitingListDetailDrawer
            timezone={timezone}
            key={selectedEntry.id}
            entry={selectedEntry}
            tenantSlug={tenantSlug}
            canEdit={canEdit}
            canDelete={canDelete}
            eligibleCoordinators={eligibleCoordinators}
            onClose={() => setSelectedEntry(null)}
            onUpdate={handleUpdate}
            onDelete={handleDelete}
            currentUserId={currentUserId}
          />
        </aside>
      ) : null}
    </div>
  );
}
