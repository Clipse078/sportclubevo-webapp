"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { TEAM_REGISTRATION_SCOPE_HEADER, TEAM_REGISTRATION_CONTEXT_CHANGED } from "@/lib/teams/team-registration-scope";
import { useRouter } from "next/navigation";
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import { INITIAL_FORM_DATA, PARTICIPATION_TYPES, type WizardFormData, type EligibleSeason, type EligibleOrgUnit, type ExistingTeam, type EligibleCompetition, type UnmappedFederationTeam } from "./types";
import { recommendedStandings, sportOfferPreset, sportProfileLabel, type SportOfferPreset } from "@/lib/tenant-runtime/sport-offer-profile";
import { registrationPublication, matchesRegistrationReview, type RegistrationMode, type RegistrationReview } from "@/lib/teams/team-registration-review";

type EligibleData = {
  seasons: Pick<EligibleSeason, "id" | "name" | "isActive" | "lifecycleStatusLabel">[];
  orgUnits: Pick<EligibleOrgUnit, "id" | "name" | "defaultMembershipName">[];
  existingTeams: (ExistingTeam & { websiteVisible: boolean; infoboardVisible: boolean })[];
  eligibleCompetitions: EligibleCompetition[];
  unmappedFederationTeams: UnmappedFederationTeam[];
  tenantConfig: { websiteEnabled: boolean; sportCategory: string | null } | null;
  optionalDataLoaded?: boolean;
  organisationDefaults?: Record<string, string | null> | null;
};
const control = "w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--sce-color-accent-primary)]";
const secondary = "rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium disabled:opacity-50";
const primary = "rounded-lg bg-[var(--sce-color-accent-primary)] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50";
function Panel({ title, children }: { title: string; children: ReactNode }) {
  const id=useId();
  return <section aria-labelledby={id} className="min-w-0 space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"><h2 id={id} className="text-lg font-semibold">{title}</h2>{children}</section>;
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0 space-y-1"><span className="block text-sm font-medium">{label}</span>{children}</label>;
}
const slugify = (name: string) => name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export default function TeamRegistrationWorkspace({initialData, eligibilityContext}: {initialData:EligibleData;eligibilityContext:string}) {
  const router = useRouter();
  const [form, setForm] = useState<WizardFormData>(()=>({...INITIAL_FORM_DATA,standingsEnabled:false,seasonId:initialData.seasons.find(s=>s.isActive)?.id??initialData.seasons[0]?.id??""}));
  const [data, setData] = useState<EligibleData>(initialData);
  const [mode, setMode] = useState<RegistrationMode>("DRAFT");
  const [reviewed, setReviewed] = useState<RegistrationReview | null>(null);
  const [federationOpen,setFederationOpen]=useState(false);
  const federationRef=useCallback((node: HTMLDetailsElement|null)=>{if(node?.open)setFederationOpen(true)},[]);
  const [contextChanged,setContextChanged]=useState(false);
  const [optionalError,setOptionalError]=useState(false);
  const [optionalRetry,setOptionalRetry]=useState(0);
  const pendingOptional=data.optionalDataLoaded===false;
  const needsOptional=federationOpen||form.participationType==="COMPETITION";
  const formRef=useRef<HTMLFormElement>(null);
  const submitLock=useRef(false);
  const submitAbort=useRef<AbortController|null>(null);
  useEffect(()=>{formRef.current?.setAttribute("data-sce-team-registration-hydrated","true");return()=>submitAbort.current?.abort()},[]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [federationId, setFederationId] = useState("");
  // Only optional provider and competition catalogues are deferred; the
  // authorized season, identities and organisations are usable on first paint.
  useEffect(()=>{
    if(!pendingOptional||!needsOptional||contextChanged||optionalError)return;
    const controller=new AbortController();
    void(async()=>{
      try{
        const response=await fetch("/api/teams/register-eligible-data",{signal:controller.signal,cache:"no-store",credentials:"same-origin",headers:{[TEAM_REGISTRATION_SCOPE_HEADER]:eligibilityContext}});
        if(controller.signal.aborted)return;
        if(response.redirected||[400,401,403,409].includes(response.status)){setContextChanged(true);setReviewed(null);return;}
        if(!response.ok)throw Error("Optionale Daten nicht verfügbar.");
        const result=await response.json() as EligibleData;
        if(!Array.isArray(result.eligibleCompetitions)||!Array.isArray(result.unmappedFederationTeams)||result.optionalDataLoaded===false)throw Error("Unvollständige Daten.");
        if(!controller.signal.aborted)setData(previous=>({...previous,organisationDefaults:result.organisationDefaults??null,orgUnits:previous.orgUnits.map(unit=>({...unit,defaultMembershipName:result.organisationDefaults?.[unit.id]??null})),optionalDataLoaded:true,eligibleCompetitions:result.eligibleCompetitions,unmappedFederationTeams:result.unmappedFederationTeams}));
      }catch{if(!controller.signal.aborted)setOptionalError(true);}
    })();
    return()=>controller.abort();
  },[pendingOptional,needsOptional,contextChanged,optionalError,optionalRetry,eligibilityContext]);
  const update = <K extends keyof WizardFormData>(key: K, value: WizardFormData[K]) => {
    setForm(previous => ({ ...previous, [key]: value }));
    setReviewed(null);
    setError(null);
  };
  const sport = data?.tenantConfig?.sportCategory ?? null;
  const suggestedStandings = recommendedStandings(sport, form.participationType, form.tournamentOnly);
  const applyPreset = (preset: SportOfferPreset) => {
    setForm(previous => ({ ...previous, ...sportOfferPreset(sport, preset), competitionId: null }));
    setReviewed(null);
    setError(null);
  };
  const season = data?.seasons.find(s => s.id === form.seasonId);
  const reused = data?.existingTeams.find(t => t.id === form.existingTeamId);
  const review: RegistrationReview = {
    seasonId: form.seasonId,
    existingTeamId: form.existingTeamId,
    websiteVisible: form.websiteVisible,
    infoboardVisible: form.infoboardVisible,
    seasonIsActive: season?.isActive === true,
    tenantWebsiteEnabled: data?.tenantConfig?.websiteEnabled === true,
    rootWebsiteVisible: reused ? reused.websiteVisible : form.websiteVisible,
    rootInfoboardVisible: reused ? reused.infoboardVisible : form.infoboardVisible,
  };
  const publication = registrationPublication(mode, review);
  const publicReviewRequired = mode === "ACTIVE";
  const reviewComplete = !publicReviewRequired || matchesRegistrationReview(reviewed, review);
  const choices = (data?.eligibleCompetitions ?? []).filter(c => !form.tournamentOnly || c.competitionType === "TOURNAMENT_SERIES");
  const selectedMapping = data?.unmappedFederationTeams.find(m => m.id === federationId);
  const availableUnits = data?.orgUnits.filter(u => !form.orgUnitIds.includes(u.id)) ?? [];
  const ready = Boolean(eligibilityContext) && !contextChanged && !(pendingOptional && (form.participationType==="COMPETITION" || Boolean(federationId))) && !!(data && season && form.teamName.trim() && form.orgUnitIds.length && reviewComplete && (!form.existingTeamId || reused) &&
    form.orgUnitIds.every(id => data.orgUnits.some(u => u.id === id)) &&
    (form.participationType !== "COMPETITION" || form.tournamentOnly || !data.eligibleCompetitions.length || form.competitionId));
  function move(index: number, direction: number) {
    const ids = [...form.orgUnitIds];
    const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    update("orgUnitIds", ids);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || busy || submitLock.current) return;
    submitLock.current=true;
    const controller=new AbortController();submitAbort.current=controller;
    setBusy(true); setError(null);
    try {
      const response = await fetch("/api/teams/register", {
        method: "POST", signal:controller.signal, credentials:"same-origin", headers: { "Content-Type": "application/json", [TEAM_REGISTRATION_SCOPE_HEADER]:eligibilityContext },
        body: JSON.stringify({
          registrationMode: mode, seasonId: form.seasonId, orgUnitIds: form.orgUnitIds,
          primaryOrgUnitId: form.orgUnitIds[0], existingTeamId: form.existingTeamId,
          team: { name: form.teamName, slug: form.teamSlug, shortName: form.teamShortName, alternativeName: form.teamAlternativeName, genderGroup: form.teamGenderGroup, ageGroup: form.teamAgeGroup, sortOrder: form.teamSortOrder },
          participationType: form.participationType, tournamentOnly: form.tournamentOnly, standingsEnabled: form.standingsEnabled,
          competitionId: form.competitionId, federationMapping: selectedMapping ? {
            provider: selectedMapping.provider, externalTeamId: selectedMapping.externalTeamId, externalSeasonId: selectedMapping.externalSeasonId,
            providerTeamName: selectedMapping.providerTeamName, providerLeagueName: selectedMapping.providerLeagueName,
          } : null,
          websiteVisible: form.websiteVisible, infoboardVisible: form.infoboardVisible, publicationReview: reviewed,
        }),
      });
      if(controller.signal.aborted)return;
      const result = await response.json().catch(()=>null);
      if(controller.signal.aborted)return;
      if(response.redirected || [401,403].includes(response.status) || (response.status===409&&result?.code===TEAM_REGISTRATION_CONTEXT_CHANGED)){setContextChanged(true);throw Error("Verwaltungskontext geändert. Bitte neu laden.");}
      if (!response.ok || typeof result?.teamId !== "string") throw new Error(result?.error || "Registrierung fehlgeschlagen.");
      router.push(`/dashboard/teams/${encodeURIComponent(result.teamId)}/administration`);
      router.refresh();
    } catch (err) {
      if(controller.signal.aborted)return;
      setError(err instanceof Error ? err.message : "Registrierung fehlgeschlagen.");
      setReviewed(null);
      setBusy(false);submitLock.current=false;
    }finally{
      if(submitAbort.current===controller)submitAbort.current=null;
    }
  }
  return <form ref={formRef} onSubmit={submit} className="mx-auto w-full max-w-[1440px] space-y-5" data-testid="team-registration-workspace">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-bold">Team registrieren</h1><p className="text-sm text-[var(--muted)]">Saison, Organisation und Veröffentlichung auf einer Seite.</p></div>
      <button type="button" className={secondary} onClick={() => router.push("/dashboard/teams")}>Abbrechen</button>
    </header>
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <Panel title="Identität und Saison">
          <Field label="Teamidentität"><select aria-label="Teamidentität" className={control} value={form.existingTeamId ?? ""} onChange={e => {
            const existing = data.existingTeams.find(t => t.id === e.target.value);
            setForm(p => ({ ...p, existingTeamId: existing?.id ?? null, teamName: existing?.name ?? "", teamSlug: existing?.slug ?? "", teamShortName: "", teamAlternativeName: "", teamAgeGroup: "", teamGenderGroup: "", teamSortOrder: 0 }));
            setReviewed(null);
          }}><option value="">Neues Team erstellen</option>{data.existingTeams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Teamname *"><input className={control} value={form.teamName} required onChange={e => { const name = e.target.value; setForm(p => ({ ...p, teamName: name, teamSlug: p.existingTeamId ? p.teamSlug : slugify(name) })); setReviewed(null); }} /></Field>
            <Field label="Saison *"><select aria-label="Saison *" className={control} required value={form.seasonId} onChange={e => update("seasonId", e.target.value)}><option value="">Saison wählen</option>{data.seasons.map(s => <option key={s.id} value={s.id}>{s.name} · {s.lifecycleStatusLabel}</option>)}</select></Field>
            <Field label="Kurzname"><input className={control} value={form.teamShortName} onChange={e => update("teamShortName", e.target.value)} /></Field>
            <Field label="Sportart"><input className={control} readOnly value={sportProfileLabel(sport)} /></Field>
          </div>
          <details className="rounded-lg border border-[var(--border)] p-3"><summary className="cursor-pointer text-sm font-medium">Weitere Identitätsdaten</summary><div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="URL"><input className={control} value={form.teamSlug} disabled={!!reused} onChange={e => update("teamSlug", e.target.value)} /></Field>
            <Field label="Alternativname"><input className={control} value={form.teamAlternativeName} disabled={!!reused} onChange={e => update("teamAlternativeName", e.target.value)} /></Field>
            <Field label="Altersgruppe"><input className={control} value={form.teamAgeGroup} disabled={!!reused} onChange={e => update("teamAgeGroup", e.target.value)} /></Field>
            <Field label="Geschlecht / Gruppe"><input className={control} value={form.teamGenderGroup} disabled={!!reused} onChange={e => update("teamGenderGroup", e.target.value)} /></Field>
            <Field label="Sortierung"><input type="number" className={control} value={form.teamSortOrder} disabled={!!reused} onChange={e => update("teamSortOrder", Number(e.target.value))} /></Field>
          </div></details>
        </Panel>
        <Panel title="Organisationszuordnung">
          <Field label="Organisationseinheit hinzufügen"><select aria-label="Organisationseinheit hinzufügen" className={control} value="" onChange={e => { if (e.target.value) update("orgUnitIds", [...form.orgUnitIds, e.target.value]); }}><option value="">Einheit wählen</option>{availableUnits.map(u => <option key={u.id} value={u.id}>{u.name}{u.defaultMembershipName ? " · "+u.defaultMembershipName : ""}</option>)}</select></Field>
          <p className="text-xs text-[var(--muted)]">Die erste Einheit ist die verbindliche Hauptorganisationseinheit. Weitere Einheiten bleiben in der gewählten Reihenfolge.</p>
          {!form.orgUnitIds.length && <p className="text-sm text-[var(--muted)]">Mindestens eine aktive Organisationseinheit auswählen.</p>}
          <ol className="space-y-2">{form.orgUnitIds.map((id, index) => <li key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] p-3">
            <div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{data.orgUnits.find(u => u.id === id)?.name ?? "Nicht mehr verfügbar"}</p><p className="text-xs text-[var(--muted)]">{index === 0 ? "Hauptorganisationseinheit" : "Sekundäre Organisationseinheit"}</p></div>
            <div className="flex flex-wrap gap-1"><button type="button" className={secondary} aria-label={`Einheit ${index + 1} nach oben`} disabled={index === 0} onClick={() => move(index, -1)}>↑</button><button type="button" className={secondary} aria-label={`Einheit ${index + 1} nach unten`} disabled={index === form.orgUnitIds.length - 1} onClick={() => move(index, 1)}>↓</button><button type="button" className={secondary} aria-label={`Einheit ${index + 1} entfernen`} onClick={() => update("orgUnitIds", form.orgUnitIds.filter(value => value !== id))}>Entfernen</button></div>
          </li>)}</ol>
          {form.orgUnitIds[0] && data.organisationDefaults && (
            <div data-testid="registration-membership-default" className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm">
              <p className="font-semibold">Mitgliedschaftsvorschlag aus der Hauptorganisation</p>
              <p>{data.organisationDefaults[form.orgUnitIds[0]] ?? "Kein aktiver Vorschlag"}</p>
              <p className="text-xs text-[var(--muted)]">Der Vorschlag kann nach Registrierung in den Team-Einstellungen überschrieben werden.</p>
            </div>
          )}
          <p className="text-xs text-[var(--muted)]">Die Registrierung erstellt keine Mitgliedschaft oder Beitragsbuchung.</p>
        </Panel>
        <Panel title="Sportangebot und Verband">
          <div data-testid="sport-offer-presets" className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-2">
            <p className="text-sm font-semibold">Vorlagen · {sportProfileLabel(sport)}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondary} onClick={() => applyPreset("training")}>Training</button>
              <button type="button" className={secondary} onClick={() => applyPreset("tournament")}>Turnierbetrieb</button>
              <button type="button" className={secondary} onClick={() => applyPreset("league")}>Ligabetrieb</button>
            </div>
            <p className="text-xs text-[var(--muted)]">Vorlagen übernehmen Sportangebot, nicht Veröffentlichung. Danach frei anpassen.</p>
          </div>
          <Field label="Teilnahmetyp"><select aria-label="Teilnahmetyp" className={control} value={form.participationType} onChange={e => { setForm(p => ({ ...p, participationType: e.target.value as WizardFormData["participationType"], competitionId: null, tournamentOnly: false, standingsEnabled: recommendedStandings(sport, e.target.value, false) })); setReviewed(null); }}>{PARTICIPATION_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}</select></Field>
          {needsOptional&&pendingOptional&&<div role={optionalError||contextChanged?"alert":"status"}>{contextChanged?"Verwaltungskontext geändert. Bitte Seite neu laden.":optionalError?<>Sportdaten nicht verfügbar. <button type="button" className={secondary} onClick={()=>{setOptionalError(false);setOptionalRetry(n=>n+1)}}>Erneut versuchen</button></>:"Sportdaten werden geladen …"}</div>}
          {form.participationType === "COMPETITION" && <>
            <SwitchToggle id="registration-tournament" label="Nur Turniere" checked={form.tournamentOnly} onChange={value => { setForm(p => ({ ...p, tournamentOnly: value, competitionId: null, standingsEnabled: recommendedStandings(sport, p.participationType, value) })); setReviewed(null); }} />
            <Field label="Wettkampf"><select aria-label="Wettkampf" className={control} value={form.competitionId ?? ""} disabled={pendingOptional||contextChanged} required={!form.tournamentOnly && data.eligibleCompetitions.length > 0} onChange={e => update("competitionId", e.target.value || null)}><option value="">Nicht zugeordnet</option>{choices.map(c => <option key={c.id} value={c.id}>{c.officialName}</option>)}</select></Field>
          </>}
          <SwitchToggle id="registration-standings" label="Ranglisten erlauben" checked={form.standingsEnabled && !form.tournamentOnly} disabled={form.tournamentOnly} onChange={v => update("standingsEnabled", v)} />
          <p className="text-xs text-[var(--muted)]">Sportprofil-Vorschlag: {suggestedStandings ? "Ein" : "Aus"} · {form.standingsEnabled === suggestedStandings ? "Übernommen" : "Individuelle Einstellung"}. Eine gültige Liga-Datenquelle bleibt erforderlich.</p>
          <details ref={federationRef} onToggle={e=>{if(e.currentTarget.open)setFederationOpen(true)}} className="rounded-lg border border-[var(--border)] p-3"><summary className="min-h-11 cursor-pointer text-sm font-medium">Verbandsteam zuordnen (optional)</summary>{federationOpen&&<Field label="Verbandsteam (optional)"><select aria-label="Verbandsteam (optional)" className={control} disabled={pendingOptional||contextChanged} value={federationId} onChange={e => { setFederationId(e.target.value); setReviewed(null); }}><option value="">Keine Zuordnung</option>{data.unmappedFederationTeams.filter(m => m.providerIsActive).map(m => <option key={m.id} value={m.id}>{m.providerTeamName || m.externalTeamId} · {m.provider}</option>)}</select></Field>}</details>
        </Panel>
      </div>
      <aside className="min-w-0 space-y-4">
        <Panel title="Status und Veröffentlichung">
          <SwitchToggle id="registration-active" label="Team-Saison aktivieren" description="Aus: Entwurf (inaktiv), nur intern." checked={mode === "ACTIVE"} onChange={value => { setMode(value ? "ACTIVE" : "DRAFT"); setReviewed(null); if (!value) setForm(p => ({ ...p, websiteVisible: false, infoboardVisible: false })); }} />
          <SwitchToggle id="registration-website" label="Website sichtbar" checked={form.websiteVisible} disabled={mode === "DRAFT"} onChange={v => update("websiteVisible", v)} />
          <SwitchToggle id="registration-infoboard" label="Infoboard freigeben" checked={form.infoboardVisible} disabled={mode === "DRAFT"} onChange={v => update("infoboardVisible", v)} />
          <p className="text-xs text-[var(--muted)]">Kader, Trainerteam und Trainingsdaten bleiben standardmässig privat.</p>
        </Panel>
        <Panel title="Vorschau">
          <div className="space-y-2 rounded-lg border border-[var(--border)] p-3" aria-live="polite">
            <p className="break-words font-semibold">{form.teamName || "Neues Team"}</p>
            <p className="text-sm text-[var(--muted)]">{season?.name || "Keine Saison"}</p>
            <dl className="space-y-2 text-sm">
              <div><dt className="text-[var(--muted)]">Status</dt><dd className="font-semibold">{mode === "DRAFT" ? "Entwurf (inaktiv)" : "Aktiv"}</dd></div>
              <div><dt className="text-[var(--muted)]">Website</dt><dd>{publication.defaultWebsite ? "In aktueller Saison sichtbar" : publication.website ? "Nur bei expliziter Saisonabfrage sichtbar" : "Nicht sichtbar"}</dd></div>
              <div><dt className="text-[var(--muted)]">Infoboard</dt><dd>{publication.infoboardEligible ? "Für geeignete Inhalte freigegeben" : "Nicht freigegeben"}</dd></div>
              {reused && (form.websiteVisible && !reused.websiteVisible || form.infoboardVisible && !reused.infoboardVisible) && <div><dt className="text-[var(--muted)]">Bestehende Identität</dt><dd>Übergeordnete Sichtbarkeit blockiert mindestens einen Kanal.</dd></div>}
            </dl>
          </div>
          {publicReviewRequired && <SwitchToggle id="registration-review" label="Vorschau bestätigen" checked={reviewComplete} disabled={!season||contextChanged||busy} description="Ich habe die Angaben und Sichtbarkeit geprüft. Änderungen erfordern eine erneute Bestätigung." onChange={checked=>setReviewed(checked?review:null)}/> }
          {contextChanged&&<p role="alert">Verwaltungskontext geändert. Bitte Seite neu laden.</p>}
          {error && <p role="alert" className="rounded-lg border border-red-500 p-3 text-sm">{error}</p>}
          <button type="submit" className={primary + " w-full"} disabled={!ready || busy}>{busy ? "Wird gespeichert…" : mode === "DRAFT" ? "Entwurf speichern" : "Team registrieren"}</button>
          {!ready && <p className="text-xs text-[var(--muted)]">Pflichtfelder, Organisation und gegebenenfalls Vorschau vervollständigen.</p>}
        </Panel>
      </aside>
    </div>
  </form>;
}
