import { sceStatusTone } from "@/lib/design-system/status-tone";
import Link from "next/link";
import IntentLink from "@/components/sce/navigation/IntentLink";
import { Search, ChevronRight, UsersRound, UploadCloud } from "lucide-react";
import AdminAvatar from "@/components/admin/shared/AdminAvatar";
import { ClubCrest } from "@/components/sporting-activity/ClubCrest";
import type { ClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import type { PersonMembershipStatus, PersonMembershipType } from "@prisma/client";

const statuses = { ACTIVE: "Aktiv", INACTIVE: "Inaktiv", ENDED: "Beendet" };
const types = { ACTIVE_MEMBER: "Aktivmitglied", PASSIVE_MEMBER: "Passivmitglied", HONORARY_MEMBER: "Ehrenmitglied", OTHER: "Sonstige" };

const membershipDate = new Intl.DateTimeFormat("de-CH", { dateStyle: "short", timeZone: "Europe/Zurich" });

type Entry = {
  id: string;
  status: PersonMembershipStatus;
  membershipType: PersonMembershipType;
  memberNumber: string | null;
  startsAt?: Date;
  endsAt?: Date | null;
  person: { id: string; firstName: string; lastName: string; displayName?: string | null; imageUrl: string | null };
};

export default function MembershipDirectory({ entries, club, query, status, type, page, pages, count, canImport }: {
  entries: Entry[];
  club: ClubIdentity;
  query: string;
  status?: PersonMembershipStatus;
  type?: PersonMembershipType;
  page: number;
  pages: number;
  count: number;
  canImport?: boolean;
}) {
  const href = (number: number) => "/dashboard/mitglieder?" + new URLSearchParams({
    ...(query ? { q: query } : {}), ...(status ? { status } : {}), ...(type ? { type } : {}), page: String(number),
  });
  return (
    <section className="mx-auto w-full min-w-0 max-w-[75rem] space-y-4" aria-label="Mitgliedschaften">
      <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <ClubCrest identity={club} density="board" decorative />
        <h2 className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{club.displayName}</h2>
        <span className="sce-count-badge tabular-nums sm:ml-auto">{count} {count === 1 ? "Mitgliedschaft" : "Mitgliedschaften"}</span>
      </div>
      <form key={JSON.stringify([query,status,type])} action="/dashboard/mitglieder" method="get"
        className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
        <label className="sce-page-search min-h-11 min-w-0 sm:col-span-3 lg:col-span-1">
          <Search aria-hidden size={16} />
          <input type="search" className="min-w-0" name="q" maxLength={100} defaultValue={query} placeholder="Name oder Mitgliedsnummer" aria-label="Name oder Mitgliedsnummer" />
        </label>
        <select name="status" aria-label="Mitgliedsstatus" defaultValue={status ?? ""}
          className="min-h-11 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm">
          <option value="">Alle Status</option>
          {Object.entries(statuses).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <select name="type" aria-label="Mitgliedschaftsart" defaultValue={type ?? ""}
          className="min-h-11 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm">
          <option value="">Alle Mitgliedsarten</option>
          {Object.entries(types).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <button className="fca-button-primary min-h-11" type="submit">Suchen</button>
      </form>
      {query || status || type ? <Link className="sce-link-primary inline-flex min-h-11 items-center text-sm" href="/dashboard/mitglieder">Filter zurücksetzen</Link> : null}
      </div>
      {entries.length ? (
        <ul className="sce-directory-results divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          {entries.map(({id, person, membershipType, memberNumber, status: state, startsAt, endsAt}) => {
            const name = person.displayName?.trim() || [person.firstName, person.lastName].join(" ").trim();
            return (
              <li key={id}>
                <IntentLink href={"/dashboard/persons/" + person.id} className="flex min-w-0 items-center gap-3 rounded-xl px-3 py-4 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] sm:px-5">
                  <AdminAvatar size="sm" name={name} imageSrc={person.imageUrl} />
                  <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <p className="text-sm font-semibold">{name}</p>
                    <p className="mt-1 text-sm text-[var(--text-2)]">{types[membershipType]}{memberNumber && <span className="block sm:inline"> Nr. {memberNumber}</span>}</p>
                    {startsAt ? (
                      <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-[var(--text-2)]">
                        <span>Beginn <time dateTime={startsAt.toISOString()}>{membershipDate.format(startsAt)}</time></span>
                        {endsAt ? <span>Ende <time dateTime={endsAt.toISOString()}>{membershipDate.format(endsAt)}</time></span> : null}
                      </p>
                    ) : null}
                  </div>
                  <span data-sce-status-tone={sceStatusTone(statuses[state])} className={state === "ACTIVE" ? "rounded-full bg-[var(--sce-sand)] px-2 py-1 text-xs font-semibold text-[var(--sce-ink-on-sand)]" : "text-xs text-[var(--text-2)]"}>{statuses[state]}</span>
                  <ChevronRight className="shrink-0 text-[var(--muted)]" size={16} aria-hidden />
                </IntentLink>
              </li>
            );
          })}
        </ul>
      ) : (
        <div role="status" className="sce-gradient-paper rounded-2xl border border-[var(--border)] px-5 py-9 text-center">
          <UsersRound aria-hidden size={24} className="mx-auto mb-3 text-[var(--sce-primary)]" />
          <p className="text-base font-semibold">
            {query || status || type ? "Keine passenden Mitgliedschaften gefunden." : "Noch keine Mitgliedschaften erfasst."}
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-2)]">
            {query || status || type
              ? "Prüfe den Namen oder die Mitgliedsnummer und passe die Filter an."
              : canImport
                ? "Prüfe deine CSV-Datei und ordne Mitglieder den Teams deines Vereins zu."
                : "Hier erscheinen die Mitgliedschaften deines Vereins, sobald sie erfasst sind."}
          </p>
          {canImport && !query && !status && !type && (
            <Link href="/dashboard/mitglieder?import=1" className="fca-button-primary mt-5 inline-flex min-h-11 items-center justify-center gap-2 text-sm">
              <UploadCloud size={16} aria-hidden /> Mitglieder importieren
            </Link>
          )}
        </div>
      )}
      {pages > 1 && <nav aria-label="Seiten" className="flex flex-wrap items-center justify-center gap-2 border-t border-[var(--border)] pt-2 text-sm font-medium tabular-nums sm:gap-6">
        {page > 1 && <Link className="sce-link-primary inline-flex min-h-11 items-center px-2" href={href(page-1)}>Zurück</Link>}
        <span>Seite {page} von {pages}</span>
        {page < pages && <Link className="sce-link-primary inline-flex min-h-11 items-center px-2" href={href(page+1)}>Weiter</Link>}
      </nav>}
    </section>
  );
}
