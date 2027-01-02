import Link from "next/link";
import PersonalKalenderMonthWorkspace from "./PersonalKalenderMonthWorkspace";
import type { ClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import type { NormalizedCalendarItem } from "@/lib/personal-agenda/normalized-calendar-item-types";
import type { PersonalKalenderUrlState } from "@/lib/personal-agenda/kalender-url";
import { buildPersonalKalenderHref } from "@/lib/personal-agenda/kalender-url";
import { formatMonthParam, parseMonthParam } from "@/lib/personal-agenda/calendar-range";

type Props = {
  tenantClub?: ClubIdentity;
  initialDayKey?: string;
  itemsByDayKey: Record<string, NormalizedCalendarItem[]>;
  timeLabelById: Record<string, string>;
  timeZone: string;
  urlState: PersonalKalenderUrlState;
  supported: boolean;
  failedSources?: readonly ("termine" | "aufgaben")[];
  todayHref?: string;
  tenantDisplayNames?: string[];
};

type PersonalKalenderWorkspaceProps = Props & {
  /** Base route for month/source navigation (default Mein Kalender). */
  basePath?: string;
  /** Override link builder (e.g. Mein Programm canonical route with view state). */
  buildNavigationHref?: (
    patch: Partial<PersonalKalenderUrlState>,
    current: PersonalKalenderUrlState,
  ) => string;
};

export default function PersonalKalenderWorkspace({
  tenantClub,
  initialDayKey,
  itemsByDayKey,
  timeLabelById,
  timeZone,
  urlState,
  supported,
  failedSources = [],
  todayHref,
  tenantDisplayNames,
  basePath = "/dashboard/kalender",
  buildNavigationHref,
}: PersonalKalenderWorkspaceProps) {
  const hrefFor = (patch: Partial<PersonalKalenderUrlState>) =>
    buildNavigationHref
      ? buildNavigationHref(patch, urlState)
      : buildPersonalKalenderHref(basePath, patch, urlState);

  const monthStart = parseMonthParam(urlState.month, new Date());
  const prevMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() - 1, 1);
  const nextMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1);

  const filterLinks: { key: PersonalKalenderUrlState["quelle"]; label: string }[] = [
    { key: "alle", label: "Alle" },
    { key: "termine", label: "Termine" },
    { key: "aufgaben", label: "Aufgaben" },
  ];

  const warning = failedSources.length ? (
    <div role="status" data-testid="personal-calendar-source-warning"
      className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-sm">
      <p className="min-w-0 flex-1 basis-48">
        {failedSources.length > 1 ? "Termine und Aufgaben konnten nicht geladen werden."
          : failedSources[0] === "termine" ? "Termine konnten nicht geladen werden."
          : "Aufgaben konnten nicht geladen werden."}
      </p>
      <a href={hrefFor({})} className="sce-link-primary inline-flex min-h-11 items-center rounded-lg px-2 font-semibold underline focus-visible:outline-2">
        Erneut laden
      </a>
    </div>
  ) : null;
  if (!supported && warning) return warning;

  if (!supported && urlState.quelle === "aufgaben") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-[var(--text-2)]">Die Aufgabenansicht ist für dieses Konto nicht verfügbar.</p>
        <Link href={hrefFor({ quelle: "alle" })} prefetch={false}
          className="inline-flex min-h-11 items-center rounded-lg px-2 font-semibold text-[var(--sce-primary)] underline focus-visible:outline-2">
          Alle Quellen anzeigen
        </Link>
      </div>
    );
  }

  if (!supported) {
    return (
      <p className="text-sm text-[var(--text-2)]">
        Keine persönliche Zuordnung — verknüpfe dein Konto mit einer Person oder nutze Aufgaben
        mit Fälligkeit.
      </p>
    );
  }

  return (
    <>
    {warning}
    <PersonalKalenderMonthWorkspace
      tenantClub={tenantClub}
      key={urlState.month + ":" + (initialDayKey ?? "")}
      initialDayKey={initialDayKey}
      monthParam={urlState.month}
      timeZone={timeZone}
      itemsByDayKey={itemsByDayKey}
      timeLabelById={timeLabelById}
      navigation={{
        previousMonthHref: hrefFor({ month: formatMonthParam(prevMonth) }),
        nextMonthHref: hrefFor({ month: formatMonthParam(nextMonth) }),
        todayHref,
      }}
      filterLinks={filterLinks.map((filter) => ({
        key: filter.key,
        label: filter.label,
        href: hrefFor({ quelle: filter.key }),
        active: urlState.quelle === filter.key,
      }))}
      tenantDisplayNames={tenantDisplayNames}
    />
    </>
  );
}
