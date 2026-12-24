import "server-only";
import { Resolver } from "node:dns/promises";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { getSenderDomainAuthorization } from "@/lib/email/mailer";
import { validateTenantEmailSenderInput } from "./email-sender-service";

export const moduleKeys = ["sponsoring","finance","membership"] as const;
export type ModuleKey = typeof moduleKeys[number];
export function senderDns(row:{emailAddress:string;challenge:string}) {
  const domain=row.emailAddress.split("@")[1];
  return {host:"_sce-sender."+domain, value:"sce-verification="+row.challenge};
}
export async function checkModuleSender(row:{emailAddress:string;challenge:string}) {
  const {host,value}=senderDns(row);
  try {
    const records=await new Resolver({timeout:2500,tries:2}).resolveTxt(host+".");
    if (!records.some(parts=>parts.join("")===value)) return "DNS";
  } catch { return "DNS"; }
  return await getSenderDomainAuthorization(row.emailAddress)==="VERIFIED" ? "READY" : "PROVIDER";
}

export async function changeModuleSender(tenantId:string,actorUserId:string,raw:Record<string,unknown>) {
  const key=moduleKeys.find(k=>k===raw.moduleKey);
  if (!key || raw.expectedTenant!==tenantId) throw new Error("scope");
  const where={tenantId_moduleKey:{tenantId,moduleKey:key}};
  const previous=await prisma.tenantModuleSender.findUnique({where});
  if ((previous?.revision??null)!==raw.revision) throw new Error("stale");
  const revision=randomUUID();
  const action=raw.operation;
  if (action==="domain" && previous && !previous.enabled) {
    const state=await checkModuleSender(previous);
    if (state!=="PROVIDER") return {state};
    const {prepareSendingDomain}=await import("./module-domain");
    return prepareSendingDomain(previous.emailAddress.split("@")[1]!);
  }
  let values;
  if (action==="save") {
    const input=validateTenantEmailSenderInput({displayName:raw.displayName,emailAddress:raw.emailAddress});
    values={...input,challenge:previous?.emailAddress===input.emailAddress ? previous.challenge : randomUUID(),enabled:false,revision};
  } else {
    if (!previous || (action!=="activate" && action!=="disable")) throw new Error("operation");
    if (action==="activate") {
      const state=await checkModuleSender(previous);
      if (state!=="READY") return {state};
    }
    values={displayName:previous.displayName,emailAddress:previous.emailAddress,challenge:previous.challenge,enabled:action==="activate",revision};
  }
  const data=values;
  await prisma.$transaction(async tx=>{
    if (!previous) await tx.tenantModuleSender.create({data:{...data,tenantId,moduleKey:key}});
    else if ((await tx.tenantModuleSender.updateMany({where:{tenantId,moduleKey:key,revision:previous.revision},data})).count!==1) throw new Error("stale");
    await writeAuditRecord(tx,{tenantId,actorUserId,moduleKey:"communications",entityType:"TenantModuleSender",entityId:key,
      action:"MODULE_SENDER_"+String(action).toUpperCase(),afterJson:{revision,enabled:data.enabled}});
  },{isolationLevel:"Serializable"});
  return {state:"SAVED"};
}
