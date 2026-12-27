"use server";
import {randomUUID,createHash} from "node:crypto";
import {z} from "zod";
import {Prisma} from "@prisma/client";
import {auth} from "@/auth";
import {prisma} from "@/lib/db/prisma";
import {writeAuditRecord} from "@/lib/audit/audit-record";
import {requireSponsorApiManage} from "@/lib/sponsoring/sponsor-api-access";
import {invoiceContext} from "@/lib/finance/invoicing/access";
import {invoiceAppearance} from "@/lib/finance/invoicing/appearance";
import {contacts,issue} from "@/lib/finance/invoicing/service";
import {today,rappen,termsSchema,debtorSchema,issuerSchema,type Snapshot} from "@/lib/finance/invoicing/model";
import {periods} from "./periods";
import {recurringBillingEligibility,serializeBillingContract,canRequestRecurringPeriod} from "./recurrence";
import {publicEvents} from "./read";
import {notifyInvoiceWorkflow} from "./notifications";
import {renderClubInvoice} from "@/lib/finance/invoicing/pdf";
import {makeInvoicePreviewToken, verifyInvoicePreviewToken, type PreviewBinding} from "./preview-token";
import { canReviewSponsorInvoiceHandoff, canIssueSponsorInvoiceHandoff } from "@/lib/finance/invoicing/sponsor-handoff-access";
import { requireFreshSponsorInvoiceAccess } from "@/lib/finance/invoicing/sponsor-handoff-authority";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";

const id=z.string().min(1).max(128);
const text=z.string().trim().min(1);
const reviewFields=z.object({id,dueOn:z.string().date(),rate:termsSchema.shape.rate,
 street:text.max(38),houseNumber:z.string().trim().max(8),postalCode:text.max(10),city:text.max(30),countryCode:z.string().regex(/^[A-Z]{2}$/),email:z.string().trim().email().max(254).or(z.literal(""))});
// A rendered profile only narrows an authenticated request. Legacy callers
// without a profile still require the existing live management permission.
const profile=z.object({actorUserId:id,tenantId:id,sponsorId:id}).strict().optional();
const input=z.discriminatedUnion("action",[
 z.object({action:z.literal("add"),profile,sponsorId:id,title:text.max(70),amount:z.string().transform(rappen).pipe(z.number().positive()),
 firstOn:z.string().date(),contractId:id.nullable(),annual:z.boolean(),automatic:z.boolean(),eventId:id.nullable(),costCenter:text.max(50),
 reviewedPeriods:z.array(z.string().date()).min(2).max(11).optional(),
 reviewedDueCount:z.number().int().min(0).max(11).optional(),
 benefit:z.string().trim().max(180)}),
 z.object({action:z.literal("request"),profile,sponsorId:id.optional(),items:z.array(z.object({
   id,period:z.string().date(),sponsorId:id,amountMinor:z.number().int(),
   contractId:id.nullable(),eventId:id.nullable(),questionId:id.nullable(),questionVersion:z.number().int().nullable(),
 })).min(1).max(100),note:z.string().trim().max(300)}),
 z.object({action:z.literal("review"),id,workflowVersion:z.number().int().nonnegative(),state:z.enum(["QUESTION","REJECTED"]),note:text.max(300)}),
 reviewFields.extend({action:z.literal("issue"),previewToken:z.string().min(1).max(90)})
]);
export async function changeDeal(raw:unknown){
 const parsed=input.safeParse(raw);
 if(!parsed.success) return {error:"Bitte prüfe alle Felder und Beträge."};
 const d=parsed.data;
 const session=await auth();
 if(!session?.user?.id||session.user.isImpersonating) return {error:"Kein Zugriff."};
 const actorUserId=session.user.id;
 try {
 if(d.action==="add"||d.action==="request"){
   const access=await requireSponsorApiManage();
   if(!access.ok||access.ctx.tenantId!==session.user.activeTenantId) return {error:"Keine Berechtigung."};
   const {tenantId}=access.ctx;
   if(d.profile){
     const user=access.ctx.session?.user;
     if(d.profile.tenantId!==tenantId||d.profile.sponsorId!==d.sponsorId||d.profile.actorUserId!==actorUserId||
        (session.user.effectiveUserId&&session.user.effectiveUserId!==actorUserId)||
        user?.id!==actorUserId||user.activeTenantId!==tenantId||user.isImpersonating||
        (user.effectiveUserId&&user.effectiveUserId!==actorUserId)){
       return {error:"Konto, Verein oder Sponsor hat sich geändert. Bitte das Profil neu laden."};
     }
   }
   const audit={actorUserId,tenantId,moduleKey:"sponsoring"};
   if(d.action==="add"){
     if(!d.contractId&&!d.eventId)return {error:"Bitte einen Vertrag oder Anlass auswählen."};
     if(d.annual&&!d.contractId)return {error:"Jährliche Abrechnung benötigt einen laufenden Vertrag."};
     if(d.automatic&&!d.annual)return {error:"Automatische Anforderung benötigt eine jährliche Abrechnung."};
     if(d.firstOn<"2000-01-01")return {error:"Erste Rechnungsanforderung prüfen."};
     return await prisma.$transaction(async tx=>{
       await tx.$queryRaw`SELECT id FROM "SponsorOrganisation" WHERE id=${d.sponsorId} AND "tenantId"=${tenantId} FOR SHARE`;
       if(!await tx.sponsorOrganisation.findFirst({where:{tenantId,id:d.sponsorId,status:"ACTIVE"},select:{id:true}})) return {error:"Sponsor nicht aktiv."};
       if(d.eventId&&!await tx.event.findFirst({where:{tenantId,id:d.eventId,...publicEvents},select:{id:true}})) return {error:"Anlass nicht verfügbar."};
       // Serialize with contract edits. Never accept an end date from a client.
       if(d.contractId)await tx.$queryRaw`SELECT id FROM "SponsorContract" WHERE id=${d.contractId} AND "tenantId"=${tenantId} AND "sponsorOrganisationId"=${d.sponsorId} FOR SHARE`;
       const contract=d.contractId?await tx.sponsorContract.findFirst({where:{id:d.contractId,tenantId,sponsorOrganisationId:d.sponsorId},select:{status:true,startDate:true,endDate:true}}):null;
       if(d.contractId&&!contract)return {error:"Vertrag nicht verfügbar."};
       // Event-only and open-ended one-off engagements have exactly one period.
       const endOn=contract?.endDate?.toISOString().slice(0,10)??d.firstOn;
       if(endOn<d.firstOn||Number(endOn.slice(0,4))-Number(d.firstOn.slice(0,4))>10)return {error:"Erste Rechnungsanforderung und Vertragsende prüfen (max. zehn Kalenderjahre Differenz)."};
       if(d.annual){
         const day=today();
         const eligibility=recurringBillingEligibility(serializeBillingContract(contract),d.firstOn,day);
         if(!eligibility.allowed)return {error:eligibility.reason};
         // Old clients have no preview. When shown, require the exact schedule
         // under the same contract lock. Never use client dates to create it.
         if(d.reviewedPeriods!==undefined||d.reviewedDueCount!==undefined){
           const dates=periods({firstOn:d.firstOn,endOn,annual:true});
           const reviewed=d.reviewedPeriods;
           if(!reviewed||dates.length!==reviewed.length||dates.some((date,i)=>date!==reviewed[i])||
               dates.filter(date=>date<=day).length!==d.reviewedDueCount){
             return {error:"Die Fälligkeiten haben sich geändert. Bitte neu laden und die Abrechnung prüfen."};
           }
         }
       }
       const row=await tx.sponsorEngagement.create({data:{id:randomUUID(),tenantId,createdBy:actorUserId,sponsorId:d.sponsorId,title:d.title,
       amountMinor:d.amount,firstOn:d.firstOn,endOn,contractId:d.contractId,annual:d.annual,automatic:d.annual&&d.automatic,eventId:d.eventId,benefit:d.benefit,display:false,costCenter:d.costCenter}});
       await writeAuditRecord(tx,{...audit,entityType:"SponsorEngagement",entityId:row.id,action:"engagement.created"});
       return {error:""};
     });
   }else{
     if(new Set(d.items.map(item=>JSON.stringify([item.id,item.period]))).size!==d.items.length)
       return {error:"Bitte jede Position nur einmal auswählen."};
     await prisma.$transaction(async tx=>{
       // Lock contracts first, matching the contract-update lock order.
       await tx.$queryRaw`SELECT id FROM "SponsorContract" WHERE "tenantId"=${tenantId} AND id IN (SELECT "contractId" FROM "SponsorEngagement" WHERE "tenantId"=${tenantId} AND id IN (${Prisma.join([...new Set(d.items.map(x=>x.id))])})) ORDER BY id FOR SHARE`;
       await tx.$queryRaw`SELECT id FROM "SponsorEngagement" WHERE "tenantId"=${tenantId} AND id IN (${Prisma.join([...new Set(d.items.map(x=>x.id))])}) ORDER BY id FOR UPDATE`;
       const deals=await tx.sponsorEngagement.findMany({where:{tenantId,...(d.sponsorId?{sponsorId:d.sponsorId}:{}),id:{in:d.items.map(x=>x.id)},sponsor:{tenantId,status:"ACTIVE"}},include:{contract:{select:{status:true,startDate:true,endDate:true}}}});
       const lookup=new Map(deals.map(x=>[x.id,x]));
       // Client values are a stale-selection guard only. The locked rows remain authoritative.
       const day=today();
       const checked=d.items.map(item=>{
         const deal=lookup.get(item.id);
         if(!deal||item.period>day||deal.sponsorId!==item.sponsorId||
            (d.sponsorId&&deal.sponsorId!==d.sponsorId)||deal.amountMinor!==item.amountMinor||
            deal.contractId!==item.contractId||deal.eventId!==item.eventId)throw Error();
         return {item,deal};
       });
       const events:{id:string;workflowVersion:number}[]=[];
       for(const {item,deal} of checked){
         const key={tenantId,engagementId:item.id,period:item.period};
         const existing=await tx.clubInvoiceRequest.findUnique({where:{tenantId_engagementId_period:key}});
         if((existing?.id??null)!==item.questionId||(existing?.workflowVersion??null)!==item.questionVersion||
            (existing&&(existing.state!=="QUESTION"||existing.invoiceId!==null)))throw Error();
         if(existing?.state!=="QUESTION"&&(!periods(deal).includes(item.period)||!canRequestRecurringPeriod({...deal,contract:serializeBillingContract(deal.contract)},item.period))) throw Error();
         const row=existing?await tx.clubInvoiceRequest.update({where:{id:existing.id,tenantId,state:"QUESTION",invoiceId:null,workflowVersion:existing.workflowVersion},data:{state:"REQUESTED",note:d.note,requestedBy:actorUserId,workflowVersion:{increment:1}}}):
           await tx.clubInvoiceRequest.create({data:{id:randomUUID(),...key,requestedBy:actorUserId,note:d.note}});
         await writeAuditRecord(tx,{...audit,entityType:"ClubInvoiceRequest",entityId:row.id,action:"invoice.requested",metadataJson:{workflowVersion:row.workflowVersion}});
         events.push({id:row.id,workflowVersion:row.workflowVersion});
       }
       await notifyInvoiceWorkflow(tx,tenantId,"request",events);
     },{timeout:30000});
   }
 }else{
   const {ctx,tenant}=await invoiceContext();
   const tenantId=ctx.tenantId;
   if(tenantId!==session.user.activeTenantId||actorUserId!==ctx.userId) return {error:"Verein prüfen."};
   if(!(d.action==="review"?canReviewSponsorInvoiceHandoff:canIssueSponsorInvoiceHandoff)(ctx))return {error:"Keine Berechtigung."};
   if(d.action==="review"){
     await prisma.$transaction(async tx=>{
       await requireFreshSponsorInvoiceAccess(tx,ctx,tenant.key,"review");
       const row=await tx.clubInvoiceRequest.update({where:{id:d.id,tenantId,state:"REQUESTED",invoiceId:null,workflowVersion:d.workflowVersion,engagement:{tenantId,sponsor:{tenantId}}},data:{state:d.state,note:d.note,workflowVersion:{increment:1}},include:{engagement:{select:{sponsorId:true}}}});
       if(d.state==="QUESTION")await notifyInvoiceWorkflow(tx,tenantId,"question",[{id:row.id,workflowVersion:row.workflowVersion,requestedBy:row.requestedBy,sponsorId:row.engagement.sponsorId}]);
       await writeAuditRecord(tx,{actorUserId,tenantId,moduleKey:"finance",entityType:"ClubInvoiceRequest",entityId:d.id,action:"invoice."+d.state,metadataJson:{workflowVersion:row.workflowVersion}});
     });
   }else{
     const prepared=await prepareInvoice(ctx,tenant,d);
     if(!verifyInvoicePreviewToken(prepared.binding,d.previewToken,previewSecret())) return {error:"Vorschau abgelaufen oder Angaben geändert. Bitte erneut prüfen."};
     await issue(prisma,ctx,{issuer:prepared.snapshot.issuer,terms:prepared.snapshot.terms,debtors:[prepared.snapshot.debtor]},prepared.appearance,undefined,{id:d.id,version:prepared.binding.workflowVersion,tenantKey:tenant.key});
   }
 }
 return {error:""};
 }catch{
   return {error:"Aktion nicht abgeschlossen. Bitte aktualisieren und Angaben, Dubletten und Berechtigungen prüfen."};
 }
}

function previewSecret(){return process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "";}
async function prepareInvoice(ctx:FinanceAuthContext,tenant:Parameters<typeof invoiceAppearance>[0],d:z.infer<typeof reviewFields>){
 if(!canIssueSponsorInvoiceHandoff(ctx))throw new Error("Kein Zugriff.");
 const {tenantId,userId}=ctx;
 const row=await prisma.clubInvoiceRequest.findFirstOrThrow({where:{tenantId,id:d.id,state:"REQUESTED",invoiceId:null,engagement:{tenantId,sponsor:{tenantId,status:"ACTIVE"}}},include:{engagement:true}});
 const key="sponsor:"+row.engagement.sponsorId;
 const [profile,people,appearance]=await Promise.all([prisma.clubInvoiceProfile.findUnique({where:{tenantId}}),contacts(prisma,ctx,[key]),invoiceAppearance(tenant)]);
 const recipient=people.find(p=>p.key===key);
 if(!recipient||!profile)throw new Error("Debitor, Sponsoring-Leserecht und Rechnungsprofil prüfen.");
 if(appearance.unavailable)throw new Error("Vereinslogo nicht verfügbar.");
 const day=today();
 const snapshot:Snapshot={
   issuer:issuerSchema.parse(profile.issuer),
   terms:termsSchema.parse({title:row.engagement.title,service:row.period,batch:"SP-"+row.id,amountMinor:row.engagement.amountMinor,dueOn:d.dueOn,rate:d.rate}),
   debtor:debtorSchema.parse({...recipient,street:d.street,houseNumber:d.houseNumber,city:d.city,postalCode:d.postalCode,countryCode:d.countryCode,email:d.email}),
 };
 if(snapshot.terms.dueOn<day||snapshot.terms.rate!=="none"&&!snapshot.issuer.vatId)throw new Error("Fälligkeit und MWST-Nummer prüfen.");
 const sourceFingerprint=createHash("sha256").update(JSON.stringify({recipient,appearance})).digest("hex");
 const binding:PreviewBinding={tenantId,userId,requestId:row.id,workflowVersion:row.workflowVersion,day,sourceFingerprint,snapshot};
 return {snapshot,binding,appearance};
}
// Read-only preview: recheck Finance rights, request state and recipient eligibility.
// This never reserves an invoice number, saves a ledger entry, or sends anything.
export async function previewDealInvoice(raw:unknown):Promise<{error:string;token?:string;pdfBase64?:string;amountMinor?:number;name?:string}>{
 const parsed=reviewFields.safeParse(raw);
 if(!parsed.success)return {error:"Bitte prüfe Adresse, E-Mail, Fälligkeit und MWST."};
 try{
   const session=await auth();
   if(!session?.user?.id||session.user.isImpersonating)return {error:"Kein Zugriff."};
   const {ctx,tenant}=await invoiceContext();
   if(ctx.tenantId!==session.user.activeTenantId||ctx.userId!==session.user.id)return {error:"Verein prüfen."};
   const prepared=await prepareInvoice(ctx,tenant,parsed.data);
   const pdf=await renderClubInvoice(prepared.snapshot,ctx.tenantId,randomUUID(),prepared.binding.day.slice(0,4)+"-000000",prepared.binding.day,prepared.appearance,{preview:true});
   const latest=await invoiceContext();
   if(latest.ctx.tenantId!==ctx.tenantId||latest.tenant.key!==tenant.key||latest.ctx.userId!==ctx.userId||!canIssueSponsorInvoiceHandoff(latest.ctx))return {error:"Keine Berechtigung."};
   return {error:"",token:makeInvoicePreviewToken(prepared.binding,previewSecret()),pdfBase64:Buffer.from(pdf.pdf).toString("base64"),amountMinor:prepared.snapshot.terms.amountMinor,name:prepared.snapshot.debtor.name};
 }catch{
   return {error:"Vorschau nicht möglich. Bitte Rechnungsprofil, Rechte, Empfängeradresse und QR-Daten prüfen."};
 }
}
