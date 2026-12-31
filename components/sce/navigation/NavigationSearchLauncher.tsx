"use client";
import {useCallback,useEffect,useRef,useState,type ComponentType} from "react";
import {flushSync} from "react-dom";
import {AlertCircle,LoaderCircle,Search} from "lucide-react";
import type {NavigationSearchProps} from "./NavigationSearch";

/** Keep the universally visible search trigger cheap. The search catalogue,
 * record parsing and dialog code join the route only on a deliberate action. */
export function NavigationSearchLauncher(props:Omit<NavigationSearchProps,"initialOpen">){
  const {beforeOpen,underlayOpen}=props;
  const [Loaded,setLoaded]=useState<ComponentType<NavigationSearchProps>|null>(null);
  const [loading,setLoading]=useState(false),[error,setError]=useState(false);
  const pending=useRef(false),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false};},[]);
  const request=useCallback(()=>{
    if(pending.current||Loaded)return;
    pending.current=true;setLoading(true);setError(false);
    // Finish releasing the underlying navigation before loading a modal.
    const dismiss=typeof underlayOpen==="function"?underlayOpen():underlayOpen!==false;
    if(dismiss)flushSync(()=>beforeOpen());
    else beforeOpen();
    void import("./NavigationSearch").then(({NavigationSearch})=>{
      if(mounted.current)setLoaded(()=>NavigationSearch);
    }).catch(()=>{
      if(mounted.current){setError(true);setLoading(false);}
      pending.current=false;
    });
  },[Loaded,beforeOpen,underlayOpen]);
  useEffect(()=>{
    if(Loaded)return;
    function shortcut(e:KeyboardEvent){
      if(e.defaultPrevented||e.isComposing||e.repeat||e.altKey||e.shiftKey||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=="k")return;
      if(document.querySelector('dialog[open], [aria-modal="true"]')||
        (e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable],[role="textbox"]')))return;
      e.preventDefault();request();
    }
    window.addEventListener("keydown",shortcut);
    return()=>window.removeEventListener("keydown",shortcut);
  },[Loaded,request]);
  if(Loaded)return <Loaded {...props} initialOpen/>;
  return <>
    <button type="button" aria-label="Verein durchsuchen" aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k"
      aria-busy={loading} onClick={request} title={error?"Suche konnte nicht geladen werden. Bitte erneut versuchen.":undefined}
      className="inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-full text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline-2 min-[1840px]:h-10 min-[1840px]:w-64 min-[1840px]:justify-start min-[1840px]:rounded-xl min-[1840px]:border min-[1840px]:border-[var(--border)] min-[1840px]:px-3">
      {loading?<LoaderCircle size={19} aria-hidden className="animate-spin motion-reduce:animate-none"/>:error?<AlertCircle size={19} aria-hidden className="text-[var(--sce-danger)]"/>:<Search size={19} aria-hidden/>}<span className="hidden flex-1 truncate text-left text-sm min-[1840px]:block">{loading?"Suche wird geladen …":error?"Suche erneut versuchen":"Verein durchsuchen …"}</span><kbd className="hidden text-xs min-[1840px]:block">Ctrl K</kbd>
    </button>
    {(loading||error)&&<span role="status" className="sr-only">{loading?"Suche wird geladen …":"Suche konnte nicht geladen werden. Bitte erneut versuchen."}</span>}
  </>;
}
