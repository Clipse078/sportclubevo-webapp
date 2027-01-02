"use client";

import { useEffect, type RefObject } from "react";

/** Warm code, never data, as the user approaches a planner. Observe only
 * after document load so editor chunks cannot compete with the first paint. */
export function useFundingEditorProximity(section:RefObject<HTMLElement|null>,enabled:boolean,warm:()=>void){
  useEffect(()=>{
    if(!enabled||typeof IntersectionObserver==="undefined")return;
    let observer:IntersectionObserver|undefined;
    let warmed=false;
    const start=()=>{
      const target=section.current;if(!target)return;
      observer=new IntersectionObserver(entries=>{
        if(warmed||!entries.some(entry=>entry.isIntersecting))return;
        warmed=true;observer?.disconnect();warm();
      },{rootMargin:"160px"});
      observer.observe(target);
    };
    if(document.readyState==="complete")start();
    else window.addEventListener("load",start,{once:true});
    return ()=>{window.removeEventListener("load",start);observer?.disconnect();};
  },[section,enabled,warm]);
}
