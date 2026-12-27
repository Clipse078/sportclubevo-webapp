import "server-only";
import {prisma} from "@/lib/db/prisma";
import {isMissingSponsorVisibilityColumn} from "../sponsor-channel-schema";
import {serializeBillingContract} from "./recurrence";
import type {Deal} from "./periods";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { canReviewSponsorInvoiceHandoff } from "@/lib/finance/invoicing/sponsor-handoff-access";

export async function readDeals(tenantId:string,sponsorId?:string):Promise<Deal[]|null>{
  return loadDeals(tenantId,sponsorId,false);
}
export async function readFinanceDeals(ctx:FinanceAuthContext):Promise<Deal[]|null>{
  if(!canReviewSponsorInvoiceHandoff(ctx)) return [];
  return loadDeals(ctx.tenantId,undefined,true);
}
export async function pendingSponsorInvoiceCount(ctx:FinanceAuthContext):Promise<number|null>{
  if(!canReviewSponsorInvoiceHandoff(ctx)) return 0;
  return prisma.clubInvoiceRequest.count({
    where:{tenantId:ctx.tenantId,state:"REQUESTED",invoiceId:null,
      engagement:{tenantId:ctx.tenantId,sponsor:{tenantId:ctx.tenantId}}},
  }).catch(()=>null);
}

export async function available(){
 const [r]=await prisma.$queryRaw<{ok:boolean}[]>`SELECT to_regclass('public."SponsorEngagement"') IS NOT NULL AND to_regclass('public."ClubInvoiceRequest"') IS NOT NULL AS ok`;
 return r.ok;
}
export const publicEvents={reviewStage:"PUBLISHED" as const,websiteVisible:true,type:{in:["TOURNAMENT" as const,"OTHER" as const]},status:{in:["SCHEDULED" as const,"LIVE" as const,"COMPLETED" as const]}};
async function loadDeals(tenantId:string,sponsorId:string|undefined,finance:boolean):Promise<Deal[]|null>{
 if(!await available()) return null;
 const rows=await prisma.sponsorEngagement.findMany({
   where:{tenantId,sponsorId,sponsor:{tenantId},...(finance?{requests:{some:{tenantId}}}:{})},
   orderBy:{firstOn:"desc"},
   select:{id:true,title:true,amountMinor:true,annual:true,automatic:true,firstOn:true,endOn:true,contractId:true,sponsorId:true,contract:{select:{status:true,startDate:true,endDate:true}},
    costCenter:true,benefit:true,display:true,eventId:true,sponsor:{select:{name:true,status:true}},
    event:{select:{type:true,tenantId:true,title:true,reviewStage:true,websiteVisible:true}},
    requests:{where:{tenantId},select:{id:true,period:true,state:true,workflowVersion:true,note:true,
     invoice:{select:{number:true,status:true,dueOn:true,sentAt:true,amountMinor:true}}}}}
 });
 return rows.map(({event,...row})=>({...row,contract:serializeBillingContract(row.contract),event:event?.tenantId===tenantId&&event.websiteVisible&&event.reviewStage==="PUBLISHED"?{title:event.title,type:event.type}:null}));
}
export async function eventChoices(tenantId:string){
 const rows=await prisma.event.findMany({where:{tenantId,...publicEvents},select:{id:true,title:true,startAt:true},orderBy:{startAt:"desc"},take:200});
 return rows.map(e=>({id:e.id,title:e.title+" · "+e.startAt.toLocaleDateString("de-CH",{timeZone:"Europe/Zurich"})}));
}
export async function displayPartners(tenantId:string,eventIds:string[],day:string){
 if(!await available()) return [];
 const legacy = { engagements: { some: {
   tenantId, display:true, firstOn:{lte:day}, endOn:{gte:day}, OR:[
     {eventId:null},
     {eventId:{in:eventIds},event:{tenantId,...publicEvents,infoboardVisible:true}}
   ]
 } } };
 const where = {tenantId,status:"ACTIVE" as const};
 const select = {name:true} as const;
 const orderBy = [{name:"asc" as const},{id:"asc" as const}];
 try {
   return await prisma.sponsorOrganisation.findMany({where:{...where,OR:[{infoboardVisible:true},{infoboardVisible:null,...legacy}]},select,orderBy});
 } catch (error) {
   if (!isMissingSponsorVisibilityColumn(error,"infoboardVisible")) throw error;
   // Until the column exists, only the previously authorised event and date
   // scoped engagements may appear. Do not enable any new sponsor.
   return prisma.sponsorOrganisation.findMany({where:{...where,...legacy},select,orderBy});
 }
}

/** Public-safe projection for the website consumer. It never includes contacts,
 * billing data, notes, contract amounts or invoices. The separate club site
 * must consume this tenant-scoped projection before website publishing is live. */
export async function websitePartners(tenantId:string){
 try {
   return await prisma.sponsorOrganisation.findMany({where:{tenantId,status:"ACTIVE",websiteVisible:true},select:{name:true,logoUrl:true,websiteUrl:true,labels:true},orderBy:[{name:"asc"},{id:"asc"}]});
 } catch (error) {
   if (!isMissingSponsorVisibilityColumn(error,"websiteVisible")) throw error;
   // No stored approval exists before the schema is present; fail closed.
   return [];
 }
}
