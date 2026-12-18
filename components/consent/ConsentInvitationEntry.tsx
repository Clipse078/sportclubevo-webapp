"use client";
import {useEffect,useState} from "react";
import {ConsentPublicFlow} from "./ConsentPublicFlow";
import {ConsentForm} from "./ConsentForm";
import {consentPublicFlowTransport} from "@/lib/consent/public-flow-transport";
import type {ConsentPublicFlowTransport} from "@/lib/consent/public-flow-types";
/** Consume the fragment before any API request. Never put the invitation into a query or browser storage. */
export function ConsentInvitationEntry({tenantId}:{tenantId:string}){
 const [transport,setTransport]=useState<ConsentPublicFlowTransport|null>();
 useEffect(()=>{
  const raw=window.location.hash;
  // Preserve the token in a local closure only. StrictMode must not re-consume an already removed fragment.
  const match=/^#token=([A-Za-z0-9_-]{43})$/.exec(raw);
  if(!match){
   // StrictMode may run again after the first effect removed a valid fragment.
   queueMicrotask(()=>setTransport(current=>current??null));
   return;
  }
  window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search);
  // Bootstrap from the browser URL after hydration; commit through an asynchronous callback.
  // Removing the fragment stays synchronous, before the transport can issue any request.
  queueMicrotask(()=>{
   try{setTransport(consentPublicFlowTransport("/api/public/consent/"+encodeURIComponent(tenantId),match[1]));}catch{setTransport(null);}
  });
 },[tenantId]);
 // The server cannot see a URL fragment. Wait for the browser before reporting an invalid link.
 if(transport===undefined)return <p role="status">Wird geladen…</p>;
 return transport?<ConsentPublicFlow transport={transport}/>:<ConsentForm state="UNAVAILABLE"/>;
}
