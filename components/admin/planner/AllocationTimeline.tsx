"use client";

import { Alternatives, useTimelineActions, type Actions } from "./TimelineActions";
import { GripVertical } from "lucide-react";
import { useEffect, useState, useMemo } from "react";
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

export function conflictWindows(segment: ResourceOccupancySegment) {
  const start = +segment.startAt;
  const end = +segment.endAt;
  const windows: {from:number;to:number}[] = [];
  for (const c of segment.item.conflicts) {
    if ((c.occupiedResourceId ?? c.facilityResourceId) !== segment.resource.facilityResourceId) continue;
    if (!c.overlapStartAt || !c.overlapEndAt) continue;
    const from = Math.max(start, +new Date(c.overlapStartAt));
    const to = Math.min(end, +new Date(c.overlapEndAt));
    if (to > from) windows.push({from,to});
  }
  return windows;
}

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

export default function AllocationTimeline({ items, clock, dayKey, timezone, locale, select, review, ...actions }: Actions & {
  items: WeekplannerItem[];
  clock: Intl.DateTimeFormat;
  dayKey: string;
  timezone: string;
  locale: string;
  review: (item: WeekplannerItem, resourceId: string) => void;
  select: (item: WeekplannerItem) => void;
}) {
  const {rows,intervals}=useMemo(()=>{
    const scheduled = items.filter(i => i.type !== "MATCH" || i.kickoffKnown !== false);
    const rows = (["pitch","dressing"] as const).flatMap(category =>
      groupSegmentsByResource(buildResourceSegmentsForDay(scheduled, category)
        .filter(s => +s.endAt > +s.startAt)).map(row => ({ ...row, category, bookings: stackBookings(row.segments).map(segment => {
          const windows = conflictWindows(segment);
          const blocked = segment.item.conflicts.some(c => (c.occupiedResourceId ?? c.facilityResourceId) === segment.resource.facilityResourceId);
          return { ...segment, windows, blocked,
            label: (blocked ? "Konflikt · " : "") + segment.item.title,
            shade: blocked ? "bg-red-50 text-red-950 ring-1 ring-inset ring-red-300" : shades[segment.item.type],
          };
        }) })));
    return {rows,intervals:rows.flatMap(r=>r.bookings)};
  },[items]);
  const dated = useMemo(()=>new Intl.DateTimeFormat(locale, {timeZone: timezone, weekday: "short", day:"numeric", month:"numeric", hour:"2-digit", minute:"2-digit", hourCycle:"h23"}),[locale,timezone]);
  // Desktop, mobile and accessible labels share the same times within this render.
  const labels = new Map<number, string>();
  const time = (date: Date) => {
    const instant = date.getTime();
    const cached = labels.get(instant);
    if (cached !== undefined) return cached;
    const label = dayKeyInTimeZone(date, timezone) === dayKey ? clock.format(date) : dated.format(date);
    labels.set(instant, label);
    return label;
  };
  const range = (s: ResourceOccupancySegment) => time(s.startAt) + "–" + time(s.endAt);
  const details = (b: typeof intervals[number]) => b.windows.map(w => time(new Date(w.from))+"–"+time(new Date(w.to))).join(", ");
  const start = Math.floor(Math.min(...intervals.map(s => +s.startAt))/HOUR)*HOUR;
  const end = Math.ceil(Math.max(...intervals.map(s => +s.endAt))/HOUR)*HOUR;
  const span = end-start;
  const {bind,selection,close,hint}=useTimelineActions(actions,span,clock);
  const inspect = (b: ResourceOccupancySegment & {blocked:boolean}) => b.blocked ? review(b.item,b.resource.facilityResourceId) : select(b.item);
  const step = Math.max(1,Math.ceil(span/HOUR/8))*HOUR;
  const ticks = intervals.length ? Array.from({length: Math.ceil(span/step)},(_,i) => start+i*step) : [];
  const percent = (ms: number) => ms/span*100 + "%";
  return <section aria-label="Belegung" className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5">
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <h3 className="text-lg font-bold">Belegung</h3>
      <span className="text-xs text-[var(--text-2)]">Angezeigte Aktivitäten · inkl. Puffer</span>
    </div>
    {intervals.some(b=>actions.editable?.(b.item)) && <p className="mt-1 text-xs leading-5 text-[var(--text-2)]">
      <span className="md:hidden">Seitlich ziehen für die Uhrzeit · Am Griff die Ressource wechseln · Antippen für Alternativen</span>
      <span className="hidden md:inline">Ziehen für Zeit oder Ressource · Anklicken für Alternativen</span>
    </p>}
    <span ref={hint} data-drag-hint hidden className="pointer-events-none fixed left-0 top-0 z-50 w-max max-w-48 truncate rounded-xl bg-[#823808] px-3 py-2 text-sm font-bold tabular-nums text-white shadow-lg" />
    {selection && intervals.some(b=>b===selection.booking || (b.segmentId===selection.booking.segmentId && b.item===selection.booking.item)) &&
      <Alternatives key={selection.booking.segmentId} selection={selection} clock={clock} actions={actions} close={close} inspect={()=>inspect(selection.booking)} />}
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
          {rows.map(row => <div key={row.resourceId} data-lane={row.resourceId} data-name={row.name} data-kind={row.category} className="data-[over]:bg-[#fff1df] data-[over]:ring-1 data-[over]:ring-inset data-[over]:ring-[#b96b36] flex items-center border-t border-[var(--border)]">
            <span className="w-36 shrink-0 break-words py-1 pr-3 text-sm font-semibold" title={row.facilityName}>{row.name}</span>
            <div className="relative flex-1" style={{height: (1+Math.max(...row.bookings.map(b=>b.lane)))*44}}>
              {row.bookings.map(b => <button key={b.segmentId} type="button"
                className={"data-[timeline-booking]:touch-none data-[timeline-booking]:cursor-grab data-[dragging]:ring-2 data-[dragging]:ring-[#a74d14] absolute h-9 truncate rounded-lg px-2 select-none text-xs font-semibold hover:ring-1 focus-visible:z-20 focus-visible:ring-2 " + b.shade}
                style={{top: 3+b.lane*44, left:percent(+b.startAt-start), width:percent(+b.endAt-+b.startAt)}}
                title={row.facilityName+" · "+row.name+" · "+range(b)+" · "+b.label+(b.windows.length ? " · Überschneidung " + details(b) : "")}
                aria-label={(b.blocked ? "Konflikt prüfen · " : "")+row.name+" · "+range(b)+" · "+b.label+(b.windows.length ? " · Überschneidung " + details(b) : "")}
                {...bind(b,row.category==="pitch",false,()=>inspect(b))}>
                  {b.windows.map(({from,to},i) => <span key={i} aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 border-b-4 border-red-700 bg-red-200"
                    style={{left:((from - +b.startAt) / (+b.endAt - +b.startAt) * 100) + "%", width:((to-from) / (+b.endAt - +b.startAt) * 100) + "%"}}/>)}
                  <span className="relative">{b.label}</span>
                </button>)}
            </div>
          </div>)}
        </div>
      </div>
      <div className="mt-2 divide-y divide-[var(--border)] md:hidden">
        {rows.map(row => <div key={row.resourceId} data-lane={row.resourceId} data-name={row.name} data-kind={row.category} className="data-[over]:bg-[#fff1df] data-[over]:ring-1 data-[over]:ring-inset data-[over]:ring-[#b96b36] py-2 text-sm">
          <strong>{row.name}</strong> · {row.facilityName}
          {row.bookings.map(b => <button key={b.segmentId} type="button" {...bind(b,row.category==="pitch",true,()=>inspect(b))}
            className={"group relative mt-1.5 block min-h-12 w-full touch-pan-y select-none rounded-xl px-3 py-2 text-left data-[timeline-booking]:pr-12 data-[dragging]:ring-2 data-[dragging]:ring-[#a74d14] [overflow-wrap:anywhere] "+b.shade}>
            {b.blocked && <span className="sr-only">Konflikt prüfen · {row.name} · </span>}
            <span className="block text-xs font-bold tabular-nums">{range(b)}</span>
            <span className="block text-sm font-medium">{b.label}</span>
            <span data-grip aria-hidden className="absolute inset-y-0 right-0 hidden w-11 touch-none cursor-grab items-center justify-center group-data-[timeline-booking]:flex">
              <GripVertical size={18} className="pointer-events-none opacity-70"/>
            </span>
            {b.windows.length > 0 && <span className="block text-xs font-semibold">Überschneidung {details(b)}</span>}
          </button>)}
        </div>)}
      </div>
    </>}
  </section>;
}
