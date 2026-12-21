"use server";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {auth} from "@/auth";
import {prisma} from "@/lib/db/prisma";
import {writeAuditRecord} from "@/lib/audit/audit-record";
import {requireSponsorApiManage} from "@/lib/sponsoring/sponsor-api-access";
import {invoiceContext} from "@/lib/finance/invoicing/access";
import {invoiceAppearance} from "@/lib/finance/invoicing/appearance";
import {contacts,issue} from "@/lib/finance/invoicing/service";
import {today,rappen,termsSchema} from "@/lib/finance/invoicing/model";
import {periods} from "./periods";
import {publicEvents} from "./read";

const id=z.string().min(1).max(128);
const text=z.string().trim().min(1);
const input=z.discriminatedUnion("action",[
 z.object({action:z.literal("display"),id,display:z.boolean()}),
 z.object({action:z.literal("add"),sponsorId:id,title:text.max(70),amount:z.string().transform(rappen).pipe(z.number().positive()),
 firstOn:z.string().date(),endOn:z.string().date(),annual:z.boolean(),automatic:z.boolean(),eventId:id.nullable(),costCenter:text.max(50),
 benefit:z.string().trim().max(180),display:z.boolean()}),
 z.object({action:z.literal("request"),items:z.array(z.object({id,period:z.string().date()})).min(1).max(100),note:z.string().trim().max(300)}),
 z.object({action:z.literal("review"),id,state:z.enum(["QUESTION","REJECTED"]),note:text.max(300)}),
 z.object({action:z.literal("issue"),id,dueOn:z.string().date(),rate:termsSchema.shape.rate,
 street:text.max(38),houseNumber:z.string().trim().max(8),postalCode:text.max(10),city:text.max(30),countryCode:z.string().length(2),email:z.string().email().or(z.literal(""))})
]);
export async function changeDeal(raw:unknown){
 const parsed=input.safeParse(raw);
 if(!parsed.success) return {error:"Bitte prüfe alle Felder und Beträge."};
 const d=parsed.data;
 const session=await auth();
 if(!session?.user?.id||session.user.isImpersonating) return {error:"Kein Zugriff."};
 const actorUserId=session.user.id;
 try {
 if(d.action==="display"||d.action==="add"||d.action==="request"){
   const access=await requireSponsorApiManage();
   if(!access.ok||access.ctx.tenantId!==session.user.activeTenantId) return {error:"Keine Berechtigung."};
   const {tenantId}=access.ctx;
   const audit={actorUserId,tenantId,moduleKey:"sponsoring"};
   if(d.action==="display"){
     await prisma.$transaction(async tx=>{
       await tx.sponsorEngagement.update({where:{id:d.id,tenantId,sponsor:{tenantId}},data:{display:d.display}});
       await writeAuditRecord(tx,{...audit,entityType:"SponsorEngagement",entityId:d.id,action:d.display?"display.approved":"display.revoked"});
     });
   }else if(d.action==="add"){
     if(d.endOn<d.firstOn||Number(d.endOn.slice(0,4))-Number(d.firstOn.slice(0,4))>10||d.firstOn<"2000-01-01") return {error:"Zeitraum prüfen (max. zehn Kalenderjahre Differenz)."};
     if(!await prisma.sponsorOrganisation.findFirst({where:{tenantId,id:d.sponsorId,status:"ACTIVE"},select:{id:true}})) return {error:"Sponsor nicht aktiv."};
     if(d.eventId&&!await prisma.event.findFirst({where:{tenantId,id:d.eventId,...publicEvents},select:{id:true}})) return {error:"Anlass nicht verfügbar."};
     await prisma.$transaction(async tx=>{
       const row=await tx.sponsorEngagement.create({data:{id:randomUUID(),tenantId,createdBy:actorUserId,sponsorId:d.sponsorId,title:d.title,
       amountMinor:d.amount,firstOn:d.firstOn,endOn:d.endOn,annual:d.annual,automatic:d.annual&&d.automatic,eventId:d.eventId,benefit:d.benefit,display:d.display,costCenter:d.costCenter}});
       await writeAuditRecord(tx,{...audit,entityType:"SponsorEngagement",entityId:row.id,action:"engagement.created"});
     });
   }else{
     await prisma.$transaction(async tx=>{
       const deals=await tx.sponsorEngagement.findMany({where:{tenantId,id:{in:d.items.map(x=>x.id)},sponsor:{tenantId,status:"ACTIVE"}}});
       const lookup=new Map(deals.map(x=>[x.id,x]));
       for(const item of d.items){
         const deal=lookup.get(item.id);
         if(!deal||!periods(deal).includes(item.period)||item.period>today()) throw Error();
         const key={tenantId,engagementId:item.id,period:item.period};
         const existing=await tx.clubInvoiceRequest.findUnique({where:{tenantId_engagementId_period:key}});
         const row=existing?await tx.clubInvoiceRequest.update({where:{id:existing.id,tenantId,state:"QUESTION"},data:{state:"REQUESTED",note:d.note,requestedBy:actorUserId}}):
           await tx.clubInvoiceRequest.create({data:{id:randomUUID(),...key,requestedBy:actorUserId,note:d.note}});
         await writeAuditRecord(tx,{...audit,entityType:"ClubInvoiceRequest",entityId:row.id,action:"invoice.requested",metadataJson:{note:d.note}});
       }
     },{timeout:30000});
   }
 }else{
   const {ctx,tenant}=await invoiceContext();
   const tenantId=ctx.tenantId;
   if(tenantId!==session.user.activeTenantId||actorUserId!==ctx.userId) return {error:"Verein prüfen."};
   if(d.action==="review"){
     await prisma.$transaction(async tx=>{
       await tx.clubInvoiceRequest.update({where:{id:d.id,tenantId,state:"REQUESTED"},data:{state:d.state,note:d.note}});
       await writeAuditRecord(tx,{actorUserId,tenantId,moduleKey:"finance",entityType:"ClubInvoiceRequest",entityId:d.id,action:"invoice."+d.state,metadataJson:{note:d.note}});
     });
   }else{
     const row=await prisma.clubInvoiceRequest.findFirstOrThrow({where:{tenantId,id:d.id,state:"REQUESTED",engagement:{tenantId,sponsor:{tenantId,status:"ACTIVE"}}},include:{engagement:true}});
     const key="sponsor:"+row.engagement.sponsorId;
     const [profile,people,appearance]=await Promise.all([prisma.clubInvoiceProfile.findUnique({where:{tenantId}}),contacts(prisma,ctx,[key]),invoiceAppearance(tenant)]);
     const recipient=people.find(p=>p.key===key);
     if(!recipient||!profile) return {error:"Debitor, Sponsoring-Leserecht und Rechnungsprofil prüfen."};
     const terms={title:row.engagement.title,service:row.period,batch:"SP-"+row.id,amountMinor:row.engagement.amountMinor,dueOn:d.dueOn,rate:d.rate};
     await issue(prisma,ctx,{issuer:profile.issuer,terms,debtors:[{...recipient,street:d.street,houseNumber:d.houseNumber,city:d.city,postalCode:d.postalCode,countryCode:d.countryCode,email:d.email}]},appearance,undefined,row.id);
   }
 }
 return {error:""};
 }catch{
   return {error:"Aktion nicht abgeschlossen. Bitte aktualisieren und Angaben, Dubletten und Berechtigungen prüfen."};
 }
}
