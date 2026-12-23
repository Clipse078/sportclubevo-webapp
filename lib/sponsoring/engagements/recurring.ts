import {randomUUID} from "node:crypto";
import {prisma} from "@/lib/db/prisma";
import {today} from "@/lib/finance/invoicing/model";
import {available} from "./read";
import {periods} from "./periods";
import {canRequestRecurringPeriod,serializeBillingContract} from "./recurrence";
import {notifyInvoiceWorkflow} from "./notifications";
import {writeAuditRecord} from "@/lib/audit/audit-record";

// Scheduled preparation never issues or sends an invoice.
export async function prepareAnnualRequests(){
 if(!await available())return 0;
 const day=today();
 let cursor:string|undefined;
 let count=0;
 while(true){
 const rows=await prisma.sponsorEngagement.findMany({
   where:{annual:true,automatic:true,firstOn:{lte:day},sponsor:{status:"ACTIVE",tenant:{status:"ACTIVE"}},...(cursor?{id:{gt:cursor}}:{})},
   select:{tenantId:true,id:true,contractId:true,annual:true,firstOn:true,endOn:true,createdBy:true,
   sponsor:{select:{tenantId:true}},requests:{select:{period:true}}},orderBy:{id:"asc"},take:100
 });
 if(!rows.length)return count;
 for(const row of rows){
   cursor=row.id;
   if(row.tenantId!==row.sponsor.tenantId)continue;
   const due=periods(row).filter(period=>period<=day&&!row.requests.some(r=>r.period===period));
   if(!due.length)continue;
   count+=await prisma.$transaction(async tx=>{
     // Lock parent contract first, as contract updates do, then recheck eligibility.
     if(row.contractId)await tx.$queryRaw`SELECT id FROM "SponsorContract" WHERE id=${row.contractId} AND "tenantId"=${row.tenantId} FOR SHARE`;
     await tx.$queryRaw`SELECT id FROM "SponsorEngagement" WHERE id=${row.id} AND "tenantId"=${row.tenantId} FOR UPDATE`;
     const current=await tx.sponsorEngagement.findFirst({where:{id:row.id,tenantId:row.tenantId,annual:true,automatic:true,sponsor:{tenantId:row.tenantId,status:"ACTIVE",tenant:{status:"ACTIVE"}}},select:{firstOn:true,endOn:true,annual:true,contractId:true,contract:{select:{status:true,startDate:true,endDate:true}}}});
     if(!current)return 0;
     const currentPeriods=new Set(periods(current));
     const remaining=due.filter(period=>currentPeriods.has(period)&&canRequestRecurringPeriod({...current,contract:serializeBillingContract(current.contract)},period));
     if(!remaining.length)return 0;
     const created=await tx.clubInvoiceRequest.createManyAndReturn({
       data:remaining.map(period=>({id:randomUUID(),tenantId:row.tenantId,engagementId:row.id,period,requestedBy:row.createdBy})),
       skipDuplicates:true,select:{id:true,workflowVersion:true}
     });
     for(const request of created)await writeAuditRecord(tx,{tenantId:row.tenantId,moduleKey:"sponsoring",entityType:"ClubInvoiceRequest",entityId:request.id,action:"invoice.automatically_requested"});
     await notifyInvoiceWorkflow(tx,row.tenantId,"request",created);
     return created.length;
   });
 }
 }
}
