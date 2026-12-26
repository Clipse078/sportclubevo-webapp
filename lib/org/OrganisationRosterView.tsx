import { notFound } from "next/navigation";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { ListPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";
import { loadOrganisationTeamRoster, loadRosterPlan } from "./roster-source";
import { previewRosterAssignment, saveRosterAssignment, searchRosterPeople } from "./roster-assignment";
import { InlineRosterAssignment } from "./InlineRosterAssignment";
import { RosterPlan } from "./RosterPlan";

const path = "/dashboard/org-units";
const field = "min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const secondary = "fca-button-secondary min-h-11";
const date = new Intl.DateTimeFormat("de-CH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const range = (season: { start: number; end: number }) => date.format(season.start) + " – " + date.format(season.end);

export async function OrganisationRosterPlanning({ tenantId, from, to }: {
  tenantId: string; from?: string; to?: string;
}) {
  const plan = await loadRosterPlan(tenantId, from, to);
  if (!plan) notFound();
  const { current, upcoming } = plan;
  return <PageShell fullWidth><ListPagePattern title="Kaderplanung" eyebrow="Vereinsorganisation"
    breadcrumbs={[{ label: "Vereinsorganisation", href: path }, { label: "Kaderplanung" }]}>
    <div className="mx-auto max-w-[1300px] space-y-4">
      <a className={secondary} href={path + (current ? "?season=" + encodeURIComponent(current.id) : "")}>Zur Struktur</a>
      {current ? <>
        <form method="get" className="grid items-end gap-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <input type="hidden" name="view" value="kaderplanung" />
          <label>Ausgangssaison<select name="from" className={field} defaultValue={current.id}>
            {plan.seasons.map(season => <option key={season.id} value={season.id}>{season.name}</option>)}
          </select><span className="block text-xs text-[color:var(--text-2)]">{range(current)}</span></label>
          <label>Folgesaison<select name="to" className={field} defaultValue={upcoming?.id ?? ""}>
            <option value="">Nächste verfügbare Saison</option>
            {plan.choices.map(season => <option key={season.id} value={season.id}>{season.name}</option>)}
          </select><span className="block text-xs text-[color:var(--text-2)]">{upcoming ? range(upcoming) : "Keine Folgesaison"}</span></label>
          <button className={secondary}>Vergleichen</button>
        </form>
        {!upcoming && <p className="text-sm">Für diese Ausgangssaison ist keine spätere Teamsaison erfasst.</p>}
        {plan.tooLarge ? <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
          Dieser Saisonvergleich überschreitet die Anzeigegrenze. Bitte ein anderes Saisonpaar wählen.
        </p> : <RosterPlan key={JSON.stringify([tenantId, current.id, upcoming?.id])}
          rows={plan.rows} currentTeams={plan.currentTeams} upcomingTeams={plan.upcomingTeams}
          currentName={current.name} upcomingName={upcoming?.name} />}
      </> : <p>Es sind noch keine Teamsaisons erfasst.</p>}
    </div>
  </ListPagePattern></PageShell>;
}

export async function OrganisationTeamRoster({ tenantId, seasonId, teamSeasonId }: {
  tenantId: string; seasonId: string; teamSeasonId: string;
}) {
  const roster = await loadOrganisationTeamRoster(tenantId, seasonId, teamSeasonId);
  if (!roster) notFound();
  const scope = { tenantId, seasonId, teamSeasonId };
  const back = path + "?season=" + encodeURIComponent(seasonId);
  return <PageShell fullWidth><ListPagePattern title="Kader" eyebrow="Vereinsorganisation"
    breadcrumbs={[{ label: "Vereinsorganisation", href: path }, { label: "Struktur", href: back }, { label: roster.name }, { label: "Kader" }]}>
    <div className="mx-auto max-w-[1200px] space-y-4 text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold">{roster.name}</h2><p>{roster.seasonName} · {range(roster)}</p></div>
        <a className={secondary} href={back}>Zur Struktur</a>
      </div>
      {roster.canAdd && <InlineRosterAssignment team={roster.name}
        searchAction={searchRosterPeople.bind(null, scope)}
        previewAction={previewRosterAssignment.bind(null, scope)}
        saveAction={saveRosterAssignment.bind(null, scope)} />}
      <section className="overflow-hidden rounded-2xl border border-[var(--border)]" aria-label="Saisonkader">
        <h3 className="bg-[var(--surface-2)] px-3 py-2 font-semibold">Kader · {roster.people.length}</h3>
        {!roster.people.length && <p className="p-3">Für dieses Team sind keine aktiven Personen im Kader erfasst.</p>}
        <ul className="divide-y divide-[var(--border)]">
          {roster.people.map(person => <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <span className="flex min-w-0 items-center gap-2 font-medium">
              <PersonAvatar name={person.name} imageUrl={person.imageUrl} size={32} />{person.name}
            </span>
            <span className="text-[color:var(--text-2)]">{person.roles.join(" · ")}</span>
          </li>)}
        </ul>
      </section>
      {roster.canAdd && <p className="flex flex-wrap gap-x-4">
        <a className="inline-flex min-h-11 items-center underline" href={"/dashboard/teams/" + encodeURIComponent(roster.teamId) + "/kader"}>
          Kaderdetails und Spielerwechsel
        </a>
        <a className="inline-flex min-h-11 items-center underline" href={"/dashboard/teams/" + encodeURIComponent(roster.teamId) + "/trainerteam"}>
          Trainerteam und Staff verwalten
        </a>
      </p>}
    </div>
  </ListPagePattern></PageShell>;
}
