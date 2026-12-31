"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { useFacilityAvailability } from "@/hooks/use-facility-availability";
import type { PlanningHubFacilityGroups } from "@/lib/planning-hub/fetch-facility-groups-client";
import type { ResourceOccupancySegment } from "@/lib/planning-hub/scheduler/resource-segments";
import type { ResourceSwap } from "./InitialResourcePicker";
import type { WeekplannerItem } from "@/lib/weekplanner/types";

export type Actions = {
  catalog?: PlanningHubFacilityGroups | null;
  editable?: (item: WeekplannerItem) => boolean;
  movable?: (item: WeekplannerItem) => boolean;
  edit?: (item: WeekplannerItem, field: ResourceSwap["field"], swap?: ResourceSwap) => void;
  shift?: (item: WeekplannerItem, offset: number) => void;
};
type Booking = ResourceOccupancySegment & {blocked:boolean};
type Selection = {booking:Booking; pitch:boolean; target?:string};
type Drag = {id:number; x:number; y:number; width:number; mobile:boolean; grip:boolean; moved:boolean; button:HTMLButtonElement; scroll?:HTMLElement};

export function snappedMinutes(distance:number,width:number,span:number) {
  if (width <= 0) return 0;
  const steps = Math.round(Math.abs(distance) / width * span / 900000);
  return Math.sign(distance) * Math.min(8,steps) * 15;
}

export function useTimelineActions(actions:Actions,span:number,clock:Intl.DateTimeFormat) {
  const active = useRef<Drag|null>(null);
  const suppress = useRef(false);
  const [selection,show] = useState<Selection>();
  // Drag feedback is transient. Avoid reconciling every booking on pointermove.
  const hint = useRef<HTMLSpanElement>(null);
  const frame = useRef<number | undefined>(undefined);
  const marked = useRef<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const mark = useCallback((row:HTMLElement|null) => {
    if(marked.current===row)return;
    marked.current?.removeAttribute("data-over");
    marked.current=row;
    row?.setAttribute("data-over","true");
  }, []);
  const cancel = useCallback(() => {
    if(frame.current!==undefined)cancelAnimationFrame(frame.current);
    frame.current=undefined;
    active.current?.button.removeAttribute("data-dragging");
    active.current=null;
    mark(null);
    if(hint.current)hint.current.hidden=true;
  }, [mark]);
  const close = useCallback(() => {
    show(undefined);
    trigger.current?.focus({preventScroll:true});
    trigger.current=null;
  }, []);
  useEffect(()=>{
    function escape(e:KeyboardEvent) {
      if(e.key==="Escape"){cancel();if(trigger.current)close()}
    }
    window.addEventListener("keydown",escape);
    window.addEventListener("blur",cancel);
    return ()=>{cancel();window.removeEventListener("keydown",escape);window.removeEventListener("blur",cancel)};
  },[cancel, close]);
  function bind(booking:Booking,pitch:boolean,inspect:()=>void) {
    const {item,resource} = booking;
    if(!actions.editable?.(item))return {onClick:inspect};
    const canShift=actions.movable?.(item);
    const replaceable=item.type==="TRAINING" || item.type==="MATCH" || (item.type==="TOURNAMENT" && pitch);
    if(!replaceable&&!canShift)return {onClick:inspect};
    function destination(e:{clientX:number;clientY:number},d:Drag){
      const row=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-lane]");
      if(!row||!d.button.closest("section")?.contains(row))return;
      if(row.dataset.lane!==resource.facilityResourceId){
        if(!replaceable||row.dataset.kind!==(pitch?"pitch":"dressing"))return;
        return {row,target:row.dataset.lane,label:row.dataset.name+" · prüfen"};
      }
      if(!canShift)return;
      const offset=snappedMinutes(e.clientX-d.x,d.width,d.mobile?14400000:span);
      if(!offset)return;
      return {row,offset,label:clock.format(+item.startAt+offset*60000)+"–"+clock.format(+item.endAt+offset*60000)};
    }
    return {
      "data-timeline-booking":booking.segmentId,
      onClick(e:React.MouseEvent<HTMLButtonElement>){
        if(suppress.current&&e.detail)return;
        trigger.current=e.currentTarget;
        if(replaceable)show({booking,pitch});
        else actions.shift?.(item,0);
      },
      onPointerDown(e:PointerEvent<HTMLButtonElement>){
        if(!e.isPrimary||e.button!==0)return;
        suppress.current=false;
        const grip=!!(e.target as Element).closest("[data-grip]");
        const button=e.currentTarget;
        let scroll=button.parentElement;
        while(scroll && !/^(auto|scroll)$/.test(getComputedStyle(scroll).overflowY))scroll=scroll.parentElement;
        active.current={id:e.pointerId,x:e.clientX,y:e.clientY,width:button.parentElement!.clientWidth,
          mobile:window.matchMedia?.("(width < 48rem)").matches ?? window.innerWidth < 768,
          button,grip,moved:false,scroll:scroll??undefined};
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove(e:PointerEvent<HTMLButtonElement>){
        const d=active.current;
        if(!d||d.id!==e.pointerId||(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<6))return;
        if(d.mobile && !d.grip && !d.moved && Math.abs(e.clientY-d.y)>Math.abs(e.clientX-d.x))return;
        if(!d.moved)d.button.setAttribute("data-dragging","true");
        suppress.current=d.moved=true;
        const {clientX,clientY}=e;
        if(frame.current!==undefined)cancelAnimationFrame(frame.current);
        function paint() {
          frame.current=undefined;
          if(!d || active.current!==d || !hint.current)return;
          if(!d.button.isConnected){cancel();return}
          const drop=destination({clientX,clientY},d);
          mark(drop?.row??null);
          const node=hint.current;
          const message=drop?.label??(canShift?"Zeit wählen":"Ressource wählen");
          if(node.textContent!==message)node.textContent=message;
          node.hidden=false;
          const x=Math.max(104,Math.min(innerWidth-104,clientX));
          const y=clientY<125?clientY+32:clientY-72;
          node.style.transform="translate3d("+x+"px,"+y+"px,0) translateX(-50%)";
          if(!d.grip)return;
          const bounds=d.scroll?.getBoundingClientRect();
          const top=Math.max(bounds?.top??0,56);
          const bottom=Math.min(bounds?.bottom??innerHeight,innerHeight-(d.mobile?60:0));
          const step=clientY<top+36?-7:clientY>bottom-36?7:0;
          if(step) {
            const scroller=d.scroll??document.scrollingElement;
            if(!scroller)return;
            const before=scroller.scrollTop;
            scroller.scrollTop+=step;
            if(before!==scroller.scrollTop)frame.current=requestAnimationFrame(paint);
          }
        }
        frame.current=requestAnimationFrame(paint);
      },
      onPointerUp(e:PointerEvent<HTMLButtonElement>){
        const d=active.current;
        if(!d||d.id!==e.pointerId)return;
        cancel();
        if(!d.moved)return;
        const drop=destination(e,d);
        if(drop?.target){trigger.current=d.button;show({booking,pitch,target:drop.target})}
        else if(drop?.offset){show(undefined);actions.shift?.(item,drop.offset)}
      },
      onPointerCancel:cancel,onLostPointerCapture:cancel,
    };
  }
  return {bind,selection,close,hint};
}

export function rankResources(groups:PlanningHubFacilityGroups,selection:Selection,
    status:ReadonlyMap<string,{status:string}>) {
  const {booking:{item,resource},pitch,target}=selection;
  const taken=new Set((pitch?item.pitchAllocations:[...item.dressingRoomAllocations,
    ...(item.type==="MATCH"?item.awayDressingRoomAllocations:[])]).map(x=>x.facilityResourceId));
  return groups[pitch?"PITCH_HALL":"DRESSING_ROOM"].flatMap(g=>g.resources)
    .filter(r=>!taken.has(r.id)&&status.get(r.id)?.status==="FREE"&&
      (!pitch||!resource.resourceType||resource.resourceType==="OTHER"||resource.resourceType===r.type))
    .sort((a,b)=> Number(b.id===target)-Number(a.id===target)||
      Number(b.facilityId===resource.facilityId)-Number(a.facilityId===resource.facilityId)||
      a.name.localeCompare(b.name,"de",{numeric:true})).slice(0,3);
}

export function Alternatives({selection,actions,close,clock,inspect}:{
  selection:Selection;actions:Actions;close:()=>void;clock:Intl.DateTimeFormat;inspect:()=>void
}) {
  const {booking,pitch,target}=selection;
  const {item,resource}=booking;
  const panel=useRef<HTMLDivElement>(null);
  useEffect(()=>{panel.current?.focus({preventScroll:true});panel.current?.scrollIntoView({block:"nearest"})},[selection]);
  const result=useFacilityAvailability({
    enabled:true,startAt:booking.startAt.toISOString(),endAt:booking.endAt.toISOString(),
    ...(item.type==="TRAINING"?{excludeTrainingSessionId:item.trainingSessionId}:{excludeEventId:item.eventId}),
  });
  const availability=pitch?result.pitchAvailability:result.dressingRoomAvailability;
  const list=actions.catalog?rankResources(actions.catalog,selection,availability):[];
  const match=item.type==="MATCH";
  const field=pitch?"pitch":!match?"dressing":item.awayDressingRoomAllocations.some(r=>r.facilityResourceId===resource.facilityResourceId)?"away-room":"home-room";
  const first=list[0]?.id===target;
  const button="min-h-11 rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-left hover:border-[var(--sce-primary)]";
  return <div ref={panel} tabIndex={-1} role="region" aria-label="Belegung ändern" className="mt-3 rounded-xl bg-[#faf6ef] p-3 text-sm outline-none">
    <div className="flex items-center justify-between gap-2">
      <strong>{resource.name} · {clock.format(booking.startAt)}–{clock.format(booking.endAt)}</strong>
      <button type="button" className="min-h-11 px-1" onClick={close}>Schliessen</button>
    </div>
    <p className="mb-2 break-words">{item.title}</p>
    <p role="status" className="mb-2 font-semibold">{result.isLoading?"Verfügbarkeit wird geprüft …":
      !availability.size?"Verfügbarkeit unbekannt":target&&!first?"Wunschbelegung nicht verfügbar":
      !list.length?"Keine passende Alternative frei":first?"Gewünschte Zuteilung verfügbar":"Freie Alternativen"}</p>
    <div className="flex flex-wrap gap-2">
      {list.map(r=><button type="button" key={r.id} className={button+" max-w-full break-words"}
        onClick={()=>{actions.edit?.(item,field,{field,startAt:booking.startAt.toISOString(),endAt:booking.endAt.toISOString(),resourceId:r.id,from:match?resource.code:resource.facilityResourceId,to:match?r.code:r.id});close()}}>
        <strong>{r.name}</strong><span className="block text-xs">{r.facilityName} · {r.id===target?"Auswahl prüfen":"Zuteilung prüfen"}</span>
      </button>)}
      {actions.movable?.(item)&&<button type="button" className={button} onClick={()=>{actions.shift?.(item,0);close()}}>Zeit ändern</button>}
      <button type="button" className={button} onClick={()=>{inspect();close()}}>{booking.blocked?"Konflikt prüfen":"Zur Aktivität"}</button>
    </div>
  </div>
}
