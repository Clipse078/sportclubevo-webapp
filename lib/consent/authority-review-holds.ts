import type {Prisma} from "@prisma/client";

/** Same latest-review rule as the single-subject check, with one bounded read. */
export async function readConsentAuthorityReviewHolds(db:Prisma.TransactionClient,tenantId:string,subjectPersonIds:readonly string[]){
 const valid=(value:unknown)=>typeof value==="string"&&!!value.trim()&&value.length<=180&&!/[\u0000-\u001f\u007f]/.test(value);
 const ids=[...new Set(subjectPersonIds)];
 if(!valid(tenantId)||!ids.length||ids.length>25||!ids.every(valid))throw Error("Invalid authority review scope");
 const holds=new Map(ids.map(id=>[id,false])),counts=new Map<string,number>();
 const rows=await db.personConsentAuthorityDeclaration.findMany({
  where:{tenantId,invitation:{tenantId,subjectPersonId:{in:ids}},OR:[{outcome:"REVIEW_REQUIRED"},{reviews:{some:{decision:"REJECTED"}}}]},
  orderBy:{id:"asc"},take:2501,
  select:{invitation:{select:{subjectPersonId:true}},reviews:{orderBy:{sequence:"desc"},take:1,select:{decision:true}}}
 });
 // Over-cap histories must never appear clean because a subject's cases were truncated.
 if(rows.length>2500)return new Map(ids.map(id=>[id,true]));
 for(const row of rows){
  const subjectId=row.invitation.subjectPersonId;
  if(!holds.has(subjectId))throw Error("Authority review scope mismatch");
  const count=(counts.get(subjectId)??0)+1;counts.set(subjectId,count);
  if(count>100||row.reviews[0]?.decision!=="APPROVED")holds.set(subjectId,true);
 }
 return holds;
}
