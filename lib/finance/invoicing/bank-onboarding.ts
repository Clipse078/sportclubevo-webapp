import type {PrismaClient} from "@prisma/client";
import type {FinanceAuthContext} from "@/lib/finance/finance-authorization";
import {authorize} from "./service";
import {usablePlatformSuperAdminWhere} from "@/lib/security/platform-superadmin";

export const pilotBank = "raiffeisen";
export function pilotRecommended(key:string,issuer:unknown) {
  const bank = (issuer as {bank?:unknown}|null)?.bank;
  return typeof bank==="string" && bank.trim() ? /raiffeisen/i.test(bank) : key==="fc-allschwil";
}

export async function setPilotRequest(db:PrismaClient,ctx:FinanceAuthContext,requested:boolean) {
  authorize(ctx);
  const where={tenantId:ctx.tenantId,bank:pilotBank};
  if (!requested) {
    await db.clubBankOnboarding.updateMany({where:{...where,state:{not:"CANCELLED"}},data:{state:"CANCELLED"}});
    return;
  }
  const data={state:"REQUESTED",requestedBy:ctx.userId,reviewedBy:null};
  // Repeated clicks or a second club admin must not reset an operator review.
  await db.$transaction(async tx=>{
    await tx.clubBankOnboarding.createMany({data:[{...where,...data}],skipDuplicates:true});
    await tx.clubBankOnboarding.updateMany({where:{...where,state:"CANCELLED"},data:{...data,createdAt:new Date()}});
  });
}

export async function canReviewBanking(db:PrismaClient,userId:string) {
  return !!userId && !!await db.userRole.findFirst({
    where:{...usablePlatformSuperAdminWhere,userId},select:{id:true},
  });
}
export async function reviewPilot(db:PrismaClient,userId:string,tenantId:string,from:string,version:string){
  if(!await canReviewBanking(db,userId)) throw Error("Kein Zugriff");
  const state=from==="REQUESTED" ? "REVIEW" : from==="REVIEW" ? "WAITING" : from==="WAITING" ? "REVIEW" : null;
  if(!state) throw Error("Anfrage prüfen");
  const result=await db.clubBankOnboarding.updateMany({
    where:{tenantId,bank:pilotBank,state:from,updatedAt:new Date(version)},
    data:{state,reviewedBy:userId},
  });
  return result.count===1;
}
