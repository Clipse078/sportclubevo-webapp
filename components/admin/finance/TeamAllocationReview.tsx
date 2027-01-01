"use client";

import { useId, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, RefreshCw } from "lucide-react";
import { reviewTeamAllocations } from "@/lib/finance/budget/team-allocation-review";
import type { AllocationState } from "@/lib/finance/budget/allocations";
import s from "./budgetReview.module.css";
import shell from "./budgetPlannerShell.module.css";

const PAGE_SIZE = 25;
type Props = {
  data: AllocationState;
  money: (amountMinor: number) => string;
  dirty: boolean;
  busy: boolean;
  stale: boolean;
  onRefresh: () => void;
};

export function TeamAllocationReview({ data, money, dirty, busy, stale, onRefresh }: Props) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [page, setPage] = useState(0);
  const review = useMemo(
    () => reviewTeamAllocations(data.rows, data.teams, data.inactiveTeams),
    [data.rows, data.teams, data.inactiveTeams],
  );
  const count = review.kind === "ready" ? review.inactive.length + review.unallocated.length : 0;
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const start = currentPage * PAGE_SIZE;
  const end = start + PAGE_SIZE;
  // No materialisation of off-page rows; even typing in the parent draft
  // renders at most one review page, and a closed review renders none.
  const entries = expanded && review.kind === "ready"
    ? [
      ...review.inactive.slice(start, end).map((team) => ({ id: team.id, name: team.name, detail: team.department, amount: team.amountMinor, state: "Abschluss prüfen" })),
      ...review.unallocated.slice(Math.max(0, start - review.inactive.length), Math.max(0, end - review.inactive.length)).map((team) => ({ id: team.id, name: team.name, detail: null, amount: null, state: "Budget zuweisen" })),
    ] : [];

  return (
    <section aria-labelledby={id} className={s.teamReview}>
      <div className={shell.teamReviewHeader}>
        <h3 id={id}>Teamanteile prüfen</h3>
        <button type="button" disabled={dirty || busy} onClick={() => { setPage(0); onRefresh(); }}>
          <RefreshCw size={16} aria-hidden /> Aktualisieren
        </button>
      </div>
      <p>Jahresbudget · gespeicherte Aufteilung. Keine Saisonfreigabe oder verfügbares Einkaufsbudget.</p>
      {stale ? (
        <p role="status">Prüfung nicht aktuell. Bitte neu laden.</p>
      ) : review.kind === "unavailable" ? (
        <p role="status">
          {review.reason === "limit"
            ? "Zu viele Teams für eine vollständige Prüfung."
            : "Gespeicherte Aufteilung ist nicht eindeutig. Bitte Zuordnung prüfen."}
          {" "}Keine Teilresultate.
        </p>
      ) : (
        <>
          <div className={s.teamReviewCounts}>
            <span><CheckCircle2 size={16} aria-hidden className={s.teamReviewDone} /><b>{review.activeAllocated}</b> aktiv zugeteilt</span>
            <span><AlertCircle size={16} aria-hidden className={s.teamReviewAttention} /><b>{review.unallocated.length}</b> ohne Zuteilung</span>
            <span><AlertCircle size={16} aria-hidden className={s.teamReviewAttention} /><b>{review.inactive.length}</b> Abschluss prüfen</span>
          </div>
          {review.unresolvedCount > 0 && (
            <p role="status">{review.unresolvedCount} nicht auflösbare Teamzuordnung(en) · {money(review.unresolvedMinor)} geplant. Zuordnung prüfen.</p>
          )}
          {dirty && <p role="status">Gespeicherter Stand · Entwurf noch nicht gespeichert.</p>}
          {count > 0 && (
            <>
              <button type="button" className={s.teamReviewToggle} aria-expanded={expanded} aria-controls={id + "-list"}
                onClick={() => { setExpanded(!expanded); setPage(0); }}>
                <ChevronDown size={16} aria-hidden /> {expanded ? "Prüfliste schliessen" : "Prüfliste öffnen"}
              </button>
              <div id={id + "-list"} hidden={!expanded}>
                {expanded && (
                  <>
                    <ul className={s.teamReviewList}>
                      {entries.map((entry) => (
                        <li key={entry.id}>
                          <div><b>{entry.name}</b>{entry.detail && <small>{entry.detail}</small>}</div>
                          <span>{entry.amount === null ? "Nicht zugeteilt" : money(entry.amount)}</span>
                          <span className={s.teamReviewStatus}>{entry.state}</span>
                        </li>
                      ))}
                    </ul>
                    {pages > 1 && (
                      <div className={s.teamReviewPager}>
                        <button type="button" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Zurück</button>
                        <span aria-live="polite">Seite {currentPage + 1} von {pages}</span>
                        <button type="button" disabled={currentPage >= pages - 1} onClick={() => setPage(currentPage + 1)}>Weiter</button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
