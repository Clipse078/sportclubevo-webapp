"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { PERSONAL_TASK_CHANGE_CHANNEL } from "@/lib/tasks/notify-personal-task-change";
import { readPersonalTaskRevision } from "@/lib/dashboard/read-personal-task-revision";

const intervalMs=4000;
const errorDelayMs=16000;

/** Approved foreground-only revision check, one request in flight, stops when
 * hidden/offline or unmounted. No timer-triggered full refresh if unchanged. */
export function PersonalTaskRefresh({revision=null}:{revision?:string|null}={}) {
  const router=useRouter();
  const lastRefresh=useRef(0);
  const routerRef=useRef(router);
  routerRef.current=router;

  useEffect(()=>{
    let listener:BroadcastChannel|undefined;
    let signalTimer:ReturnType<typeof setTimeout>|undefined;
    let checkTimer:ReturnType<typeof setTimeout>|undefined;
    let inFlight=false, stopped=false, denied=false;
    const visible=()=>document.visibilityState==="visible"&&navigator.onLine!==false;
    const refresh=(force=false)=>{
      if(stopped||!visible()||(!force&&Date.now()-lastRefresh.current<1000)) return;
      lastRefresh.current=Date.now();
      routerRef.current.refresh();
    };
    function signal(event:MessageEvent){
      if(event.data!=="changed"||!visible()||signalTimer!==undefined)return;
      signalTimer=setTimeout(()=>{signalTimer=undefined;refresh();},150);
    }
    function cancelCheck(){clearTimeout(checkTimer);checkTimer=undefined;}
    function schedule(delay=intervalMs){
      cancelCheck();
      if(!revision||stopped||denied||inFlight||!visible())return;
      checkTimer=setTimeout(()=>{checkTimer=undefined;void check();},delay);
    }
    async function check(){
      if(stopped||denied||inFlight||!visible())return;
      inFlight=true;
      let delay=intervalMs;
      try{
        const result=await readPersonalTaskRevision();
        if(stopped)return;
        if(result.status==="unavailable"){if(visible()){denied=true;refresh(true);}}
        else if(result.status==="retry")delay=errorDelayMs;
        else if(result.status==="ok"&&result.revision!==revision)refresh();
      }catch{delay=errorDelayMs;}
      finally{inFlight=false;schedule(delay);}
    }
    function onAvailability(){if(visible())schedule();else cancelCheck();}
    try{listener=new BroadcastChannel(PERSONAL_TASK_CHANGE_CHANNEL);listener.addEventListener("message",signal);}catch{}
    document.addEventListener("visibilitychange",onAvailability);
    window.addEventListener("online",onAvailability);
    window.addEventListener("offline",onAvailability);
    schedule();
    return ()=>{
      stopped=true;clearTimeout(signalTimer);cancelCheck();listener?.close();
      document.removeEventListener("visibilitychange",onAvailability);
      window.removeEventListener("online",onAvailability);
      window.removeEventListener("offline",onAvailability);
    };
  },[revision]);
  return null;
}
