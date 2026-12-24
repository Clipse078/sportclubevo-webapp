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
  );
}
