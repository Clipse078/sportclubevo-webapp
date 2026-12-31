"use client";
import {reviewerLabels} from "../reviewer-labels";
import {useEffect,useId,useRef,useState} from "react";

type Option={id:string;name:string};
const selectHint="Bitte eine Person aus der Liste auswählen.";
export function PersonPicker({lookup,staff=false,onChoice,initialChoice,fieldName,fieldLabel}:{lookup:(term:string)=>Promise<Option[]>;staff?:boolean;onChoice?:(id:string)=>void;initialChoice?:Option;fieldName?:string;fieldLabel?:string}){
  const [term,setTerm]=useState("");
  const [results,setResults]=useState<Option[]>([]);
  const [status,setStatus]=useState("");
  const [choice,setChoice]=useState<Option|null>(initialChoice??null);
  const [active,highlight]=useState(-1);
  const input=useRef<HTMLInputElement>(null);
  const change=useRef<HTMLButtonElement>(null);
  const focusOnChange=useRef(false);
  const list=useId();
  const label=fieldLabel??(staff?"Verantwortung ändern":"Person suchen");
  const name=fieldName??(staff?"responsible":"holder");
  useEffect(()=>{
    if(term.trim().length<2||choice)return;
    let ignore=false;
    const timer=setTimeout(async()=>{
      try{
        const options=await lookup(term);
        if(ignore)return;
        // Use the same private person label in the menu and confirmation.
        // Keep the opaque holder key intact for validation on the server.
        const labels=reviewerLabels(options.map(r=>({id:r.id.replace(/^person:/,""),name:r.name})),"Person");
        setResults(options.map((option,i)=>({id:option.id,name:labels[i].name})));
        setStatus(options.length>=15?"Erste 15 Treffer · Suche bei Bedarf verfeinern":
          options.length?selectHint:"Keine Treffer");
      }catch{if(!ignore)setStatus("Suche fehlgeschlagen. Bitte erneut versuchen.")}
    },350);
    return ()=>{ignore=true;clearTimeout(timer)};
  },[term,choice,lookup]);
  useEffect(()=>{
    if(!focusOnChange.current)return;
    focusOnChange.current=false;
    (choice?change.current:input.current)?.focus();
  },[choice]);
  useEffect(()=>{
    if(active>=0)document.getElementById(list+"-"+active)?.scrollIntoView({block:"nearest"});
  },[active,list]);
  function update(value:string){
    input.current?.setCustomValidity(value?selectHint:"");
    setTerm(value);setResults([]);highlight(-1);
    setStatus(value.trim().length>=2?"Suche …":value?"Mindestens 2 Zeichen eingeben.":"");
  }
  function select(option:Option|null){
    focusOnChange.current=true;
    update("");
    setChoice(option);
    onChoice?.(option?.id??"");
  }
  if(choice)return <div className="flex min-w-0 flex-wrap items-center gap-2">
    <input type="hidden" name={name} value={choice.id}/>
    <span className="[overflow-wrap:anywhere]">{choice.name}</span>
    <button ref={change} type="button" className="min-h-11 underline" onClick={()=>select(null)}>Ändern</button>
  </div>;
  return <div className="min-w-0">
    <label>{label}
      <input ref={input} className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border bg-[var(--surface)] px-3"
        autoComplete="off" placeholder="Mindestens 2 Zeichen" maxLength={60} value={term} required={!staff}
        role="combobox" aria-autocomplete="list" aria-controls={list} aria-expanded={results.length>0}
        aria-activedescendant={active>=0?list+"-"+active:undefined} aria-describedby={list+"-status"}
        onChange={e=>update(e.target.value)}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return;
          if(e.key==="Escape"&&term){e.preventDefault();e.stopPropagation();update("");return}
          if(e.key==="Enter"){
            e.preventDefault();
            if(active>=0&&results[active])select(results[active]);
            else input.current?.reportValidity();
            return;
          }
          if(!results.length||!["ArrowDown","ArrowUp"].includes(e.key))return;
          e.preventDefault();
          highlight(e.key==="ArrowDown"?(active+1)%results.length:active<=0?results.length-1:active-1);
        }}/>
    </label>
    <small role="status" id={list+"-status"}>{status}</small>
    <div id={list} role="listbox" aria-label={label} hidden={!results.length} className="max-h-60 overflow-y-auto">
      {results.map((r,i)=><button id={list+"-"+i} type="button" role="option" aria-selected={active===i}
        tabIndex={-1} key={r.id} onClick={()=>select(r)}
        className="block min-h-11 w-full border-b px-2 text-left [overflow-wrap:anywhere] hover:bg-[var(--surface-2)] aria-selected:bg-[var(--surface-3)]">
        {r.name}
      </button>)}
    </div>
    {staff&&<button type="button" className="min-h-11 underline" onClick={()=>select({id:"",name:"Nicht zugewiesen"})}>Zuweisung entfernen</button>}
  </div>;
}

