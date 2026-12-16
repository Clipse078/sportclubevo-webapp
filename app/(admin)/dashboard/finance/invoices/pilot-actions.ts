"use server";
import {prisma} from "@/lib/db/prisma";
import {invoiceContext} from "@/lib/finance/invoicing/access";
import {pilotBank,setPilotRequest} from "@/lib/finance/invoicing/bank-onboarding";
import {providersForTenant} from "@/lib/finance/invoicing/blink";

import { readPilotStatus } from "./bank-read";

export async function pilotStatus(tenantId:string) {
  const access = await invoiceContext();
  if (access.ctx.tenantId !== tenantId) throw Error("Verein prüfen");
  return readPilotStatus(access);
}

export async function changePilot(tenantId:string,request:boolean) {
  const access = await invoiceContext();
  const { ctx } = access;
  if(ctx.tenantId!==tenantId || typeof request!=="boolean") throw Error("Verein prüfen");
  if(request && providersForTenant(tenantId).some(p=>p.institution===pilotBank)) throw Error("Bank bereits verfügbar");
  await setPilotRequest(prisma,ctx,request);
  return readPilotStatus(access);
}
