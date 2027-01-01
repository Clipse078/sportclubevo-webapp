"use server";
import { prisma } from "@/lib/db/prisma";
import { invoiceContext } from "@/lib/finance/invoicing/access";

export async function registerHistory(tenantId:string, invoiceId:string) {
  const {ctx}=await invoiceContext();
  if(ctx.tenantId!==tenantId || typeof invoiceId!=="string" || !invoiceId || invoiceId.length>160) return null;
  const row=await prisma.clubInvoice.findFirst({
    where:{tenantId:ctx.tenantId,id:invoiceId},
    select:{events:{where:{tenantId:ctx.tenantId},orderBy:{createdAt:"desc"},select:{kind:true,detail:true,createdAt:true}}},
  });
  return row?.events.map(e=>({kind:e.kind,detail:e.detail,date:e.createdAt.toISOString()}))??null;
}
