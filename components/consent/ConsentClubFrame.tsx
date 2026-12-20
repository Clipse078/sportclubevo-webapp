import {headers} from "next/headers";
import Image from "next/image";
import type {CSSProperties,ReactNode} from "react";
import {prisma} from "@/lib/db/prisma";
import {parseConsentRuntimeJson} from "@/lib/consent/live-runtime-policy";
import s from "./ConsentForm.module.css";

async function clubForHost(tenantId?:string){
 const host=(await headers()).get("host")?.toLowerCase();
 if(!host)return null;
 try{
  const targets=parseConsentRuntimeJson(process.env.SCE_CONSENT_LIVE_TENANTS??"{}");
  const matches=Object.keys(targets).filter(id=>targets[id]?.origin==="https://"+host);
  if(matches.length!==1||(tenantId!==undefined&&tenantId!==matches[0]))return null;
  return await prisma.tenant.findFirst({where:{id:matches[0],status:"ACTIVE"},select:{name:true,logoUrl:true,primaryColor:true,secondaryColor:true}});
 }catch{return null;}
}
export async function ConsentClubFrame({children,tenantId}:{children:ReactNode;tenantId?:string}){
 const club=await clubForHost(tenantId);
 const name=club?.name||"SportClubEvo";
 const crest=club?.logoUrl&&/^\/(?!\/)[a-zA-Z0-9_./-]+$/.test(club.logoUrl)?club.logoUrl:null;
 const color=(v:string|null|undefined,f:string)=>v&&/^#[a-f0-9]{6}$/i.test(v)?v:f;
 return <div className={s.clubFrame} data-branded={!!club} style={{"--club":color(club?.primaryColor,"#174a82"),"--stripe":color(club?.secondaryColor,"#49b7c4")} as CSSProperties}>
  <header className={s.mast}>
   <svg className={s.pitch} aria-hidden="true" viewBox="0 0 420 260" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="10" y="10" width="400" height="240" rx="2"/><path d="M210 10v240M10 58h70v144H10M410 58h-70v144h70M10 96h25v68H10M410 96h-25v68h25"/>
    <circle cx="210" cy="130" r="43"/><circle cx="210" cy="130" r="3" fill="currentColor"/>
   </svg>
   <div className={s.brandRow}>
    <div className={s.crest}>{crest?<Image unoptimized priority src={crest} width={100} height={100} alt=""/>:name.split(/\s+/).slice(0,2).map(w=>w[0]).join("")}</div>
    <div><span>Mitglieder · Datenschutz</span><strong>{name}</strong></div>
   </div>
  </header>
  <div className={s.bodyWrap}>{children}</div>
 </div>;
}
