import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { currentDocumentGrant } from "./document-access";

type Change = "uploaded" | "archived" | "restored" | "scan_clean" | "scan_rejected";

// Only opaque IDs and the transition enter the shared audit trail. Contract
// titles, PDF bytes, filenames, digests and scanner evidence stay private.
// A failed audit or serialization conflict rolls back the entire mutation.
export async function writePrivateDocumentChange(
  tenantId:string, actorUserId:string, documentId:string, change:Change,
  mutate:(tx:Prisma.TransactionClient)=>Promise<number>,
):Promise<"changed"|"denied"|"conflict"> {
  return prisma.$transaction(async tx=>{
    if(!await currentDocumentGrant(tenantId,actorUserId,tx))return "denied";
    const count=await mutate(tx);
    if(count===0)return "conflict";
    if(count!==1)throw Error("Unexpected document mutation count");
    await writeAuditRecord(tx,{tenantId,actorUserId,moduleKey:"sponsoring",entityType:"SponsorPrivateDocument",
      entityId:documentId,action:`sponsor.document.${change}`});
    return "changed";
  },{isolationLevel:"Serializable"});
}
