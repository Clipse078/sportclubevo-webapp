import { createHash, randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { resolveExisting, type ImportIdentity } from "./resolve-existing";

export type ClubcornerIdentityRecord = ImportIdentity & { passNumber?: string | null };
export type IdentityImportContext = { tenantId: string; actorUserId: string; clubNumber: string };
export type IdentityImportReview = {
  phase: "person-identities"; digest: string; created: number; matched: number;
  issues: { personId: string; reason: string }[]; committed: boolean; replayed: boolean;
};
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const isoDate = (value: string) => value.trim().replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, (_, d, m, y) => y+"-"+m.padStart(2,"0")+"-"+d.padStart(2,"0"));

/**
 * Internal identity stage only; not a complete member import or a route handler.
 * Caller must derive context from fresh authenticated tenant permissions.
 * Never writes accounts, permissions, memberships, guardians or public rosters.
 */
export async function persistClubcornerPersonIdentitiesInTransaction(
  tx: Prisma.TransactionClient,
  context: IdentityImportContext,
  records: readonly ClubcornerIdentityRecord[],
  confirmation = "",
): Promise<IdentityImportReview> {
  if (!context.tenantId || !context.actorUserId || !/^\d{1,12}$/.test(context.clubNumber) || !records.length || records.length > 2000) throw Error("Invalid identity import");
  if (records.some(r => [r.personId,r.firstName,r.lastName,r.birthDate,r.passNumber ?? ""].some(v => typeof v !== "string" || v.length > 180 || v.includes("\0")))) throw Error("Invalid identity record");
  // Explicit whitelist: extra properties can never enter persistence or audit.
  const incoming = records.map(r => ({ personId:r.personId.trim(),firstName:r.firstName.trim(),lastName:r.lastName.trim(),birthDate:isoDate(r.birthDate),passNumber:r.passNumber?.trim() || null })).sort((a,b) => a.personId.localeCompare(b.personId));
  const source = "CLUBCORNER:"+context.clubNumber;
  const fingerprint = hash(["person-identities-v1",context.tenantId,source,incoming]);
  return (async()=>{

    // Serializable snapshots may predate a wait for this lock; retry P2034 below.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${context.tenantId + ":" + source}, 0))::text`;
    const prior = await tx.clubcornerImportRun.findUnique({ where:{tenantId_source_fingerprint:{tenantId:context.tenantId,source,fingerprint}} });
    if (prior) {
      if (confirmation && confirmation !== prior.reviewDigest) throw Error("Stale identity review");
      return {phase:"person-identities" as const,digest:prior.reviewDigest,created:prior.createdCount,matched:prior.matchedCount,issues:[],committed:true,replayed:true};
    }
    const [people, mappings] = await Promise.all([
      tx.person.findMany({where:{tenantId:context.tenantId},select:{id:true,firstName:true,lastName:true,dateOfBirth:true,updatedAt:true}}),
      tx.personExternalIdentity.findMany({where:{tenantId:context.tenantId,source},select:{personId:true,externalPersonId:true,passNumber:true}}),
    ]);
    const byPerson = new Map(mappings.map(m => [m.personId,m]));
    const byPass = new Map(mappings.filter(m => m.passNumber).map(m => [m.passNumber!,m]));
    const plans = resolveExisting(incoming,people.map(p => ({id:p.id,firstName:p.firstName,lastName:p.lastName,birthDate:p.dateOfBirth?.toISOString().slice(0,10) ?? "",externalPersonId:byPerson.get(p.id)?.externalPersonId})));
    const nameKey=(p:{firstName:string;lastName:string})=>JSON.stringify([p.firstName,p.lastName].map(v=>v.normalize("NFC").trim().replace(/\s+/g," ").toLowerCase()));
    const existingNames=new Set(people.map(nameKey));
    const issues = plans.filter(p => p.action === "review").map(p => ({personId:p.personId,reason:p.reason!}));
    const passes = new Map<string,number>();
    for (const r of incoming) if(r.passNumber) passes.set(r.passNumber,(passes.get(r.passNumber) ?? 0) + 1);
    for (let i=0;i<incoming.length;i++) {
      const r=incoming[i], plan=plans[i];
      if(plan.action==="create" && existingNames.has(nameKey(r))) issues.push({personId:r.personId,reason:"existing-name-needs-review"});
      if (r.passNumber && (passes.get(r.passNumber) ?? 0)>1) issues.push({personId:r.personId,reason:"competing-pass-number"});
      const owner=r.passNumber ? byPass.get(r.passNumber) : undefined;
      if(owner && (plan.action!=="match" || owner.personId!==plan.targetId)) issues.push({personId:r.personId,reason:"pass-number-conflict"});
      if(plan.action==="match") {
        const old=byPerson.get(plan.targetId)?.passNumber;
        if(old && r.passNumber && old!==r.passNumber) issues.push({personId:r.personId,reason:"pass-number-change"});
      }
    }
    const digest=hash([fingerprint,context.actorUserId,people.slice().sort((a,b)=>a.id.localeCompare(b.id)),mappings.slice().sort((a,b)=>a.externalPersonId.localeCompare(b.externalPersonId))]);
    const review:IdentityImportReview={phase:"person-identities",digest,created:plans.filter(p=>p.action==="create").length,matched:plans.filter(p=>p.action==="match").length,issues,committed:false,replayed:false};
    if(issues.length || !confirmation) return review;
    if(confirmation!==digest) throw Error("Stale identity review");
    const ids=plans.map(p=>p.action==="match"?p.targetId:randomUUID());
    const additions=incoming.flatMap((r,i)=>plans[i].action==="create"?[{id:ids[i],tenantId:context.tenantId,firstName:r.firstName,lastName:r.lastName,dateOfBirth:new Date(r.birthDate+"T00:00:00Z")}]:[]);
    if(additions.length) await tx.person.createMany({data:additions});
    const newMappings=incoming.flatMap((r,i)=>!byPerson.has(ids[i])?[{tenantId:context.tenantId,source,personId:ids[i],externalPersonId:r.personId,passNumber:r.passNumber}]:[]);
    if(newMappings.length) await tx.personExternalIdentity.createMany({data:newMappings});
    // Fill missing pass numbers in one statement; never replace a stored pass.
    const passUpdates=incoming.flatMap((r,i)=>byPerson.has(ids[i]) && !byPerson.get(ids[i])!.passNumber && r.passNumber ? [{externalPersonId:r.personId,passNumber:r.passNumber}] : []);
    if(passUpdates.length) await tx.$executeRaw`
      UPDATE "PersonExternalIdentity" AS target
      SET "passNumber" = patch."passNumber", "updatedAt" = CURRENT_TIMESTAMP
      FROM jsonb_to_recordset(${JSON.stringify(passUpdates)}::jsonb) AS patch("externalPersonId" text, "passNumber" text)
      WHERE target."tenantId" = ${context.tenantId} AND target."source" = ${source}
        AND target."externalPersonId" = patch."externalPersonId" AND target."passNumber" IS NULL
    `;
    const run=await tx.clubcornerImportRun.create({data:{tenantId:context.tenantId,source,fingerprint,reviewDigest:digest,actorUserId:context.actorUserId,createdCount:review.created,matchedCount:review.matched}});
    await tx.auditLog.create({data:{tenantId:context.tenantId,actorUserId:context.actorUserId,moduleKey:"people",entityType:"ClubcornerImportRun",entityId:run.id,action:"clubcorner.identities.import",metadataJson:{phase:"person-identities",created:review.created,matched:review.matched}}});
    return {...review,committed:true};
  })();
}

/** Owns transaction/retry boundaries for the identity-only stage. */
export async function persistClubcornerPersonIdentities(
  db:Pick<PrismaClient,"$transaction">,context:IdentityImportContext,
  records:readonly ClubcornerIdentityRecord[],confirmation="",
):Promise<IdentityImportReview> {
  for(let attempt=0;;attempt++) {
    try {
      return await db.$transaction(tx=>persistClubcornerPersonIdentitiesInTransaction(tx,context,records,confirmation),{isolationLevel:"Serializable",timeout:30000});
    } catch(error) {
      if(attempt>=2||typeof error!=="object"||error===null||!("code" in error)||error.code!=="P2034")throw error;
    }
  }
}

