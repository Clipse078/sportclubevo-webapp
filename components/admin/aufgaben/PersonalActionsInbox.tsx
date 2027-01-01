import Link from "next/link";
import { withTaskReturnTo } from "@/lib/tasks/task-navigation";
import { buildPersonalInboxFilterHref } from "@/lib/personal-actions/aufgaben-scope";
import {
  formatPersonalInboxRangeSummary,
  type PersonalActionListItem,
} from "@/lib/personal-actions/presentation";
import type { PersonalInboxFilterParam } from "@/lib/personal-actions/aufgaben-scope";
import PersonalActionRow from "./PersonalActionRow";
import PersonalInboxFilterNav from "./PersonalInboxFilterNav";
import AufgabenPersonalActionTypeLegend from "./AufgabenPersonalActionTypeLegend";

type Props = {
  items: PersonalActionListItem[];
  page?:number;
  pages?:number;
  locale: string;
  timeZone: string;
  filter: PersonalInboxFilterParam;
  /** When true, show secondary type filters (Alle / Aufgaben / …). The action guide remains available below the list. */
  showSourceFilters: boolean;
  /** Full actionable count (independent of inbox list limit). */
  totalActionableCount?: number | null;
  basePath?: string;
};

export default function PersonalActionsInbox({
  items,
  page=1, pages=1,
  filter,
  showSourceFilters,
  totalActionableCount = null,
  basePath = "/dashboard/aufgaben",
}: Props) {
  const href = (n:number) => buildPersonalInboxFilterHref(filter, basePath)+(n>1?"&page="+n:"");
  const inboxHref = href(page);
  const filtered = filter !== "all";
  const hasItems = items.length > 0;
  const rangeSummary =
    totalActionableCount != null
      ? formatPersonalInboxRangeSummary(items.length, totalActionableCount, page)
      : null;

  return (
    <div className="space-y-4" data-testid="personal-actions-inbox">
      {showSourceFilters || filtered ? (
        <div className="flex">
          <PersonalInboxFilterNav filter={filter} basePath={basePath} />
        </div>
      ) : null}

      <section
        className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm"
        aria-label="Meine Aufgaben"
        data-testid="personal-inbox-surface"
      >
        {hasItems ? (
          <>
            <ul className="divide-y divide-[var(--border)]" role="list">
              {items.map((item) => (
                <li key={item.id}>
                  <PersonalActionRow
                    item={item.sourceType === "TASK" && item.href
                      ? { ...item, href: withTaskReturnTo(item.href, inboxHref) }
                      : item}
                  />
                </li>
              ))}
            </ul>
            {rangeSummary ? (
              <p
                className="border-t border-[var(--border)] px-4 py-2.5 text-center text-[0.8125rem] text-[var(--text-2)] sm:px-6"
                data-testid="personal-inbox-range-summary"
              >
                {rangeSummary}
              </p>
            ) : null}
          </>
        ) : (
          <div className="px-4 py-10 text-center sm:px-6" data-testid="personal-inbox-empty">
            <h2 className="text-base font-semibold text-[var(--foreground)]">{filtered ? "Keine Treffer für diesen Filter" : "Alles erledigt"}</h2>
            <p className="mt-1 text-sm text-[var(--text-2)]">
              {filtered ? (
                <Link className="sce-link-primary inline-flex min-h-11 items-center" href={buildPersonalInboxFilterHref("all", basePath)}>
                  Alle anzeigen
                </Link>
              ) : "Aktuell gibt es keine offenen Aufgaben oder Rückmeldungen."}
            </p>
          </div>
        )}
      </section>
      {pages>1 && <nav aria-label="Seiten der Aufgabenliste" className="flex flex-wrap items-center justify-center gap-4">
        {page>1 && <Link className="sce-link-primary inline-flex min-h-11 items-center" href={href(page-1)}>← Zurück</Link>}
        <span>Seite {page} von {pages}</span>
        {page<pages && <Link className="sce-link-primary inline-flex min-h-11 items-center" href={href(page+1)}>Weiter →</Link>}
      </nav>}
      <details className="rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">Was bedeuten die Aktionstypen?</summary>
        <AufgabenPersonalActionTypeLegend className="border-0" />
      </details>
    </div>
  );
}
