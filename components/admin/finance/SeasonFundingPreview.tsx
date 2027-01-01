"use client";

import { useId, useRef, useState } from "react";
import { CalendarRange } from "lucide-react";
import { useFundingEditorProximity } from "./useFundingEditorProximity";
import type { SeasonFundingPlanningContext, SaveSeasonFundingInput } from "@/lib/finance/budget/season-funding-preview";
import type { SeasonFundingAttributionProps } from "./SeasonFundingAttribution";
import s from "./budgetPlannerShell.module.css";

export type FundingRules = typeof import("@/lib/finance/budget/season-funding-preview");
type FundingFields = typeof import("./SeasonFundingFields")["SeasonFundingFields"];
const loadFields = () => import("./SeasonFundingFields");
const loadRules = () => import("@/lib/finance/budget/season-funding-preview");
export function warmSeasonFundingEditor(){void Promise.all([loadFields(),loadRules()]).catch(()=>{});}

export type SeasonFundingPreviewProps = {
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

export function SeasonFundingPreview({ yearId, baselineId, locale, load, persist, attribution }: SeasonFundingPreviewProps) {
  const heading = useId();
  const section=useRef<HTMLElement>(null);
  useFundingEditorProximity(section,Boolean(baselineId),warmSeasonFundingEditor);
  const [data, setData] = useState<SeasonFundingPlanningContext>();
  const [rules, setRules] = useState<FundingRules>();
  const [Fields, setFields] = useState<FundingFields>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");

  function warmEditor() {
    // On actual pointer/keyboard intent, preload code only. Context still
    // requires an explicit click and the original fresh server authority.
    if (baselineId) warmSeasonFundingEditor();
  }
  async function refresh() {
    if (pending.current || !baselineId || dirty) return;
    pending.current = true;
    setBusy(true); setError(""); setData(undefined);
    try {
      const [next, nextRules, module] = await Promise.all([
        load(yearId, baselineId), loadRules(), loadFields(),
      ]);
      setRules(nextRules); setFields(() => module.SeasonFundingFields); setData(next);
      setDirty(false);
    } catch { setError("Saisonbudgets konnten nicht geladen werden. Bitte erneut versuchen."); }
    finally { pending.current = false; setBusy(false); }
  }
  return (
    <section data-finance-budget-planner data-finance-season-funding id="finance-season-funding" tabIndex={-1} ref={section} aria-labelledby={heading} className={`${s.plan} ${s.seasonFunding} scroll-mt-28`}>
      <div className={s.teamReviewHeader}>
        <h2 id={heading}><CalendarRange size={19} aria-hidden /> Saisonbudgets planen</h2>
        {baselineId && <button type="button" disabled={busy || dirty} onFocus={warmEditor} onPointerEnter={warmEditor} onClick={() => void refresh()}>{busy ? "Lädt…" : data ? "Neu laden" : "Vorschau öffnen"}</button>}
      </div>
      <p>Geplante Teamanteile mit freigegebenen Jahresbudgets abgleichen. Geprüfte Zuteilungen sind keine Bestellfreigabe.</p>
      {!baselineId && <p>Ein freigegebenes Jahresbudget ist erforderlich.</p>}
      {error && <p role="alert">{error}</p>}
      {data?.kind === "unavailable" && <p role="status">{unavailable[data.reason]}</p>}
      {data?.kind === "ready" && rules && Fields && (
        <Fields context={data} rules={rules} heading={heading} yearId={yearId} baselineId={baselineId} locale={locale}
          persist={persist} attribution={attribution} busy={busy} dirty={dirty} pending={pending}
          setBusy={setBusy} setDirty={setDirty} setError={setError} setData={setData} />
      )}
    </section>
  );
}
