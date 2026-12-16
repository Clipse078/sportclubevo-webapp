"use client";

import { useMemo, useState, type ReactNode } from "react";
import { dayKeyInTimeZone } from "@/lib/planning-hub/scheduler/time-zone";
import { buildResourceSegmentsForDay, groupSegmentsByResource } from "@/lib/planning-hub/scheduler/resource-segments";
import { ClubCrest } from "@/components/sporting-activity/ClubCrest";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { formatListOperationalDayHeading } from "@/lib/planning-hub/list-operational";
import type { WeekplannerItem, WeekplannerResourceRef, WeekplannerWeek } from "@/lib/weekplanner/types";

type Props = {
  week: WeekplannerWeek;
  today: string;
  locale: string;
  timezone: string;
  tenantClubName: string | null;
  tenantLogoUrl: string | null;
  canEdit: (item: WeekplannerItem) => boolean;
  onEdit: (item: WeekplannerItem) => void;
  onConflict: (item: WeekplannerItem) => void;
  children: ReactNode;
};

const labels = { MATCH: "Spiel", TRAINING: "Training", TOURNAMENT: "Turnier", VERANSTALTUNG: "Veranstaltung" };

function resources(refs: WeekplannerResourceRef[]) {
  return refs.length ? refs.map(ref => ref.name || ref.code).join(", ") : "–";
}

function Rooms({ item }: { item: WeekplannerItem }) {
  if (item.type === "MATCH") return <>
    <div>Heim · {resources(item.dressingRoomAllocations)}</div>
    <div>Gast · {resources(item.awayDressingRoomAllocations)}</div>
  </>;
  if (item.type === "TOURNAMENT" && item.participantAllocations.length) {
    const assigned = item.participantAllocations.filter(p => p.dressingRoomAllocations.length).length;
    return <details>
      <summary className="cursor-pointer py-2">{assigned} von {item.participantAllocations.length} zugeteilt</summary>
      {item.participantAllocations.map(p => <div key={p.participantId}>{p.participantLabel} · {resources(p.dressingRoomAllocations)}</div>)}
    </details>;
  }
  return resources(item.dressingRoomAllocations);
}

function Activity({ item, tenantClubName, tenantLogoUrl }: Pick<Props, "tenantClubName" | "tenantLogoUrl"> & { item: WeekplannerItem }) {
  const sides = item.type === "MATCH" ? [item.homeSide, item.awaySide].map(side => ({
    displayName: side.displayName,
    logoUrl: side.logoUrl || side.externalLogoUrl || (side.isOwnTeam ? tenantLogoUrl : null),
  })) : [{
    displayName: (item.type === "TOURNAMENT" && item.organizerName) || tenantClubName || item.title,
    logoUrl: (item.type === "TOURNAMENT" && item.organizerLogoUrl) || tenantLogoUrl,
  }];
  return <div className="flex min-w-0 items-center gap-2">
    <div className="flex shrink-0 gap-1">
      {sides.map((side, i) => <ClubCrest key={i} density="compact" identity={buildClubIdentity({ ...side, id: item.id + "-" + i })} />)}
    </div>
    <strong>{item.title}</strong>
  </div>;
}

function Occupancy({ items, clock, dayKey, timezone, locale }: {
  items: WeekplannerItem[];
  clock: Intl.DateTimeFormat;
  dayKey: string;
  timezone: string;
  locale: string;
}) {
  const dated = new Intl.DateTimeFormat(locale, { timeZone: timezone, weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const time = (at: Date) => dayKeyInTimeZone(at, timezone) === dayKey ? clock.format(at) : dated.format(at);
  return <div className="grid gap-4 px-4 pb-4 lg:grid-cols-2">
    {(["pitch", "dressing"] as const).map(category => {
      const rows = groupSegmentsByResource(buildResourceSegmentsForDay(items, category));
      return <section key={category} className="min-w-0 [overflow-wrap:anywhere]">
        <h4 className="mb-2 font-semibold">{category === "pitch" ? "Spielfelder & Hallen" : "Garderoben"}</h4>
        {!rows.length && <p>Keine sichtbaren Zuteilungen</p>}
        {rows.map(row => (
          <div key={row.resourceId} className="border-t border-[var(--border)] py-2">
            <strong>{row.name}</strong> · {row.facilityName}
            {row.segments.sort((a,b) => a.startAt.getTime() - b.startAt.getTime()).map(segment => (
              <div key={segment.segmentId} className="mt-1 flex flex-wrap gap-x-3">
                <span className="tabular-nums text-[var(--text-2)]">{time(segment.startAt)}–{time(segment.endAt)}</span>
                <span>{segment.item.title}</span>
              </div>
            ))}
          </div>
        ))}
      </section>;
    })}
  </div>;
}

function OccupancyDisclosure(props: Parameters<typeof Occupancy>[0]) {
  const [open, setOpen] = useState(false);
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="min-h-11 cursor-pointer px-4 py-3 font-semibold text-[var(--sce-primary)]">Belegung der angezeigten Aktivitäten · inkl. Puffer</summary>
    {open && <Occupancy {...props} />}
  </details>;
}

export default function DailyAllocationBoard({ week, today, locale, timezone, tenantClubName, tenantLogoUrl, canEdit, onEdit, onConflict, children }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const day = week.days.find(d => d.dayKey === selected);
  const clock = useMemo(() => new Intl.DateTimeFormat(locale, { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), [locale, timezone]);
  const weekday = useMemo(() => new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "short" }), [locale]);
  const control = "min-h-11 min-w-0 rounded-xl px-0.5 text-xs font-semibold aria-pressed:bg-[var(--sce-primary)] aria-pressed:text-white hover:underline focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]";
  return <>
    <div role="group" aria-label="Tagesplanung und Wochenliste" className="mb-2 grid grid-cols-7 items-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1 sm:grid-cols-8">
      <button type="button" className={control + " col-span-7 sm:col-span-1"} aria-pressed={!day} onClick={() => setSelected(null)}>Woche</button>
      {week.days.map(d => (
        <button key={d.dayKey} type="button" className={control} aria-pressed={day === d} aria-current={d.dayKey === today ? "date" : undefined}
          aria-label={formatListOperationalDayHeading(d.dayKey, locale, timezone) + " · " + d.items.length + " Aktivitäten"}
          onClick={() => setSelected(d.dayKey)}>
          <span className="block">{weekday.format(new Date(d.dayKey + "T12:00:00Z")).replace(".", "")} {Number(d.dayKey.slice(-2))}</span>
          <span className="block text-[11px] tabular-nums">{d.items.length || "–"}</span>
        </button>
      ))}
    </div>
    {!day ? children : (
      <section data-testid="daily-allocation-board" className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-sm">
        <h3 aria-live="polite" className="px-4 py-3 text-xs font-bold">{formatListOperationalDayHeading(day.dayKey, locale, timezone)} · {day.items.length}</h3>
        {!day.items.length && <p className="p-4">Keine passenden Aktivitäten an diesem Tag.</p>}
        {day.items.length > 0 && <OccupancyDisclosure key={day.dayKey} items={day.items} dayKey={day.dayKey} clock={clock} timezone={timezone} locale={locale} />}
        {day.items.map(item => (
          <article key={item.id} className="grid min-w-0 grid-cols-2 items-center gap-3 p-4 [overflow-wrap:anywhere] lg:grid-cols-[8rem_2fr_1fr_1.2fr_auto]">
            <div className="col-span-2 flex flex-wrap items-center gap-2 lg:col-span-1 lg:block">
              <strong className="tabular-nums">{item.type === "VERANSTALTUNG" && item.allDay ? "Ganztägig" : item.type === "MATCH" && item.kickoffKnown === false ? "Zeit offen" : clock.format(new Date(item.startAt)) + "–" + clock.format(new Date(item.endAt))}</strong>
              <div className="text-xs text-[var(--text-2)]">{labels[item.type]}</div>
            </div>
            <div className="col-span-2 lg:col-span-1"><Activity item={item} tenantClubName={tenantClubName} tenantLogoUrl={tenantLogoUrl} /></div>
            <div><div className="text-xs text-[var(--text-2)]">Spielfeld / Halle</div>{resources(item.pitchAllocations)}</div>
            <div><div className="text-xs text-[var(--text-2)]">Garderobe</div><Rooms item={item} /></div>
            <div className="col-span-2 flex flex-wrap gap-2 empty:hidden lg:col-span-1">
              {item.conflicts.length > 0 && <button type="button" className="min-h-11 font-semibold text-amber-900" onClick={() => onConflict(item)}>Konflikt prüfen</button>}
              {canEdit(item) && <button type="button" aria-label={"Zuteilen · " + item.title} className="min-h-11 rounded-xl border border-[var(--border)] px-3 font-semibold text-[var(--sce-primary)]" onClick={() => onEdit(item)}>Zuteilen</button>}
            </div>
          </article>
        ))}
      </section>
    )}
  </>;
}
