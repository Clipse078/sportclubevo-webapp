"use client";

import { AddToCalendar } from "@/components/ui/calendar/AddToCalendar";

import { SportingActivityDetailLink } from "@/components/sporting-activity/detail/SportingActivityDetailLink";
import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { List, X } from "lucide-react";
import { ClubCrest } from "@/components/sporting-activity/ClubCrest";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import type { ClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import type { NormalizedCalendarItem } from "@/lib/personal-agenda/normalized-calendar-item-types";
import type { ProgrammeCalendarMicroEntry } from "@/lib/programme-engine/programme-calendar-presentation";
import { getCalendarItemPresentation } from "@/lib/personal-agenda/calendar-item-presentation";
import { splitSportingActivityTimeRangeLabel } from "@/lib/sporting-activity-presentation/time-range";
import { cn } from "@/lib/cn";

const icons = {
  TRAINING: "training", MATCH: "match", TOURNAMENT: "tournament",
  EVENT: "events", MEETING: "people", TASK: "tasks",
} as const;

export function CalendarClub({ club }: { club: ClubIdentity }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
      {club.logoUrl ? <ClubCrest identity={club} decorative density="compact" /> : <ProductDomainSceIcon name="club" size={24} />}
      <span className="truncate">{club.displayName}</span>
    </span>
  );
}

type Row = { item: NormalizedCalendarItem; entry: ProgrammeCalendarMicroEntry };

function eventClubs(item: NormalizedCalendarItem, tenant?: ClubIdentity): ClubIdentity[] {
  const model = item.canonicalPresentation;
  if (item.semanticType === "TASK") return [];
  if (model?.kind === "MATCH") return [model.fixture.home, model.fixture.away];
  if (model?.kind === "TOURNAMENT") return [model.organiser];
  if (item.semanticType === "MATCH" || item.semanticType === "TOURNAMENT") return [];
  const club = model?.tenantClub ?? (model?.kind === "CLUB_EVENT" ? model.organiser : undefined) ?? tenant;
  return club ? [club] : [];
}

export function CalendarRow({ row: { item, entry }, tenant, full = false, onOpen }: {
  row: Row;
  tenant?: ClubIdentity;
  full?: boolean;
  onOpen?: () => void;
}) {
  const clubs = eventClubs(item, tenant);
  const label = clubs.length === 2
    ? clubs.map((club) => club.displayName).join(" – ")
    : item.semanticType === "TRAINING" && item.team?.name
      ? item.team.name
      : entry.identityLabel;
  const repeatedTitle = [label, entry.typeLabel, ...clubs.map((club) => club.displayName)]
    .some((text) => text.trim().toLowerCase() === item.title.trim().toLowerCase());
  const extra = full && !repeatedTitle ? item.title : null;
  const compactTime = splitSportingActivityTimeRangeLabel(entry.timeLabel).startLabel;
  const fixture = !full && clubs.length === 2;
  const description = [entry.typeLabel, entry.timeLabel, label, extra, entry.locationLabel].filter(Boolean).join(" · ");
  const marks = clubs.length ? clubs : [null];
  const content = (
    <>
      <span aria-hidden className={cn("row-span-2 w-0.5 shrink-0 self-stretch rounded-full", fixture && "@max-[5.25rem]:row-span-3", getCalendarItemPresentation(item.semanticType).markerAccentClass)} />
      <span className={cn("inline-flex shrink-0 items-center gap-0.5", fixture && "@max-[5.25rem]:col-span-2")} aria-hidden>
        {marks.map((club, index) => club?.logoUrl ? (
          <ClubCrest key={index} identity={club} density="micro" decorative />
        ) : (
          <ProductDomainSceIcon key={index} name={club ? "club" : icons[item.semanticType]} size={16} />
        ))}
      </span>
      <span className={cn("min-w-0", !full && "contents")}>
        {fixture ? (
          <span className="order-last col-start-2 col-end-4 grid min-w-0 text-xs font-semibold leading-4">
            {clubs.map((club, i) => (
              <span key={i} className="line-clamp-2 min-w-0 hyphens-auto [overflow-wrap:anywhere]">{club.shortName || club.displayName}</span>
            ))}
          </span>
        ) : (
          <span className={cn("block font-semibold", full ? "text-sm [overflow-wrap:anywhere]" : "order-last col-start-2 col-end-4 line-clamp-2 @max-[5.25rem]:line-clamp-3 min-w-0 hyphens-auto text-xs [overflow-wrap:anywhere] @[9rem]:order-none @[9rem]:flex-1")}>{label}</span>
        )}
        <span className={cn("block text-[var(--text-2)] tabular-nums", full ? "text-sm [overflow-wrap:anywhere]" : "text-xs [overflow-wrap:anywhere] @[9rem]:shrink-0", fixture && "@max-[5.25rem]:col-start-2 @max-[5.25rem]:col-end-4")}>
          {full ? [entry.timeLabel, entry.typeLabel, extra, entry.locationLabel].filter(Boolean).join(" · ") : compactTime}
        </span>
      </span>
    </>
  );
  const className = cn("relative z-[1] min-w-0 items-center rounded-md",
    full ? "flex gap-3 px-2 py-3" : "bg-[var(--surface-2)] grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-0.5 @[5.5rem]:gap-x-1 px-0.5 py-1",
    !full && !fixture && "@[9rem]:flex",
    entry.cancelled && "line-through opacity-60",
    item.deepLink && "hover:bg-[var(--sce-sand)] focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
  );
  const rowContent = !item.deepLink ? <span className={className} title={description}>{content}</span> : (
    <SportingActivityDetailLink href={item.deepLink} className={className} title={description}
      data-testid={full ? undefined : `programme-calendar-entry-${entry.id}`}
      aria-label={`${description} — Details öffnen`} onClick={onOpen}>
      {content}
    </SportingActivityDetailLink>
  );
  if (!full || item.semanticType === "TASK") return rowContent;
  return (
    <div className="flex min-w-0 items-center gap-1">
      <div className="min-w-0 flex-1">{rowContent}</div>
      <AddToCalendar compact resourceKey={item.id} title={label} scheduleLabel={entry.timeLabel} status={item.status}
        model={item.canonicalPresentation} club={tenant} />
    </div>
  );
}

export function CalendarDayEvents({ dayKey, rows, tenant, onSelect, limit }: {
  dayKey: string;
  rows: Row[];
  limit: number;
  tenant?: ClubIdentity;
  onSelect: (day: string) => void;
}) {
  const t = useTranslations("PersonalDashboard.calendar");
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const dateLabel = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(new Date(dayKey));
  const visible = rows.slice(0, limit);
  const count = rows.length - visible.length;
  return (
    <div className="@container flex min-w-0 flex-col gap-1">
      {visible.map((row) => <CalendarRow key={row.item.id} row={row} tenant={tenant} />)}
      {(count > 0 || rows.some(({ item }) => item.semanticType !== "TASK")) && (
        <>
          <button type="button" aria-haspopup="dialog" aria-expanded={open}
            data-testid={`programme-calendar-overflow-${dayKey}`}
            aria-label={count > 0 ? t("showMoreActivities", { count }) : t("add.agenda") + " - " + dateLabel}
            title={t("add.agenda")}
            className={cn("z-[1] min-h-7 rounded-md text-xs font-semibold text-[var(--sce-ink-on-sand)] hover:bg-[var(--sce-sand)] focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
              count > 0 ? "relative text-left @[5.25rem]:px-1" : "absolute right-0 top-1 grid size-7 place-items-center")}
            onClick={() => {
              onSelect(dayKey);
              setOpen(true);
              dialog.current?.showModal();
            }}>
            {count > 0 ? t("showMoreActivities", { count }) : <List aria-hidden size={15} />}
          </button>
          <dialog ref={dialog} aria-label={t("mobileSelectedDayAgendaAria")} onClose={() => setOpen(false)}
            className="fixed inset-0 m-auto max-h-[80dvh] w-[28rem] max-w-[92vw] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] shadow-xl backdrop:bg-black/25">
            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--sce-sand)] px-5 py-3">
              <h3 className="text-base font-semibold">
                {dateLabel}
              </h3>
              <button type="button" className="grid size-10 place-items-center rounded-full hover:bg-[var(--surface)]"
                aria-label={t("closeDayAgenda")} onClick={() => dialog.current?.close()}>
                <X size={18} aria-hidden />
              </button>
            </div>
            {open && <div className="divide-y divide-[var(--border)] p-3">
              {rows.map((row) => <CalendarRow key={row.item.id} row={row} tenant={tenant} full onOpen={() => dialog.current?.close()} />)}
            </div>}
          </dialog>
        </>
      )}
    </div>
  );
}
