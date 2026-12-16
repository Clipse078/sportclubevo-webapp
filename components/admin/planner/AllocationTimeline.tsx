"use client";

import { useEffect, useState } from "react";
import { buildResourceSegmentsForDay, groupSegmentsByResource, type ResourceOccupancySegment } from "@/lib/planning-hub/scheduler/resource-segments";
import { dayKeyInTimeZone } from "@/lib/planning-hub/scheduler/time-zone";
import type { WeekplannerItem } from "@/lib/weekplanner/types";

const HOUR = 3600000;
const shades = {
  TRAINING: "bg-teal-100 text-teal-950",
  MATCH: "bg-blue-100 text-blue-950",
  TOURNAMENT: "bg-purple-100 text-purple-950",
  VERANSTALTUNG: "bg-orange-100 text-orange-950",
};

export function stackBookings(segments: ResourceOccupancySegment[]) {
  const ends: number[] = [];
  return [...segments].sort((a,b) => +a.startAt - +b.startAt).map(segment => {
    const free = ends.findIndex(end => end <= +segment.startAt);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = +segment.endAt;
    return { ...segment, lane };
  });
}

function hasConflict(b: ResourceOccupancySegment) {
  return b.item.conflicts.some(c => c.facilityResourceId === b.resource.facilityResourceId);
}
const bookingStyle = (b: ResourceOccupancySegment) => hasConflict(b) ? "bg-red-100 text-red-950 ring-1 ring-inset ring-red-300" : shades[b.item.type];
const bookingTitle = (b: ResourceOccupancySegment) => (hasConflict(b) ? "Konflikt · " : "") + b.item.title;

function CurrentTime({ start, end }: { start: number; end: number }) {
  const [now, setNow] = useState<number>();
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, []);
  if (!now || now < start || now >= end) return null;
  return <span aria-hidden className="pointer-events-none absolute inset-y-0 z-10 w-px bg-[var(--sce-primary)] before:absolute before:-left-1 before:-top-1 before:size-2 before:rounded-full before:bg-[var(--sce-primary)]" style={{ left: (now-start)/(end-start)*100 + "%" }} />;
}

export default function AllocationTimeline({ items, clock, dayKey, timezone, locale, select }: {
  items: WeekplannerItem[];
  clock: Intl.DateTimeFormat;
  dayKey: string;
  timezone: string;
  locale: string;
  select: (item: WeekplannerItem) => void;
}) {
  const scheduled = items.filter(i => i.type !== "MATCH" || i.kickoffKnown !== false);
  const rows = (["pitch","dressing"] as const).flatMap(category =>
    groupSegmentsByResource(buildResourceSegmentsForDay(scheduled, category)
      .filter(s => +s.endAt > +s.startAt)).map(row => ({ ...row, category, bookings: stackBookings(row.segments) })));
  const intervals = rows.flatMap(r => r.bookings);
  const dated = new Intl.DateTimeFormat(locale, {timeZone: timezone, weekday: "short", day:"numeric", month:"numeric", hour:"2-digit", minute:"2-digit", hourCycle:"h23"});
  const time = (date: Date) => dayKeyInTimeZone(date, timezone) === dayKey ? clock.format(date) : dated.format(date);
  const range = (s: ResourceOccupancySegment) => time(s.startAt) + "–" + time(s.endAt);
  const start = Math.floor(Math.min(...intervals.map(s => +s.startAt))/HOUR)*HOUR;
  const end = Math.ceil(Math.max(...intervals.map(s => +s.endAt))/HOUR)*HOUR;
  const span = end-start;
  const step = Math.max(1,Math.ceil(span/HOUR/8))*HOUR;
  const ticks = intervals.length ? Array.from({length: Math.ceil(span/step)},(_,i) => start+i*step) : [];
  const percent = (ms: number) => ms/span*100 + "%";
  return <section aria-label="Belegung" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5">
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <h3 className="text-lg font-bold">Belegung</h3>
      <span className="text-xs text-[var(--text-2)]">Angezeigte Aktivitäten · inkl. Puffer</span>
    </div>
    {!intervals.length ? <p className="mt-2 text-sm">Keine sichtbaren Reservierungen mit Zeitangabe.</p> : <>
      <div className="mt-3 hidden pr-6 md:block">
        <div className="relative ml-36 h-7 text-xs font-semibold tabular-nums">
          {[...ticks,end].map(t => <span key={t} className="absolute -translate-x-1/2" style={{left:percent(t-start)}} title={dated.format(t)}>{clock.format(t)}</span>)}
        </div>
        <div className="relative">
          <div className="pointer-events-none absolute inset-y-0 left-36 right-0 border-r border-[var(--border)]">
            {ticks.map(t => <span key={t} className="absolute inset-y-0 border-l border-[var(--border)]" style={{left:percent(t-start)}} />)}
            <CurrentTime start={start} end={end}/>
          </div>
          {rows.map(row => <div key={row.resourceId} className="flex items-center border-t border-[var(--border)]">
            <span className="w-36 shrink-0 break-words py-1 pr-3 text-sm font-semibold" title={row.facilityName}>{row.name}</span>
            <div className="relative flex-1" style={{height: (1+Math.max(...row.bookings.map(b=>b.lane)))*38}}>
              {row.bookings.map(b => <button key={b.segmentId} type="button"
                className={"absolute h-8 truncate rounded-lg px-1 text-xs font-semibold hover:ring-1 focus-visible:z-20 focus-visible:ring-2 " + bookingStyle(b)}
                style={{top: 3+b.lane*38, left:percent(+b.startAt-start), width:percent(+b.endAt-+b.startAt)}}
                title={row.facilityName+" · "+row.name+" · "+range(b)+" · "+bookingTitle(b)}
                aria-label={row.name+" · "+range(b)+" · "+bookingTitle(b)}
                onClick={()=>select(b.item)}>{bookingTitle(b)}</button>)}
            </div>
          </div>)}
        </div>
      </div>
      <div className="mt-2 divide-y divide-[var(--border)] md:hidden">
        {rows.map(row => <div key={row.resourceId} className="py-2 text-sm">
          <strong>{row.name}</strong> · {row.facilityName}
          {row.bookings.map(b => <button key={b.segmentId} type="button" onClick={()=>select(b.item)}
            className={"mt-1 block min-h-11 w-full rounded-lg p-2 text-left [overflow-wrap:anywhere] "+bookingStyle(b)}>
            <span className="font-semibold tabular-nums">{range(b)}</span> · {bookingTitle(b)}
          </button>)}
        </div>)}
      </div>
    </>}
  </section>;
}
