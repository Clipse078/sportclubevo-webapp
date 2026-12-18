import {createHmac} from "node:crypto";
import type {PrismaClient} from "@prisma/client";
type Database=Pick<PrismaClient,"$queryRaw">;
/** Atomic fixed-window counters shared by every instance. Expired buckets can be purged separately. */
export async function consumeConsentRate(db:Database,tenantId:string,secret:Uint8Array,scope:string,tokenHash:string,limit:number){
 if(secret.byteLength<32||!Number.isInteger(limit)||limit<1||limit>10000||!/^[a-f0-9]{64}$/.test(tokenHash)||!["HTTP","ISSUE","VERIFY","SESSION","TENANT"].includes(scope))throw Error("Rate configuration unavailable");
 const keyHash=createHmac("sha256",secret).update(JSON.stringify([tenantId,scope,tokenHash])).digest("hex");
 const rows=await db.$queryRaw<Array<{count:number}>>`
  INSERT INTO "PersonConsentRateBucket" ("tenantId","keyHash","windowStart","count","expiresAt")
  VALUES (${tenantId},${keyHash},timezone('UTC',to_timestamp(floor(extract(epoch FROM clock_timestamp())/900)*900)),1,timezone('UTC',clock_timestamp())+INTERVAL '30 minutes')
  ON CONFLICT ("tenantId","keyHash","windowStart") DO UPDATE
  SET "count"="PersonConsentRateBucket"."count"+1
  WHERE "PersonConsentRateBucket"."count"<${limit}
  RETURNING "count"`;
 return rows.length===1;
}
