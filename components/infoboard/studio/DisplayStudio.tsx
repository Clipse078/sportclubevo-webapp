"use client";
import {useState} from "react";
import {artwork,defaultDesign,designs,fromPixels,palettes,picks,validColor,type Design} from "@/lib/infoboard/display-design";

export type ClubBrand={logoUrl?:string|null;primaryColor?:string|null;secondaryColor?:string|null};
export function DisplayStudio({brand,value=defaultDesign,light,onChange}:{
  brand?:ClubBrand;value?:Design;light:boolean;onChange:(value?:Design)=>void;
}){
  const [colors,setColors]=useState(false);
  const [query,setQuery]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [group,setGroup]=useState("Standardfarben");
  const [expanded,setExpanded]=useState(false);
  const [limit,setLimit]=useState(24);
  const ids=expanded?designs.map((_,i)=>i).filter(i=>designs[i].toLowerCase().includes(query.trim().toLowerCase())):picks;
  async function sample(){
    if(!brand?.logoUrl)return;
    setBusy(true);
    try {
      const image=new Image();
      image.crossOrigin="anonymous";
      image.src=brand.logoUrl;
      await image.decode();
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=64;
      const ctx=canvas.getContext("2d");
      if(!ctx)throw Error();
      ctx.drawImage(image,0,0,64,64);
      const pair=fromPixels(ctx.getImageData(0,0,64,64).data);
      if(!pair)throw Error();
      onChange({...value,...pair});
      setMessage("Vorschlag aus dem Logo. Bitte vor dem Speichern prüfen.");
    }catch{setMessage("Keine eindeutigen Logofarben verfügbar. Bisherige Farben bleiben erhalten.");}
    finally{setBusy(false);}
  }
  const button="rounded-xl border border-[var(--border)] p-2 text-xs font-medium hover:bg-[var(--surface-2)] aria-pressed:ring-2 aria-pressed:ring-[var(--sce-primary)] disabled:opacity-50";
  return <fieldset disabled={busy} className="min-w-0 space-y-3 text-xs">
    <legend className="mb-2 font-semibold">Display Studio · {light?"09 Daylight":"01 Midnight"}</legend>
    <div className="flex items-center justify-between gap-2">
      <strong className="text-sm">{designs[value.id]}</strong>
      <span className="flex gap-1" aria-label={"Farben "+value.base+" und "+value.accent}>
        {[value.base,value.accent].map((color,index)=><span key={index} className="h-4 w-4 rounded-full border border-black/10" style={{backgroundColor:color}}/>)}
      </span>
    </div>
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--surface-2)] p-1">
      {["Designs","Farben"].map((name,i)=><button type="button" key={name}
        aria-pressed={colors===(i===1)} onClick={()=>setColors(i===1)}
        className="min-h-10 rounded-lg font-semibold aria-pressed:bg-[var(--surface)] aria-pressed:text-[var(--sce-primary)] aria-pressed:shadow-sm">{name}</button>)}
    </div>
    {colors ? <>
    <div className="grid grid-cols-2 gap-2">
      {["Vereinsfarben","Aus Vereinslogo","Standardfarben","Individuell"].map(name=>
        <button key={name} type="button" className={button} aria-pressed={group===name} onClick={()=>{
          setGroup(name);setMessage("");
          if(name==="Vereinsfarben"){
            if(validColor(brand?.primaryColor))onChange({...value,base:brand.primaryColor,accent:validColor(brand.secondaryColor)?brand.secondaryColor:defaultDesign.accent});
            else setMessage("Keine Vereinsfarbe hinterlegt.");
          }
          if(name==="Aus Vereinslogo"){
            if(brand?.logoUrl)void sample();else setMessage("Kein Vereinslogo hinterlegt.");
          }
        }}>{name}</button>)}
    </div>
    <span role="status">{busy?"Logo wird analysiert …":message}</span>
    {group==="Standardfarben" && <div className="grid grid-cols-2 gap-2 p-1">
      {palettes.map(([name,base,accent],i)=><div key={name} className={i===0||i===12?"col-span-2":""}>
        {(i===0||i===12)&&<p className="mb-1 font-medium">{i===0?"12 ruhige Farben":"24 Vereinskombinationen"}</p>}
        <button className={button+" w-full"} type="button" aria-pressed={base===value.base&&accent===value.accent} onClick={()=>onChange({...value,base,accent})}>
          <span className="mb-1 block h-3 rounded" style={{background:`linear-gradient(105deg,${base} 70%,${accent} 70%)`}}/>{name}
        </button></div>)}
    </div>}
    <div className="flex flex-wrap gap-3">{(["base","accent"] as const).map(k=>
      <label key={k}>{k==="base"?"Basis":"Akzent"} · {value[k]}
        <input className="block h-8 w-full" type="color" disabled={group!=="Individuell"} value={value[k]} onChange={e=>onChange({...value,[k]:e.target.value})}/>
      </label>)}</div>
    </> : <>
    <div className="flex items-center justify-between gap-2"><span className="font-semibold">{expanded?"Alle Designs":"Top 12"}</span>
    <button type="button" className={button} aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?"Top 12":"Weitere Designs · 158"}</button></div>
    {expanded&&<input type="search" aria-label="Design suchen" placeholder="Design oder Sportart" value={query} onChange={e=>{setQuery(e.target.value);setLimit(24)}} className="w-full rounded-lg border bg-transparent p-2"/>}
    <div className="grid grid-cols-1 gap-2 p-1">
      {ids.slice(0,limit).map(id=><button type="button" key={id} className={button+" text-left"} aria-pressed={id===value.id} onClick={()=>onChange({...value,id})}>
        <span className="mb-1.5 block w-full aspect-[6/1] rounded-md border border-black/10" style={{backgroundBlendMode:"normal, screen, multiply, luminosity, normal",background:artwork({...value,id},light)}}/>{designs[id]}
      </button>)}
      {!ids.length&&"Keine Treffer"}
      {ids.length>limit&&<button type="button" className={button+" w-full"} onClick={()=>setLimit(limit+24)}>Mehr anzeigen · {limit} von {ids.length}</button>}
    </div>
    </>}
    <button type="button" className={button} onClick={()=>{onChange();setMessage("");setGroup("Standardfarben");}}>Standard wiederherstellen</button>
  </fieldset>;
}
