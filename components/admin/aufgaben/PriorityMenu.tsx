"use client";
import {useId,useRef} from "react";
import type {TaskPriority} from "@prisma/client";
import {Check,ChevronDown} from "lucide-react";
import {TaskPriorityIconLabel,taskPriorityVisual} from "./TaskPriorityPresentation";

export default function PriorityMenu({value,onChange,compact=false,disabled,label="",className}:{
 value:TaskPriority;onChange:(next:TaskPriority)=>void;compact?:boolean;disabled?:boolean;label?:string;className?:string;
}){
 const id=useId();
 const panel=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const name=["Priorität",taskPriorityVisual(value).label,label].filter(Boolean).join(" · ");
 return <>
  <button ref={trigger} type="button" aria-label={name} title={name} disabled={disabled}
   popoverTarget={id} aria-controls={id}
   className={compact?"inline-flex size-10 items-center justify-center rounded-lg hover:bg-slate-100 focus-visible:ring-2":(className??"fca-input w-full")+" flex min-h-11 items-center justify-between gap-2"}
   onClick={event=>{
    event.stopPropagation();
    const box=event.currentTarget.getBoundingClientRect();
    const el=panel.current;
    if(!el)return;
    const below=window.innerHeight-box.bottom;
    const up=below<210&&box.top>below;
    Object.assign(el.style,{left:Math.max(8,Math.min(box.left,innerWidth-208))+"px",
     top:up?"auto":box.bottom+4+"px",bottom:up?innerHeight-box.top+4+"px":"auto",
     maxHeight:Math.max(60,(up?box.top:below)-12)+"px"});
   }}>
   <TaskPriorityIconLabel priority={value} showLabel={!compact} iconClassName="size-5"/>
   {!compact&&<ChevronDown size={16} aria-hidden/>}
  </button>
  <div id={id} ref={panel} popover="auto" role="group" aria-label="Priorität auswählen"
   className="fixed inset-auto m-0 w-[200px] max-w-[95vw] overflow-auto rounded-xl border border-[var(--border)] bg-white p-1 shadow-lg"
   onToggle={e=>{if(e.currentTarget.matches(":popover-open"))e.currentTarget.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({preventScroll:true})}}
   onKeyDown={e=>{
    const items=Array.from(e.currentTarget.querySelectorAll("button"));
    const i=items.indexOf(document.activeElement as HTMLButtonElement);
    const next=({ArrowDown:(i+1)%4,ArrowUp:(i+3)%4,Home:0,End:3} as Record<string,number>)[e.key];
    if(typeof next==="number"){e.preventDefault();items[next]?.focus()}
   }}>
   {(["LOW","NORMAL","HIGH","URGENT"] as const).map(p=>
    <button type="button" key={p} disabled={disabled} aria-pressed={value===p}
     className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 hover:bg-slate-100 aria-pressed:bg-slate-50"
     onClick={e=>{e.stopPropagation();panel.current?.hidePopover();trigger.current?.focus({preventScroll:true});if(p!==value)onChange(p)}}>
     <TaskPriorityIconLabel priority={p} iconClassName="size-5"/>
     {p===value&&<Check size={16} aria-hidden/>}
    </button>)}
  </div>
 </>;
}
