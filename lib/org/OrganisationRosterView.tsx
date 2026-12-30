import { notFound } from "next/navigation";
import { TeamRosterList } from "./TeamRosterList";
import { previewRosterChange, saveRosterChange } from "./roster-lifecycle";
import { ListPagePattern } from "@/components/ui/patterns";
import { PageShell } from "@/components/ui/page";
import { loadOrganisationTeamRoster, loadRosterPlan } from "./roster-source";
import { previewRosterAssignment, saveRosterAssignment, searchRosterPeople } from "./roster-assignment";
import { InlineRosterAssignment } from "./InlineRosterAssignment";
import { RosterPlan } from "./RosterPlan";
import { loadRosterDraft, saveRosterDraft, publishRosterDraft } from "./roster-draft";
import { rosterActor } from "./roster-access";

const path = "/dashboard/org-units";
const field = "min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const secondary = "fca-button-secondary min-h-11";
const date = new Intl.DateTimeFormat("de-CH", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const range = (season: { start: number; end: number }) => date.format(season.start) + " – " + date.format(season.end);

export async function OrganisationRosterPlanning({ tenantId, from, to, focusTeam }: {
  tenantId: string; from?: string; to?: string; focusTeam?: string;
}) {
  const actor = await rosterActor(tenantId);
  if (!actor) notFound();
  const plan = await loadRosterPlan(tenantId, from, to);
  if (!plan) notFound();
  const { current, upcoming } = plan;
  const initialTeamId = !plan.tooLarge && focusTeam ? plan.currentTeams.find(team => team.teamId === focusTeam)?.id : undefined;
  const draftScope = current && upcoming && !plan.tooLarge
    ? { tenantId, fromSeasonId: current.id, toSeasonId: upcoming.id } : null;
  const loadedDraft = draftScope ? await loadRosterDraft(draftScope) : null;
  const draft = loadedDraft && await rosterActor(tenantId, true) === actor ? loadedDraft : null;
  if (await rosterActor(tenantId) !== actor) notFound();
  const draftRows = draft && !plan.tooLarge ? new Set(plan.rows.filter(row => row.current.length).map(row => row.id)) : null;
  const draftTargets = draft && !plan.tooLarge ? new Set(plan.upcomingTeams.map(team => team.id)) : null;
  const proposals = draft?.proposals.filter(entry => draftRows?.has(entry.personId) && draftTargets?.has(entry.teamSeasonId) &&
    (!entry.secondaryTeamSeasonId || draftTargets?.has(entry.secondaryTeamSeasonId)));
  return <PageShell fullWidth><ListPagePattern title="Kaderplanung" eyebrow="Vereinsorganisation"
    breadcrumbs={[{ label: "Vereinsorganisation", href: path }, { label: "Kaderplanung" }]}>
    <div className="mx-auto max-w-[1300px] space-y-4">
      <a className={secondary} href={path + (current ? "?season=" + encodeURIComponent(current.id) : "")}>Zur Struktur</a>
      {current ? <>
        <form method="get" className="grid items-end gap-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <input type="hidden" name="view" value="kaderplanung" />
          {initialTeamId && focusTeam && <input type="hidden" name="focusTeam" value={focusTeam} />}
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
        </p> : <RosterPlan key={JSON.stringify([tenantId, current.id, upcoming?.id, initialTeamId])}
          rows={plan.rows} currentTeams={plan.currentTeams} upcomingTeams={plan.upcomingTeams}
          currentName={current.name} upcomingName={upcoming?.name} initialTeamId={initialTeamId}
          draft={draft && proposals ? { ...draft, proposals, hiddenCount: draft.proposals.length - proposals.length } : undefined}
          saveDraftAction={draft && draftScope ? saveRosterDraft.bind(null, draftScope) : undefined}
          publishDraftAction={draft && draftScope && current.active && upcoming && !upcoming.active ? publishRosterDraft.bind(null, draftScope) : undefined} />}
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
      {roster.canAdd && <InlineRosterAssignment team={roster.name} primaryAvailable={roster.primaryAvailable}
        searchAction={searchRosterPeople.bind(null, scope)}
        previewAction={previewRosterAssignment.bind(null, scope)}
        saveAction={saveRosterAssignment.bind(null, scope)} />}
      <TeamRosterList key={scope.teamSeasonId} people={roster.people}
        primaryAvailable={roster.primaryAvailable}
        players={roster.canAdd ? roster.players : []} trainers={roster.canAdd ? roster.trainers : []}
        editableStaff={roster.editableStaff}
        targets={roster.destinations} actions={roster.canAdd ? {
          previewAction: previewRosterChange.bind(null, scope), saveAction: saveRosterChange.bind(null, scope),
        } : undefined} />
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
