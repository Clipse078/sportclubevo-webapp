"use client";
import {MembershipPeriodPill} from "./PersonMembershipPeriodPill";
import { MembershipCategoryPill } from "./MembershipCategoryManager";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";

import { useMemo, useState, useCallback, useEffect, useLayoutEffect, useRef, useId } from "react";
import Link from "next/link";
import IntentLink from "@/components/sce/navigation/IntentLink";
import { useRouter } from "next/navigation";
import { Search, ChevronRight, Filter, X, MoreHorizontal, Trash2, UserX } from "lucide-react";
import AdminAvatar from "@/components/admin/shared/AdminAvatar";
import { PersonPreview } from "@/components/shared/PersonPreview";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import { EmptyState } from "@/components/ui/page";
import { PersonRolePills } from "./PersonRolePills";
import { getPersonFunctionLabel } from "@/lib/people/functions";
import { badges,classified,matchesDirectoryFilter,DIRECTORY_PAGE_SIZE as BATCH_SIZE,type DirectoryWindow,type DirectoryFilter,type DirectoryReadAction,type PersonDirectoryRow,type QuickFilter } from "@/lib/people/directory-window";
import PersonDeleteButton from "./PersonDeleteButton";

type OrgUnitOption = { id: string; name: string };
type TeamOption = { id: string; name: string; shortName?: string | null };

type PersonDirectoryProps = {
  initialRole?:QuickFilter;
  persons: PersonDirectoryRow[];
  initialWindow?:DirectoryWindow;
  readWindowAction?:DirectoryReadAction;
  orgUnits: OrgUnitOption[];
  teams: TeamOption[];
  clubName?: string;
  canDelete?: boolean;
  onAddPerson?: () => void;
};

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
  initialWindow,
  readWindowAction,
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

  const [limit, setLimit] = useState(BATCH_SIZE);
  const [page,setPage]=useState(0);
  const [remoteChanged,setRemoteChanged]=useState(false);
  const [requestEpoch,setRequestEpoch]=useState(0);
  const filter=useMemo<DirectoryFilter>(()=>({query,role:quickFilter,orgUnitId:filterOrgUnitId,teamId:filterTeamId,status:filterStatus,page}),
    [query,quickFilter,filterOrgUnitId,filterTeamId,filterStatus,page]);
  const requestKey=JSON.stringify(filter)+":"+requestEpoch;
  const [snapshot,setSnapshot]=useState<{source:DirectoryWindow;key:string;window:DirectoryWindow|null}|null>(null);
  const remote=initialWindow!==undefined;
  const currentWindow=remote ? !remoteChanged ? initialWindow
    : snapshot && snapshot.source===initialWindow && snapshot.key===requestKey ? snapshot.window : undefined : undefined;
  const loading=remote&&currentWindow===undefined;
  const failed=remote&&currentWindow===null;
  useEffect(()=>{
    if(!initialWindow||!readWindowAction||!remoteChanged)return;
    let active=true;
    // Search, page and filter updates share a single latest-result identity.
    // No stale rows survive a changed query or denied response.
    const timer=setTimeout(()=>{
      void readWindowAction(filter).then(result=>{
        if(active)setSnapshot({source:initialWindow,key:requestKey,window:result.ok?result.page:null});
      }).catch(()=>{if(active)setSnapshot({source:initialWindow,key:requestKey,window:null});});
    },180);
    return ()=>{active=false;clearTimeout(timer);};
  },[initialWindow,readWindowAction,remoteChanged,filter,requestKey]);
  const focusIntent=useRef<{index:number;trigger:HTMLElement}|null>(null);
  const resetWindow=useCallback(()=>{
    // A newer search/filter intent supersedes a pending pagination focus.
    focusIntent.current=null;
    setLimit(BATCH_SIZE);setPage(0);setRemoteChanged(true);setRequestEpoch(n=>n+1);
  },[]);
  const filtered=useMemo(()=>visiblePersons.filter(p=>matchesDirectoryFilter(p,filter)),[visiblePersons,filter]);
  const visible=remote ? (currentWindow?.rows??[]).filter(p=>!deletedIds.has(p.id)) : filtered.slice(0,limit);
  const total=remote ? currentWindow?.total??0 : filtered.length;
  const statusCount=remote ? currentWindow?.statusCount??0 : visiblePersons.length;
  const allCount=remote ? currentWindow?.allCount??0 : persons.length;
  const assignedCount=remote ? currentWindow?.assignedCount??0 : visiblePersons.filter(classified).length;
  const list = useRef<HTMLDivElement>(null);
  const searchInput=useRef<HTMLInputElement>(null);
  // Commit focus with the matching page DOM, before it is painted. A passive
  // effect can run after the next page is visible (and leave keyboard users on
  // body). Never steal focus if the user moved to another control while loading.
  useLayoutEffect(() => {
    const intent=focusIntent.current;
    if (!intent || loading) return;
    focusIntent.current=null;
    const active=document.activeElement;
    if(active && active!==document.body && active!==intent.trigger) return;
    const target=list.current?.children[intent.index]?.querySelector("a");
    if(target)target.focus();else searchInput.current?.focus();
  }, [limit,currentWindow,loading]);

  const clearFilters = useCallback(() => {
    resetWindow();
    setFilterOrgUnitId("");
    setFilterTeamId("");
    setFilterStatus("active");
  }, [resetWindow]);

  return (
    <div className="space-y-5">
      {/* KPI row */}
      <dl aria-label="Personenübersicht" className="grid gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:grid-cols-3 sm:gap-4 sm:p-5">
        {[
          [filterStatus === "inactive" ? "Inaktive Personen" : "Aktive Personen", statusCount],
          ["Mit Zuordnung", assignedCount],
          [filterStatus === "inactive" ? "Ohne Zuordnung" : "Zuordnung prüfen", statusCount - assignedCount],
        ].map(([label, count]) => (
          <div key={label} className="flex min-w-0 items-center justify-between gap-2 sm:flex-col sm:items-start sm:justify-start sm:border-l sm:border-[var(--border)] sm:pl-5 sm:first:border-0 sm:first:pl-0">
            <dt className="text-sm font-medium text-[var(--text-2)]">{label}</dt>
            <dd className="text-base font-bold tabular-nums text-[var(--foreground)] sm:text-2xl">{loading||failed ? "–" : count}</dd>
          </div>
        ))}
      </dl>

      {/* Search + filter row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="sce-page-search min-h-11 sm:flex-1">
          <Search className="h-4 w-4 flex-shrink-0 text-[var(--muted)]" />
          <input
            type="text"
            ref={searchInput}
            aria-label="Personen suchen"
            className="h-full min-w-0"
            placeholder="Personen suchen…"
            value={query}
            onChange={(e) => { resetWindow(); setQuery(e.target.value); }}
            autoComplete="off"
            maxLength={180}
          />
          {query ? (
            <button
              type="button"
              onClick={() => { resetWindow(); setQuery(""); }}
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
                onChange={(e) => { resetWindow(); setFilterOrgUnitId(e.target.value); }}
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
                onChange={(e) => { resetWindow(); setFilterTeamId(e.target.value); }}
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
                  resetWindow();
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
            onClick={() => { resetWindow(); setQuickFilter(f.key); }}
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
      {!loading && !failed && (query.trim() || quickFilter !== "alle" || hasActiveFilters) ? (
        <p className="text-sm text-[var(--muted)]">
          {total} von {statusCount}{" "}
          {statusCount === 1 ? "Person" : "Personen"}
        </p>
      ) : null}

      {/* List */}
      {loading ? (
        <p role="status" className="py-6 text-sm text-[var(--muted)]">Personen werden geladen…</p>
      ) : failed ? (
        <div role="alert" className="rounded-xl border border-[var(--border)] p-4 text-sm">
          Personen konnten nicht geladen werden. <button type="button" className="fca-button-secondary min-h-11" onClick={()=>setRequestEpoch(n=>n+1)}>Erneut versuchen</button>
        </div>
      ) : allCount === 0 ? (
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
      ) : total === 0 ? (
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

      {!loading && !failed && total > 0 && (
        <div className="flex flex-col items-center gap-2">
          <p role="status" className="text-center text-xs text-[var(--muted)]">
            {remote && currentWindow && total>BATCH_SIZE
              ? `${currentWindow.page*BATCH_SIZE+1}–${currentWindow.page*BATCH_SIZE+visible.length} von ${total}`
              : visible.length < total ? visible.length + " von " + total : total}{" "}
            {total === 1 ? "Person" : "Personen"} angezeigt
          </p>
          {remote && currentWindow && currentWindow.pages>1 ? (
            <nav aria-label="Personenseiten" className="flex flex-wrap items-center justify-center gap-2">
              <button type="button" className="fca-button-secondary min-h-11" disabled={currentWindow.page===0}
                onClick={event=>{focusIntent.current={index:0,trigger:event.currentTarget};setRemoteChanged(true);setRequestEpoch(n=>n+1);setPage(currentWindow.page-1);}}>Zurück</button>
              <span className="text-xs tabular-nums text-[var(--muted)]">Seite {currentWindow.page+1} von {currentWindow.pages}</span>
              <button type="button" className="fca-button-secondary min-h-11" disabled={currentWindow.page+1>=currentWindow.pages}
                onClick={event=>{focusIntent.current={index:0,trigger:event.currentTarget};setRemoteChanged(true);setRequestEpoch(n=>n+1);setPage(currentWindow.page+1);}}>Weiter</button>
            </nav>
          ) : !remote && visible.length < total ? (
            <button type="button" className="fca-button-secondary min-h-11"
              onClick={event => {
                focusIntent.current={index:visible.length,trigger:event.currentTarget};
                setLimit(current => current + BATCH_SIZE);
              }}>
              Weitere {Math.min(BATCH_SIZE,total-visible.length)} anzeigen
            </button>
          ) : null}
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
            if(remote){setRemoteChanged(true);setRequestEpoch(n=>n+1);}
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
