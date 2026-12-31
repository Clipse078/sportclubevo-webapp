"use client";

import { lazy, Suspense, useId, useMemo, useRef, useState } from "react";
import { AlertCircle, CalendarRange, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { formatBudgetPlanningMinor, parseBudgetInputToMinor } from "@/lib/finance/budget/budget-amount-presentation";
import type { SeasonFundingPlanningContext, SeasonFundingDraft, SaveSeasonFundingInput } from "@/lib/finance/budget/season-funding-preview";
type FundingRules = typeof import("@/lib/finance/budget/season-funding-preview");
import { SwitchToggle } from "@/components/ui/SwitchToggle";
import s from "./budgetReview.module.css";
import type { SeasonFundingAttributionProps } from "./SeasonFundingAttribution";
const SeasonFundingAttribution = lazy(() => import("./SeasonFundingAttribution").then(module => ({ default: module.SeasonFundingAttribution })));

type Props = {
  yearId: string;
  baselineId: string | null;
  locale: string;
  load: (yearId: string, baselineId: string) => Promise<SeasonFundingPlanningContext>;
  attribution?: Pick<SeasonFundingAttributionProps, "load" | "assign">;
  persist?: (input: SaveSeasonFundingInput) => Promise<{ ok: true; context: SeasonFundingPlanningContext } | { ok: false; error: string }>;
};
const unavailable = {
  BASELINE: "Freigegebene Budgetversion geändert. Jahresbudget neu laden.",
  YEAR: "Das Finanzjahr ist nicht aktiv.",
  CURRENCY: "Die freigegebene Budgetwährung fehlt.",
  PLAN: "Jahresbudget oder Zuordnungen müssen geprüft werden.",
  LIMIT: "Zu viele Datensätze für eine vollständige Vorschau. Keine Teilresultate.",
};
const invalid = {
  LIMIT: "Mindestens eine, höchstens 50 Zuteilungen erfassen.",
  TEAM: "Ein aktives Team mit eindeutiger Organisationseinheit wählen.",
  LINE: "Ein freigegebenes Aufwandskonto wählen.",
  AMOUNT: "Einen positiven Betrag erfassen.",
  PERIOD: "Zeitraum innerhalb der Saison und des Finanzjahres wählen.",
  DUPLICATE: "Dieses Team ist bereits für dieses Aufwandskonto erfasst.",
  LINE_CAP: "Die Zuteilungen übersteigen den geplanten Jahresbetrag des Kontos.",
  TEAM_CAP: "Die Zuteilungen übersteigen den gespeicherten Jahresanteil des Teams.",
};

export function SeasonFundingPreview({ yearId, baselineId, locale, load, persist, attribution }: Props) {
  const heading = useId();
  const [data, setData] = useState<SeasonFundingPlanningContext>();
  const [rules, setRules] = useState<FundingRules>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [seasonId, setSeasonId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [lineId, setLineId] = useState("");
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState("");
  const [through, setThrough] = useState("");
  const [drafts, setDrafts] = useState<SeasonFundingDraft[]>([]);
  const [reviewPage, setReviewPage] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const context = data?.kind === "ready" ? data : null;
  const seasons = useMemo(() => context ? [...new Map(context.teams.map(team => [team.seasonId, team.seasonName])).entries()] : [], [context]);
  const teams = useMemo(() => context?.teams.filter(team => team.seasonId === seasonId) ?? [], [context, seasonId]);
  const review = useMemo(() => teams.filter(team => team.state !== "ELIGIBLE"), [teams]);
  const reviewPages = Math.ceil(review.length / 25);
  const team = teams.find(team => team.id === teamId);
  const candidate = { teamSeasonId: teamId, budgetLineId: lineId, amountMinor: parseBudgetInputToMinor(amount) ?? -1, from, through };
  const proposed = context && rules ? rules.previewSeasonFunding(context, [...drafts, candidate]) : null;
  const total = context && rules && drafts.length ? rules.previewSeasonFunding(context, drafts) : null;
  const money = (value: number) => formatBudgetPlanningMinor(value, context?.currency ?? null, locale);
  const dateLabel = (value: string) => new Date(value + "T00:00:00Z").toLocaleDateString(locale, { timeZone: "UTC" });
  async function refresh() {
    if (pending.current || !baselineId || dirty) return;
    pending.current = true;
    setBusy(true); setError(""); setReviewPage(0); setReviewOpen(false); setData(undefined); setSeasonId(""); setTeamId(""); setLineId(""); setAmount(""); setFrom(""); setThrough("");
    try {
      // Fetch the live scoped context and the pure validation code concurrently on intent.
      const [next, nextRules] = await Promise.all([load(yearId, baselineId), import("@/lib/finance/budget/season-funding-preview")]);
      setRules(nextRules); setData(next);
      if (next.kind === "ready") {
        setSeasonId(next.teams[0]?.seasonId ?? "");
        setDrafts(next.saved?.current ? next.saved.drafts : []);
      } else setDrafts([]);
      setDirty(false); setConfirm(false);
    } catch { setError("Saisonbudgets konnten nicht geladen werden. Bitte erneut versuchen."); }
    finally { pending.current = false; setBusy(false); }
  }
  function add() {
    if (proposed?.kind !== "valid" || busy) return;
    setDrafts([...drafts, candidate]); setDirty(true); setConfirm(false); setAmount("");
  }
  function discard() {
    setDrafts(context?.saved?.current ? context.saved.drafts : []);
    setDirty(false); setConfirm(false); setError("");
  }
  async function saveReviewed() {
    if (pending.current || !persist || !context?.canReviewFunding || !context.contextRevision ||
      !baselineId || !dirty || !confirm || total?.kind !== "valid" || total.needsAnnualShareReview) return;
    pending.current = true; setBusy(true); setError("");
    try {
      const result = await persist({ financeYearId: yearId, baselineId,
        contextRevision: context.contextRevision, expectedRevision: context.saved?.revision ?? 0, drafts });
      if (!result.ok) { setError(result.error); return; }
      const next = result.context;
      if (next.kind !== "ready" || next.baselineId !== baselineId || !next.saved?.current ||
        next.saved.revision !== (context.saved?.revision ?? 0) + 1) {
        setError("Freigabe konnte nicht bestätigt werden. Änderungen verwerfen und neu laden."); return;
      }
      setData(next); setDrafts(next.saved.drafts); setDirty(false); setConfirm(false);
    } catch { setError("Zuteilungen konnten nicht gespeichert werden. Bitte neu laden."); }
    finally { pending.current = false; setBusy(false); }
  }
  return (
    <section id="finance-season-funding" tabIndex={-1} aria-labelledby={heading} className={`${s.plan} ${s.seasonFunding} scroll-mt-28`}>
      <div className={s.teamReviewHeader}>
        <h2 id={heading}><CalendarRange size={19} aria-hidden /> Saisonbudgets planen</h2>
        {baselineId && <button type="button" disabled={busy || dirty} onClick={() => void refresh()}>{busy ? "Lädt…" : data ? "Neu laden" : "Vorschau öffnen"}</button>}
      </div>
      <p>Geplante Teamanteile mit freigegebenen Jahresbudgets abgleichen. Geprüfte Zuteilungen sind keine Bestellfreigabe.</p>
      {!baselineId && <p>Ein freigegebenes Jahresbudget ist erforderlich.</p>}
      {error && <p role="alert">{error}</p>}
      {data?.kind === "unavailable" && <p role="status">{unavailable[data.reason]}</p>}
      {context && rules && (
        <>
          <div className={s.teamReviewCounts}><span><CheckCircle2 size={16} className={s.teamReviewDone} aria-hidden /> {context.financeYearName} · freigegebene Basis · {context.currency}</span><span><AlertCircle size={16} className={s.teamReviewAttention} aria-hidden /> Keine Aussage zum verfügbaren Bestellbudget</span></div>
          {context.saved && <p role="status">{context.saved.current
            ? "Geprüfte Zuteilungen · Version " + context.saved.revision + " · " + new Date(context.saved.reviewedAt).toLocaleDateString(locale)
            : "Frühere Zuteilungen entsprechen nicht mehr dem aktuellen Planungsstand. Erneut prüfen und freigeben."}</p>}
          {!context.teams.length ? <p>Keine Team-Saisons mit Überschneidung im Finanzjahr.</p> : !context.lines.length ? <p>Keine planbaren Aufwandskonten im freigegebenen Budget.</p> : (
            <>
              <div className={s.fundingFields}>
                <label>Saison<select aria-label="Saison" value={seasonId} onChange={e => { setSeasonId(e.target.value); setTeamId(""); setFrom(""); setThrough(""); setReviewPage(0); setReviewOpen(false); }}>
                  {seasons.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select></label>
                <label>Team<select aria-label="Team" value={teamId} onChange={e => { const next = teams.find(value => value.id === e.target.value); setTeamId(e.target.value); setFrom(next?.from ?? ""); setThrough(next?.through ?? ""); }}>
                  <option value="">Team wählen</option>
                  {teams.map(value => <option key={value.id} value={value.id} disabled={value.state !== "ELIGIBLE"}>{value.name}{value.state !== "ELIGIBLE" ? " · " + rules.seasonFundingStateLabel[value.state] : ""}</option>)}
                </select></label>
                <label>Aufwandskonto<select aria-label="Aufwandskonto" value={lineId} onChange={e => setLineId(e.target.value)}>
                  <option value="">Konto wählen</option>
                  {context.lines.map(line => <option key={line.id} value={line.id}>{line.name} · {money(line.amountMinor)} geplant</option>)}
                </select></label>
                <label>Betrag ({context.currency})<input inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" /></label>
                <label>Finanzierung ab<input type="date" min={team?.from} max={team?.through} value={from} disabled={!team} onChange={e => setFrom(e.target.value)} /></label>
                <label>Finanzierung bis<input type="date" min={team?.from} max={team?.through} value={through} disabled={!team} onChange={e => setThrough(e.target.value)} /></label>
              </div>
              {team && <p role="status">{team.primaryOrgUnit?.name} · Jahresanteil: {team.annualShareMinor === null ? "nicht zugeteilt – prüfen" : money(team.annualShareMinor)}.</p>}
              {teamId && lineId && amount && proposed?.kind === "invalid" && <p role="status">{invalid[proposed.reason]}</p>}
              <button type="button" className={s.commit} disabled={busy || proposed?.kind !== "valid" || drafts.length >= rules.SEASON_FUNDING_DRAFT_LIMIT} onClick={add}><Plus size={16} aria-hidden /> In Vorschau aufnehmen</button>
              {drafts.length > 0 && <>
                <ul className={s.teamReviewList}>
                  {drafts.map((draft, index) => {
                    const item = context.teams.find(value => value.id === draft.teamSeasonId)!;
                    return <li key={JSON.stringify([draft.teamSeasonId, draft.budgetLineId])}>
                      <div><b>{item.name} · {item.seasonName}</b><small>{context.lines.find(value => value.id === draft.budgetLineId)?.name} · {dateLabel(draft.from)}–{dateLabel(draft.through)}</small></div>
                      <span>{money(draft.amountMinor)}</span>
                      <button type="button" aria-label={`${item.name}, Zuteilung aus Vorschau entfernen`} disabled={busy} onClick={() => { setDrafts(drafts.filter((_, i) => i !== index)); setDirty(true); setConfirm(false); }}><Trash2 size={16} aria-hidden /></button>
                    </li>;
                  })}
                </ul>
                {total?.kind === "valid" && <p role="status"><b>{money(total.totalMinor)} vorgeschlagen</b>{total.needsAnnualShareReview && " · Fehlende Jahresanteile müssen geprüft werden."} · {dirty || !context.saved?.current ? "Nicht gespeichert, nicht reserviert." : "Gespeichert, nicht reserviert."}</p>}
                {dirty && <button type="button" className={s.teamReviewToggle} disabled={busy} onClick={discard}>{context.saved?.current ? "Änderungen verwerfen" : "Vorschau leeren"}</button>}
                {persist && context.canReviewFunding && dirty && total?.kind === "valid" && !total.needsAnnualShareReview && (
                  <div className={s.fundingReview} role="group" aria-label="Zuteilungen bestätigen">
                    <SwitchToggle id={heading + "-funding-reviewed"} label="Ich habe die Zuteilungen geprüft" checked={confirm} disabled={busy}
                      description="Diese vollständige Planung reserviert keine Mittel und löst keine Bestellung aus." onChange={setConfirm}/>
                    <button type="button" className={s.commit} disabled={busy || !confirm} onClick={() => void saveReviewed()}>{busy ? "Speichert…" : "Zuteilungen speichern"}</button>
                  </div>
                )}
              </>}
              {dirty && !drafts.length && <button type="button" disabled={busy} onClick={discard}>Änderungen verwerfen</button>}
            </>
          )}
          {attribution && baselineId && context.saved?.current && !dirty && <Suspense fallback={<p role="status">Zuordnungen werden geladen …</p>}><SeasonFundingAttribution
            yearId={yearId} baselineId={baselineId} locale={locale} {...attribution}
            onRevision={(previous,revision)=>setData(current=>current?.kind==="ready"&&current.saved?.current&&previous===current.saved.revision
              ? {...current,saved:{...current.saved,revision}}:current)}/></Suspense>}
          {review.length > 0 && <div className={s.fundingReview}>
            <button type="button" className={s.teamReviewToggle} aria-expanded={reviewOpen} aria-controls={heading + "-review"} onClick={() => { setReviewOpen(!reviewOpen); setReviewPage(0); }}>Teamzuordnungen prüfen · {review.length}</button>
            <div id={heading + "-review"} hidden={!reviewOpen}>{reviewOpen && <>
              <ul className={s.teamReviewList}>{review.slice(reviewPage * 25, (reviewPage + 1) * 25).map(value => <li key={value.id}><b>{value.name}</b><span>{rules.seasonFundingStateLabel[value.state]}</span></li>)}</ul>
              {reviewPages > 1 && <div className={s.teamReviewPager}><button type="button" disabled={reviewPage === 0} onClick={() => setReviewPage(reviewPage - 1)}>Zurück</button><span aria-live="polite">Seite {reviewPage + 1} von {reviewPages}</span><button type="button" disabled={reviewPage + 1 >= reviewPages} onClick={() => setReviewPage(reviewPage + 1)}>Weiter</button></div>}
            </>}</div>
          </div>}
        </>
      )}
    </section>
  );
}
