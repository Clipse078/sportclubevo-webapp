"use client";

import { useMemo, useState, type ReactNode } from "react";
import AllocationTimeline from "./AllocationTimeline";
import { ChevronDown, CircleCheck, CircleAlert } from "lucide-react";
import { listOperationalRowStatus } from "@/lib/planning-hub/list-operational";
import { ClubCrest } from "@/components/sporting-activity/ClubCrest";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import { formatListOperationalDayHeading } from "@/lib/planning-hub/list-operational";
import type { WeekplannerItem, WeekplannerResourceRef, WeekplannerWeek } from "@/lib/weekplanner/types";

export type AllocationField = "pitch" | "dressing" | "home-room" | "away-room";

type Props = {
  week: WeekplannerWeek;
  selectedDay?: string | null;
  locale: string;
  timezone: string;
  tenantClubName: string | null;
  tenantLogoUrl: string | null;
  canEdit: (item: WeekplannerItem) => boolean;
  onEdit: (item: WeekplannerItem, kind: AllocationField) => void;
  onConflict: (item: WeekplannerItem) => void;
  children: ReactNode;
};

const labels = { MATCH: "Spiel", TRAINING: "Training", TOURNAMENT: "Turnier", VERANSTALTUNG: "Veranstaltung" };

function resources(refs: WeekplannerResourceRef[]) {
  return refs.length ? refs.map(ref => ref.name || ref.code).join(", ") : "–";
}

function roomText(item: WeekplannerItem) {
  if (item.type === "TOURNAMENT" && item.participantAllocations.length) {
    return item.participantAllocations.filter(p => p.dressingRoomAllocations.length).length+" von "+item.participantAllocations.length+" zugeteilt";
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
    <div><strong>{item.type === "MATCH" ? item.homeSide.displayName + " – " + item.awaySide.displayName : item.title}</strong><div className="text-xs text-[var(--text-2)]">{labels[item.type]}</div></div>
  </div>;
}

export default function DailyAllocationBoard({ week, selectedDay, locale, timezone, tenantClubName, tenantLogoUrl, canEdit, onEdit, onConflict, children }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const day = week.days.find(d => d.dayKey === (selectedDay === undefined ? selected : selectedDay));
  const clock = useMemo(() => new Intl.DateTimeFormat(locale, { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), [locale, timezone]);
  const grid = "grid grid-cols-2 items-center gap-x-3 gap-y-2 px-3 py-3 sm:px-5 lg:grid-cols-[7.5rem_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_7rem]";
  const heading = new Intl.DateTimeFormat(locale, {weekday:"long", day:"numeric", month:"long",year:"numeric",timeZone:"UTC"});
  return <>
    {selectedDay === undefined && <div role="group" aria-label="Tagesplanung und Wochenliste" className="flex flex-wrap gap-1">
      <button className="min-h-11 px-2" type="button" onClick={()=>setSelected(null)}>Woche</button>
      {week.days.map(d => <button className="min-h-11 px-2" key={d.dayKey} aria-pressed={day===d} type="button" onClick={()=>setSelected(d.dayKey)}>{formatListOperationalDayHeading(d.dayKey, locale, timezone)}</button>)}
    </div>}
    {!day ? children : <>
      <section data-testid="daily-allocation-board" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 text-sm shadow-sm sm:p-3">
        <h3 aria-live="polite" className="px-3 pb-3 pt-1 text-lg font-bold tracking-tight sm:text-xl">{heading.format(new Date(day.dayKey+"T12:00:00Z"))}</h3>
        {!day.items.length ? <p className="px-3 pb-3">Keine passenden Aktivitäten an diesem Tag.</p> : <>
          <div className={grid+" hidden rounded-lg bg-[var(--surface-2)] text-xs font-semibold lg:grid"}>
            <span>Zeit</span><span>Aktivität</span><span>Spielfeld / Halle</span><span>Garderobe</span><span>Status</span>
          </div>
          <div className="divide-y divide-[var(--border)]">
          {day.items.map(item => {
            const status = listOperationalRowStatus(item);
            const editable = canEdit(item);
            const field = (kind: AllocationField, value: ReactNode, missing: boolean) => {
              const side = kind === "home-room" ? "Heim" : kind === "away-room" ? "Gast" : null;
              const label = side ? side + "kabine" : kind === "pitch" ? "Spielfeld / Halle" : "Garderobe";
              const display = <>
                {side && <span className="hidden shrink-0 text-xs font-semibold lg:inline">{side}</span>}
                <span className="min-w-0 max-[360px]:text-xs">{missing && value==="–" && editable ? "+ Zuteilen" : value}</span>
              </>;
              return <div className={item.type === "MATCH" && kind === "pitch" ? "min-w-0 col-span-2 lg:col-span-1" : "min-w-0"}>
                <div className="mb-1 text-xs text-[var(--text-2)] lg:hidden">{label}</div>
                {editable ? <button type="button" onClick={()=>onEdit(item,kind)}
                  aria-label={label+" zuteilen · "+item.title+(value==="–" ? "" : " · "+value)}
                  className={"flex min-h-11 w-full items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-left font-medium focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] lg:min-h-9 "+(missing ? "border-dashed border-amber-600 text-amber-900" : "border-[var(--border)] hover:bg-[var(--surface-2)]")}>
                  {display}<ChevronDown size={15} className="shrink-0" aria-hidden/>
                </button> : <div className="flex gap-2 items-baseline">{display}</div>}
              </div>;
            };
            return <article key={item.id} id={"allocation-"+item.id} tabIndex={-1} className={grid+" scroll-mt-28 rounded-lg [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"}>
              <strong className="tabular-nums">{item.type === "VERANSTALTUNG" && item.allDay ? "Ganztägig" : item.type === "MATCH" && item.kickoffKnown === false ? "Zeit offen" : clock.format(new Date(item.startAt)) + "–" + clock.format(new Date(item.endAt))}</strong>
              <div className="col-span-2 lg:col-span-1"><Activity item={item} tenantClubName={tenantClubName} tenantLogoUrl={tenantLogoUrl} /></div>
              {field("pitch", resources(item.pitchAllocations), !item.pitchAllocations.length)}
              {item.type === "MATCH" ? (
                <div className="col-span-2 min-w-0 grid grid-cols-2 gap-2 lg:col-span-1 lg:grid-cols-1 lg:gap-1">
                  {field("home-room", resources(item.dressingRoomAllocations), !item.dressingRoomAllocations.length)}
                  {field("away-room", resources(item.awayDressingRoomAllocations), !item.awayDressingRoomAllocations.length)}
                </div>
              ) : field("dressing", roomText(item), item.type==="TRAINING" && !item.dressingRoomAllocations.length)}
              <div className="col-start-2 row-start-1 justify-self-end lg:col-auto lg:row-auto lg:justify-self-start">
                {status==="conflict" ? <button type="button" className="min-h-11 font-semibold text-red-800" onClick={()=>onConflict(item)}>Konflikt prüfen</button> :
                <span className={"inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold "+(status==="ready" ? "bg-teal-50 text-teal-900" : "bg-amber-50 text-amber-900")}>
                  {status==="ready" ? <CircleCheck size={15} aria-hidden/> : <CircleAlert size={15} aria-hidden/>}
                  {status==="ready" ? "Bereit" : status==="open" ? "Prüfen" : "Offen"}
                </span>}
              </div>
              {item.type==="TOURNAMENT" && item.participantAllocations.length>0 && <details className="col-span-full">
                <summary className="cursor-pointer py-2">Garderoben pro Team</summary>
                {item.participantAllocations.map(p=><div key={p.participantId}>{p.participantLabel} · {resources(p.dressingRoomAllocations)}</div>)}
              </details>}
            </article>;
          })}
          </div>
        </>}
      </section>
      {day.items.length>0 && <AllocationTimeline items={day.items} clock={clock} dayKey={day.dayKey} timezone={timezone} locale={locale} select={item=>{
        const row=document.getElementById("allocation-"+item.id);
        row?.focus({preventScroll:true});
        row?.scrollIntoView({block:"center"});
      }}/>}
    </>}
  </>;
}
