"use client";
import {useEffect,useState} from "react";
import {membershipMediaDecision} from "@/app/(admin)/dashboard/mitglieder/media-status";
export function MembershipMediaDecision({personId}:{personId:string}){
 const [result,setResult]=useState<{id:string;label:string|null}|null>(null);
 useEffect(()=>{
  let active=true;
  void membershipMediaDecision(personId).then(label=>{if(active)setResult({id:personId,label});})
   .catch(()=>{if(active)setResult({id:personId,label:"Status nicht verfügbar"});});
  return ()=>{active=false;};
 },[personId]);
 if(result?.id!==personId||!result.label)return null;
 return <section className="rounded-xl border border-[var(--border)] p-4">
  <h3 className="font-semibold">Datenschutzerklärung</h3>
  <p className="mt-1">Bilder und Videos · {result.label}</p>
  <p className="mt-1 text-sm">{result.label==="Zugestimmt"?"Vereinswebsite, soziale Medien und gedruckte Vereinspublikationen. Bitte prüfen Sie vor der Veröffentlichung auch den konkreten Bildkontext.":"Keine Veröffentlichung auf Grundlage dieser Erklärung."}</p>
 </section>;
}
