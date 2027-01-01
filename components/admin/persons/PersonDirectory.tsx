"use client";
import {MembershipPeriodPill} from "./PersonMembershipPeriodPill";
import { MembershipCategoryPill } from "./MembershipCategoryManager";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import { useMemo, useState, useCallback, useEffect, useRef, useId } from "react";
import Link from "next/link";
import IntentLink from "@/components/sce/navigation/IntentLink";
import { useRouter } from "next/navigation";
import { Search, ChevronRight, Filter, X, MoreHorizontal, Trash2, UserX } from "lucide-react";
import AdminAvatar from "@/components/admin/shared/AdminAvatar";
import { PersonPreview } from "@/components/shared/PersonPreview";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import { EmptyState } from "@/components/ui/page";
import { PersonRolePills } from "./PersonRolePills";
import { PERSON_FUNCTION_GROUPS, getPersonFunctionLabel } from "@/lib/people/functions";
import type { PersonDirectoryRow as DirectoryEntry } from "@/lib/people/queries";
type PersonDirectoryRow = DirectoryEntry & { linkedChildren?: string[]; club?: import("@/lib/people/directory-labels").ClubLabels };
import PersonDeleteButton from "./PersonDeleteButton";

type OrgUnitOption = { id: string; name: string };
type TeamOption = { id: string; name: string; shortName?: string | null };

type PersonDirectoryProps = {
  initialRole?:QuickFilter;
  persons: PersonDirectoryRow[];
  orgUnits: OrgUnitOption[];
  teams: TeamOption[];
  clubName?: string;
  canDelete?: boolean;
  onAddPerson?: () => void;
};

const BATCH_SIZE = 40;

type QuickFilter =
  | "alle"
  | "spieler"
  | "trainer_staff"
  | "vereinsleitung"
  | "freiwillige"
  | "funktionen" | "mitglieder" | "ohne_zuordnung";

const QUICK_FILTERS: { key: QuickFilter; label: string }[] = [
  { key: "alle", label: "Alle" },
  { key: "spieler", label: "Spieler" },
  { key: "trainer_staff", label: "Trainer & Staff" },
  { key: "vereinsleitung", label: "Vereinsleitung" },
  { key: "freiwillige", label: "Freiwillige" },
  { key: "mitglieder", label: "Mitglieder" },
  { key: "funktionen", label: "Weitere Funktionen" },
  { key: "ohne_zuordnung", label: "Zuordnung prüfen" },
];

const FUNCTION_GROUPS: Record<string, string[]> = {
  spieler: ["SPIELER"],
  trainer_staff: [...PERSON_FUNCTION_GROUPS.TRAINER_STAFF, "CARE", "EQUIPMENT"],
  vereinsleitung: ["VEREINSFUNKTIONAER", "VORSTANDSMITGLIED", "PRAESIDENT", "VIZEPRAESIDENT", "KOORDINATOR"],
  freiwillige: ["FREIWILLIGER"],
};

function classified(p: PersonDirectoryRow) {
  return !!(p.assignments.length || p.linkedChildren?.length || p.club?.player ||
    p.club?.functions.length || p.club?.external.length || p.club?.memberships.length);
}

function badges(p: PersonDirectoryRow) {
  const c = p.club;
  if (!p.isActive && !classified(p)) return p.club?.account ? ["Benutzerkonto"] : [];
  if (!classified(p)) return c?.account ? ["Benutzerkonto", "Zuordnung prüfen"] : ["Zuordnung prüfen"];
  if (!c) return [];
  return [...new Set([
    ...(c.player && !p.assignments.some(a=>a.functionKey==="SPIELER") ? ["Spieler/in"] : []),
    ...(c.player && !p.assignments.some(a=>a.team) && !c.external.length ? ["Ohne Team"] : []),
    ...c.external.map(name=>name+" · Extern"), ...c.functions, ...c.memberships,
  ])];
}

function matchesQuickFilter(person: PersonDirectoryRow, filter: QuickFilter): boolean {
  if (filter === "alle") return true;
  if (filter === "ohne_zuordnung") {
    return person.isActive && !classified(person);
  }
  if (filter === "trainer_staff" && person.trainerProfile) return true;
  if (filter === "spieler" && person.club?.player) return true;
  if (filter === "mitglieder") return !!person.club?.memberships.length;
  if (filter === "funktionen") return !!person.club?.functions.length;
  const keys = FUNCTION_GROUPS[filter] ?? [];
  return person.assignments.some(
    (a) => a.status === "ACTIVE" && a.functionKey && keys.includes(a.functionKey),
  );
}

function AssignmentTag({
  assignment,
}: {
  assignment: PersonDirectoryRow["assignments"][number];
}) {
  const label = assignment.team?.shortName ?? assignment.team?.name ?? assignment.orgUnit?.name ?? "";
  if (!label) return null;
  return (
    <span className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 max-w-full text-xs [overflow-wrap:anywhere] font-medium text-[var(--text-2)]">
      {label}
    </span>
  );
}

export default function PersonDirectory({
  initialRole="alle",
  persons,
  orgUnits,
  teams,
  clubName,
  canDelete = false,
  onAddPerson,
}: PersonDirectoryProps) {
  const router = useRouter();
  const filterId = useId();
  const [query, setQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>(initialRole);
  const [filterOrgUnitId, setFilterOrgUnitId] = useState<string>("");
  const [filterTeamId, setFilterTeamId] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<"active" | "inactive">("active");
  const [showFilters, setShowFilters] = useState(false);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [personToDelete, setPersonToDelete] = useState<{ id: string; name: string } | null>(null);

  const hasActiveFilters =
    filterOrgUnitId !== "" || filterTeamId !== "" || filterStatus === "inactive";

  const visiblePersons = useMemo(() => persons.filter(p =>
    !deletedIds.has(p.id) && p.isActive === (filterStatus === "active")
  ), [persons, filterStatus, deletedIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    return visiblePersons.filter((p) => {
      // Text search
      if (q) {
        const fullName = p.name.toLowerCase();
        const email = (p.email ?? "").toLowerCase();
        if (!badges(p).some(b=>b.toLowerCase().includes(q)) && !fullName.includes(q) && !email.includes(q) && !p.linkedChildren?.some(name=>name.toLowerCase().includes(q))) return false;
      }

      // Quick filter
      if (!matchesQuickFilter(p, quickFilter)) return false;

      // OrgUnit filter
      if (filterOrgUnitId) {
        const hasOrgUnit = p.assignments.some(
          (a) => a.orgUnit?.id === filterOrgUnitId,
        );
        if (!hasOrgUnit) return false;
      }

      // Team filter
      if (filterTeamId) {
        const hasTeam = p.assignments.some((a) => a.team?.id === filterTeamId);
        if (!hasTeam) return false;
      }


      return true;
    });
  }, [visiblePersons, query, quickFilter, filterOrgUnitId, filterTeamId]);

  // Keep filters global, but mount only the requested rows and their avatars.
  const [limit, setLimit] = useState(BATCH_SIZE);
  const visible = filtered.slice(0, limit);
  const list = useRef<HTMLDivElement>(null);
  const focusIndex = useRef<number | null>(null);
  useEffect(() => {
    if (focusIndex.current === null) return;
    list.current?.children[focusIndex.current]?.querySelector("a")?.focus({ preventScroll: true });
    focusIndex.current = null;
  }, [limit]);

  const clearFilters = useCallback(() => {
    setLimit(BATCH_SIZE);
    setFilterOrgUnitId("");
    setFilterTeamId("");
    setFilterStatus("active");
  }, []);

  const assignedCount = visiblePersons.filter(classified).length;

  return (
    <div className="space-y-5">
      {/* KPI row */}
      <dl aria-label="Personenübersicht" className="grid gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:grid-cols-3 sm:gap-4 sm:p-5">
        {[
          [filterStatus === "inactive" ? "Inaktive Personen" : "Aktive Personen", visiblePersons.length],
          ["Mit Zuordnung", assignedCount],
          [filterStatus === "inactive" ? "Ohne Zuordnung" : "Zuordnung prüfen", visiblePersons.length - assignedCount],
        ].map(([label, count]) => (
          <div key={label} className="flex min-w-0 items-center justify-between gap-2 sm:flex-col sm:items-start sm:justify-start sm:border-l sm:border-[var(--border)] sm:pl-5 sm:first:border-0 sm:first:pl-0">
            <dt className="text-sm font-medium text-[var(--text-2)]">{label}</dt>
            <dd className="text-base font-bold tabular-nums text-[var(--foreground)] sm:text-2xl">{count}</dd>
          </div>
        ))}
      </dl>

      {/* Search + filter row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="sce-page-search min-h-11 sm:flex-1">
          <Search className="h-4 w-4 flex-shrink-0 text-[var(--muted)]" />
          <input
            type="text"
            aria-label="Personen suchen"
            className="h-full min-w-0"
            placeholder="Name oder E-Mail suchen…"
            value={query}
            onChange={(e) => { setLimit(BATCH_SIZE); setQuery(e.target.value); }}
            autoComplete="off"
          />
          {query ? (
            <button
              type="button"
              onClick={() => { setLimit(BATCH_SIZE); setQuery(""); }}
              className="min-h-11 flex-shrink-0 text-sm font-medium text-[var(--muted)] hover:text-[var(--foreground)]"
            >
              Suche leeren
            </button>
          ) : null}
        </div>
        <button
          type="button"
          aria-expanded={showFilters}
          onClick={() => setShowFilters((v) => !v)}
          className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
            showFilters || hasActiveFilters
              ? "border-[var(--sce-primary)] bg-[var(--sce-accent)] text-[var(--sce-primary)]"
              : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)]"
          }`}
        >
          <Filter className="h-4 w-4" />
          Filter
          {hasActiveFilters ? (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--sce-primary)] text-xs font-bold text-white">
              {[filterOrgUnitId, filterTeamId, filterStatus === "inactive"].filter(Boolean).length}
            </span>
          ) : null}
        </button>
      </div>

      {/* Filter panel */}
      {showFilters ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor={filterId + "-Organisationseinheit"} className="fca-label block">Organisationseinheit</label>
              <select
                id={filterId + "-Organisationseinheit"}
                value={filterOrgUnitId}
                onChange={(e) => { setLimit(BATCH_SIZE); setFilterOrgUnitId(e.target.value); }}
                className="fca-input min-h-11 min-w-0 max-w-full"
              >
                <option value="">Alle</option>
                {orgUnits.map((ou) => (
                  <option key={ou.id} value={ou.id}>
                    {ou.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={filterId + "-Team"} className="fca-label block">Team</label>
              <select
                id={filterId + "-Team"}
                value={filterTeamId}
                onChange={(e) => { setLimit(BATCH_SIZE); setFilterTeamId(e.target.value); }}
                className="fca-input min-h-11 min-w-0 max-w-full"
              >
                <option value="">Alle</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.shortName ?? t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={filterId + "-Status"} className="fca-label block">Status</label>
              <select
                id={filterId + "-Status"}
                value={filterStatus}
                onChange={(e) => {
                  setLimit(BATCH_SIZE);
                  setFilterStatus(e.target.value === "inactive" ? "inactive" : "active");
                }}
                className="fca-input min-h-11 min-w-0 max-w-full"
              >
                <option value="active">Aktiv</option>
                <option value="inactive">Inaktiv</option>
              </select>
            </div>
          </div>
          {hasActiveFilters ? (
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)]"
              >
                <X className="h-3.5 w-3.5" />
                Filter zurücksetzen
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Quick filter chips */}
      <div className="flex flex-wrap gap-2">
        {QUICK_FILTERS.map((f) => (
          <button
            key={f.key}
            aria-pressed={quickFilter === f.key}
            type="button"
            onClick={() => { setLimit(BATCH_SIZE); setQuickFilter(f.key); }}
            className={`min-h-11 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              quickFilter === f.key
                ? "bg-[var(--sce-primary)] text-white shadow-sm"
                : "bg-[var(--surface-2)] text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--foreground)]"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Result count */}
      {(query.trim() || quickFilter !== "alle" || hasActiveFilters) ? (
        <p className="text-sm text-[var(--muted)]">
          {filtered.length} von {visiblePersons.length}{" "}
          {visiblePersons.length === 1 ? "Person" : "Personen"}
        </p>
      ) : null}

      {/* List */}
      {persons.length === 0 ? (
        <EmptyState
          icon={<ProductDomainSceIcon name="people" size={48} />}
          heading="Noch keine Personen erfasst"
          description="Erfasse Spieler/innen, Trainer/innen, Funktionäre und weitere Personen und ordne sie direkt deiner Vereinsorganisation zu."
          action={
            onAddPerson ? (
              <button
                type="button"
                onClick={onAddPerson}
                className="fca-button-primary"
              >
                + Erste Person hinzufügen
              </button>
            ) : (
              <Link href="/dashboard/persons/new" className="fca-button-primary">
                + Erste Person hinzufügen
              </Link>
            )
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<UserX className="h-10 w-10" />}
          heading="Keine Treffer"
          description="Passe die Suche oder die Filter an."
        />
      ) : (
        <div ref={list} className="sce-integrated-list">
          {visible.map((person, idx) => {
            const isLast = idx === visible.length - 1;
            const activeAssignments = person.assignments.filter(
              (a) => a.status === "ACTIVE",
            );
            const functions = activeAssignments.flatMap(a => a.functionKey ? [a.functionKey] : []);
            const teamTags = activeAssignments
              .filter((a, i, all) => a.team && all.findIndex(b => b.team?.id === a.team?.id) === i)
              .slice(0, 3);
            const orgNames = [
              ...new Set(
                activeAssignments
                  .filter((a) => a.orgUnit && !a.team)
                  .map((a) => a.orgUnit!.name),
              ),
            ].slice(0, 2);

            const primaryLink = (
                <IntentLink
                  href={`/dashboard/persons/${person.id}`}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 sm:gap-4"
                >
                  {/* Avatar */}
                  {!person.isActive && <AdminAvatar name={person.name} imageSrc={person.imageUrl} size="sm" />}

                  {/* Name + functions + teams */}
                  <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere] text-[var(--foreground)]">
                        {person.name}
                      </span>
                      {!person.isActive && <AdminStatusPill label="Inaktiv" tone="muted" />}
                    </div>
                    {functions.length ? (
                      <PersonRolePills roles={functions} />
                    ) : null}
                    {badges(person).filter(label=>!person.club?.membershipPeriods?.some(m=>m.label===label)).map(label => Object.hasOwn(person.club?.membershipColors ?? {}, label) ? <MembershipCategoryPill key={label} name={label} colorHex={person.club!.membershipColors![label]} /> : (
                      <span key={label} className="inline-flex rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-xs font-medium text-[var(--foreground)]">{label}</span>
                    ))}
                    {Boolean(person.club?.membershipPeriods?.length) && <div role="group" aria-label="Aktuelle Mitgliedschaften" className="mt-1 flex flex-wrap items-center gap-1.5">
                      {person.club!.membershipPeriods!.map((period,i)=><MembershipPeriodPill key={period.label+":"+period.startsOn+":"+i} period={period}/>)}
                    </div>}
                    {person.linkedChildren?.length ? (
                      <p className="mt-1 text-xs font-medium text-[var(--sce-accent)]">Elternkontakt für {person.linkedChildren.join(", ")}</p>
                    ) : null}

                    {/* Team tags + org names */}
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {teamTags.map((a) => (
                        <AssignmentTag key={a.id} assignment={a} />
                      ))}
                      {orgNames.map((n) => (
                        <span
                          key={n}
                          className="inline-flex items-center gap-1 max-w-full text-xs [overflow-wrap:anywhere] text-[var(--muted)]"
                        >
                          <ProductDomainSceIcon name="org-unit" size={12} />
                          {n}
                        </span>
                      ))}
                      {person.email && !teamTags.length && !orgNames.length ? (
                        <span className="min-w-0 text-xs [overflow-wrap:anywhere] text-[var(--muted)]">
                          {person.email}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </IntentLink>
            );
            const previewAssignments = [...new Set(activeAssignments.map(a=>[a.functionKey?getPersonFunctionLabel(a.functionKey):null,a.team?.name??a.orgUnit?.name,a.season?.name].filter(Boolean).join(" · ")).filter(Boolean))].slice(0,2);
            const previewFunctions = [...new Set(functions.map(key => getPersonFunctionLabel(key)))].slice(0,2).join(" · ");
            return (
              <div
                key={person.id}
                className={`group flex items-center gap-2 px-3 py-4 sm:gap-4 sm:px-5 transition hover:bg-[var(--surface-2)] ${
                  !isLast ? "border-b border-[var(--border)]" : ""
                }`}
              >
                {/* Clickable row area (navigates to detail) */}
                {person.isActive ? <PersonPreview layout="block" key={person.id} name={person.name} club={clubName} imageUrl={person.imageUrl}
                  size={36} contextLabel={previewFunctions || undefined} assignments={previewAssignments}
                  profileHref={`/dashboard/persons/${person.id}`} primaryAction={primaryLink} /> : primaryLink}


                {/* Right: status + chevron + optional ••• menu */}
                <div className="flex flex-shrink-0 items-center gap-2">
                  <ChevronRight className="hidden h-4 w-4 text-[var(--muted)] transition sm:block group-hover:translate-x-0.5 group-hover:text-[var(--sce-primary)] motion-reduce:transform-none" />
                    {canDelete && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuId(openMenuId === person.id ? null : person.id);
                        }}
                        className="flex h-11 w-11 items-center justify-center rounded text-[var(--muted)] hover:bg-[var(--surface-3)] hover:text-[var(--foreground)]"
                        aria-label="Mehr Optionen"
                        aria-describedby={`${filterId}-menu-person-${person.id}`}
                        aria-expanded={openMenuId === person.id}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                        <span id={`${filterId}-menu-person-${person.id}`} className="sr-only">{person.name}</span>
                      </button>
                      {openMenuId === person.id && (
                        <>
                          <div
                            className="fixed inset-0 z-10"
                            onClick={() => setOpenMenuId(null)}
                          />
                          <div className="absolute right-0 top-8 z-20 min-w-[190px] rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuId(null);
                                setPersonToDelete({ id: person.id, name: person.name });
                              }}
                              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-[0.8rem] text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Endgültig löschen
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filtered.length > 0 && (
        <div className="flex flex-col items-center gap-2">
          <p role="status" className="text-center text-xs text-[var(--muted)]">
            {visible.length < filtered.length ? visible.length + " von " : ""}{filtered.length}{" "}
            {filtered.length === 1 ? "Person" : "Personen"} angezeigt
          </p>
          {visible.length < filtered.length && (
            <button type="button" className="fca-button-secondary min-h-11"
              onClick={() => {
                focusIndex.current = visible.length;
                setLimit(current => current + BATCH_SIZE);
              }}>
              Weitere {Math.min(BATCH_SIZE, filtered.length - visible.length)} anzeigen
            </button>
          )}
        </div>
      )}

      {/* Confirmation dialog for list-row hard-delete — mounted outside the
          transient dropdown so React cannot unmount it before the Dialog opens. */}
      {personToDelete && (
        <PersonDeleteButton
          key={personToDelete.id}
          personId={personToDelete.id}
          personName={personToDelete.name}
          autoOpen
          onCancel={() => setPersonToDelete(null)}
          onSuccess={() => {
            setDeletedIds((prev) => new Set([...prev, personToDelete.id]));
            setPersonToDelete(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
