"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { stockQr, parseStockCode } from "./stock-identification";
type Match={id:string;label:string};
type Detector={detect(source:HTMLVideoElement):Promise<{rawValue:string}[]>};
type DetectorConstructor=new(options:{formats:string[]})=>Detector;
const button="fca-button-secondary min-h-11";
export function StockScanner({lookup,cameraEnabled}:{lookup:(code:string)=>Promise<Match|null>;cameraEnabled:boolean}){
  const [code,setCode]=useState(""),[camera,setCamera]=useState(false),[busy,setBusy]=useState(false),[match,setMatch]=useState<Match|null>(null),[error,setError]=useState("");
  const video=useRef<HTMLVideoElement>(null),generation=useRef(0),lookupRef=useRef(lookup);
  useEffect(()=>{lookupRef.current=lookup;},[lookup]);
  useEffect(()=>()=>{generation.current++;},[]);
  async function find(raw:string){
    const token=++generation.current;setCamera(false);setMatch(null);setError("");setCode(raw);setBusy(true);
    try{
      const result=parseStockCode(raw)?await lookupRef.current(raw):null;
      if(token!==generation.current)return;
      if(result)setMatch(result);else setError("Kein eindeutiger aktiver Artikel gefunden.");
    }catch{if(token===generation.current)setError("Suche nicht verfügbar. Bitte erneut versuchen.");}
    finally{if(token===generation.current)setBusy(false);}
  }
  const findRef=useRef(find);
  useEffect(()=>{findRef.current=find;});
  useEffect(()=>{
    if(!camera)return;
    let closed=false,stream:MediaStream|undefined,timer:ReturnType<typeof setTimeout>|undefined;
    const stop=()=>{closed=true;if(timer)clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());};
    async function start(){
      try{
        if(!navigator.mediaDevices?.getUserMedia)throw Error("camera");
        stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
        if(closed){stop();return;}
        const element=video.current;if(!element){stop();return;}
        element.muted=true;element.srcObject=stream;await element.play();
        const {decodeStockQr}=await import("./stock-qr-decoder");
        if(closed)return;
        const Barcode=(window as unknown as {BarcodeDetector?:DetectorConstructor}).BarcodeDetector;
        let detector:Detector|undefined;
        try{if(Barcode)detector=new Barcode({formats:["qr_code","ean_13","ean_8","code_128","code_39","upc_a","upc_e"]});}catch{/* QR fallback */}
        const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
        if(!ctx)throw Error("canvas");
        async function tick(){
          if(closed||!element||!ctx)return;
          let value:string|undefined;
          try{
            if(element.videoWidth&&element.videoHeight){
              if(detector){try{value=(await detector.detect(element))[0]?.rawValue;}catch{detector=undefined;}}
              if(!value){
                const scale=Math.min(1,640/element.videoWidth);canvas.width=Math.max(1,Math.round(element.videoWidth*scale));canvas.height=Math.max(1,Math.round(element.videoHeight*scale));
                ctx.drawImage(element,0,0,canvas.width,canvas.height);
                value=decodeStockQr(ctx.getImageData(0,0,canvas.width,canvas.height));
              }
            }
          }catch{if(!closed){stop();setError("Kamerabild nicht lesbar. Code manuell eingeben.");setCamera(false);}return;}
          if(closed)return;
          if(value){stop();void findRef.current(value);return;}
          timer=setTimeout(()=>void tick(),220);
        }
        if(!closed)void tick();
      }catch{stop();if(!closedBeforeFailure()){setError("Kamera nicht verfügbar. Code manuell eingeben.");setCamera(false);}}
    }
    // A rejected permission request after closing must not update the UI.
    let disposed=false;function closedBeforeFailure(){return disposed;}
    void start();
    return()=>{disposed=true;stop();};
  },[camera]);
  function openCamera(){
    if(camera){setCamera(false);return;}
    // Client navigation retains the previous document policy. Load the material
    // document directly, then require a new explicit click to start the camera.
    const policy=(document as Document&{permissionsPolicy?:{allowsFeature(name:string):boolean};featurePolicy?:{allowsFeature(name:string):boolean}}).permissionsPolicy??(document as Document&{featurePolicy?:{allowsFeature(name:string):boolean}}).featurePolicy;
    if(policy&&!policy.allowsFeature("camera")){window.location.reload();return;}
    setError("");setCamera(true);
  }
  function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();void find(code);}
  return <section aria-label="Artikel scannen" className="min-w-0 space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
    <h2 className="font-semibold">Artikel scannen</h2>
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <label className="grid min-w-0 flex-1 gap-1">QR- / Barcode<input value={code} onChange={e=>{generation.current++;setBusy(false);setMatch(null);setCode(e.target.value);}} maxLength={150} required className="min-h-11 min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3"/></label>
      <button disabled={busy} className={button}>Artikel suchen</button>
      {cameraEnabled&&<button type="button" className={button} onClick={openCamera}>{camera?"Kamera schliessen":"Kamera öffnen"}</button>}
    </form>
    {camera&&<video ref={video} muted playsInline className="max-h-72 w-full rounded-xl bg-black" aria-label="Kameravorschau"/>}
    {busy&&<p role="status">Artikel wird gesucht …</p>}{error&&<p role="alert">{error}</p>}
    {match&&<div className="flex flex-wrap items-center justify-between gap-2"><strong>{match.label}</strong><a className={button} href={"/vereinsleitung/material?item="+encodeURIComponent(match.id)+"#bestand-aendern"}>Inventur öffnen</a></div>}
  </section>;
}
export function StockQrLabel({id,barcode}:{id:string;barcode?:string}){
  const [error,setError]=useState(false),[busy,setBusy]=useState(false);
  async function download(){
    setError(false);setBusy(true);
    try{
      const qr=await import("qrcode");
      const url=await qr.toDataURL(stockQr(id),{width:360,margin:3,errorCorrectionLevel:"M"});
      const a=document.createElement("a");a.href=url;a.download="SCE-Artikel-"+id+".png";a.click();
    }catch{setError(true);}finally{setBusy(false);}
  }
  return <div className="flex flex-wrap items-center gap-2">{barcode&&<span>Barcode: {barcode}</span>}<button type="button" className={button} disabled={busy} onClick={()=>void download()}>QR-Etikett herunterladen</button>{error&&<p role="alert">Etikett konnte nicht erstellt werden.</p>}</div>;
}
