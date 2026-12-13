"use server";
import {prisma} from "@/lib/db/prisma";
import {invoiceContext} from "@/lib/finance/invoicing/access";
import {pilotBank,pilotRecommended,setPilotRequest} from "@/lib/finance/invoicing/bank-onboarding";
import {providersForTenant} from "@/lib/finance/invoicing/blink";

export async function pilotStatus(tenantId:string) {
  const {ctx,tenant}=await invoiceContext();
  if(ctx.tenantId!==tenantId) throw Error("Verein prüfen");
  const [profile,request]=await Promise.all([
    prisma.clubInvoiceProfile.findUnique({where:{tenantId},select:{issuer:true}}),
    prisma.clubBankOnboarding.findUnique({where:{tenantId_bank:{tenantId,bank:pilotBank}},select:{state:true}}),
  ]);
  return {name:tenant.name,recommended:pilotRecommended(tenant.key,profile?.issuer),
    state:request?.state==="CANCELLED" ? null : request?.state ?? null,
    available:providersForTenant(tenantId).some(p=>p.institution===pilotBank)};
}
export async function changePilot(tenantId:string,request:boolean) {
  const {ctx}=await invoiceContext();
  if(ctx.tenantId!==tenantId || typeof request!=="boolean") throw Error("Verein prüfen");
  if(request && providersForTenant(tenantId).some(p=>p.institution===pilotBank)) throw Error("Bank bereits verfügbar");
  await setPilotRequest(prisma,ctx,request);
  return pilotStatus(tenantId);
}
