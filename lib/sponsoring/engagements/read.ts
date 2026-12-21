import "server-only";
import {prisma} from "@/lib/db/prisma";
import {today} from "@/lib/finance/invoicing/model";
import type {Deal} from "./periods";

export async function available(){
 const [r]=await prisma.$queryRaw<{ok:boolean}[]>`SELECT to_regclass('public."SponsorEngagement"') IS NOT NULL AND to_regclass('public."ClubInvoiceRequest"') IS NOT NULL AS ok`;
 return r.ok;
}
export const publicEvents={reviewStage:"PUBLISHED" as const,websiteVisible:true,type:{in:["TOURNAMENT" as const,"OTHER" as const]},status:{in:["SCHEDULED" as const,"LIVE" as const,"COMPLETED" as const]}};
export async function readDeals(tenantId:string,sponsorId?:string,finance=false):Promise<Deal[]|null>{
 if(!await available()) return null;
 const rows=await prisma.sponsorEngagement.findMany({
   where:{tenantId,sponsorId,sponsor:{tenantId},...(finance?{requests:{some:{tenantId}}}:{})},
   orderBy:{firstOn:"desc"},
   select:{id:true,title:true,amountMinor:true,annual:true,automatic:true,firstOn:true,endOn:true,sponsorId:true,
    costCenter:true,benefit:true,display:true,eventId:true,sponsor:{select:{name:true,status:true}},
    event:{select:{type:true,tenantId:true,title:true,reviewStage:true,websiteVisible:true}},
    requests:{where:{tenantId},select:{id:true,period:true,state:true,note:true,
     invoice:{select:{number:true,status:true,dueOn:true,sentAt:true,amountMinor:true}}}}}
 });
 return rows.map(({event,...row})=>({...row,event:event?.tenantId===tenantId&&event.websiteVisible&&event.reviewStage==="PUBLISHED"?{title:event.title,type:event.type}:null}));
}
export async function eventChoices(tenantId:string){
 const rows=await prisma.event.findMany({where:{tenantId,...publicEvents},select:{id:true,title:true,startAt:true},orderBy:{startAt:"desc"},take:200});
 return rows.map(e=>({id:e.id,title:e.title+" · "+e.startAt.toLocaleDateString("de-CH",{timeZone:"Europe/Zurich"})}));
}
export async function displayPartners(tenantId:string,eventIds:string[],day:string){
 if(!await available()) return [];
 const approved=await prisma.sponsorOrganisation.findMany({where:{tenantId,status:"ACTIVE",engagements:{some:{
   tenantId,display:true,firstOn:{lte:day},endOn:{gte:day},OR:[
     {eventId:null},
     {eventId:{in:eventIds},event:{tenantId,...publicEvents,infoboardVisible:true}}
   ]
 }}},select:{id:true,name:true,engagements:{where:{tenantId,display:true,firstOn:{lte:day},endOn:{gte:day},OR:[{eventId:null},{eventId:{in:eventIds},event:{tenantId,...publicEvents,infoboardVisible:true}}]},select:{id:true}}},orderBy:[{name:"asc"},{id:"asc"}]});
 const {current,installed}=await import("../studio/data");
 const edition=await installed()?await current(tenantId,"board"):null;
 if(!edition)return approved.map(({name})=>({name}));
 return edition.items.flatMap(x=>{
 const p=approved.find(a=>a.id===x.id);
 return p&&(!x.deal||p.engagements.some(e=>e.id===x.deal))&&(!x.from||x.from<=day)&&(!x.to||day<=x.to)?[{name:p.name}]:[];
 });
}
