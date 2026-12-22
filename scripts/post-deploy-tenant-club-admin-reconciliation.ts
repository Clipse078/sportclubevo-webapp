/** Temporary operator-only scope: the original guarded migration runner calls
 * this hook. The additive gender migration never authorizes unrelated role writes.
 * Verify the complete reconciliation contract in bulk before completing. */
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {verifyExistingClubAdminAlignment} from "./person-gender-alignment";
async function main(){
  const env=process.env;
  if(env.APP_ENV!=="stage"||env.SCE_DATA_ENVIRONMENT!=="STAGE"||env.SCE_DATA_DATABASE_FINGERPRINT!=="acd3b37682911890"||env.APPLY_DATABASE_MIGRATIONS!=="true")throw Error("Operator-only STAGE migration required");
  const url=new URL(env.DIRECT_URL??"");
  if(!url.hostname.startsWith("ep-wispy-hall-aso93dy6."))throw Error("STAGE direct host required");
  const pool=new Pool({connectionString:env.DIRECT_URL});
  const prisma=new PrismaClient({adapter:new PrismaPg(pool)});
  try{const snapshot=await verifyExistingClubAdminAlignment(prisma);if(!/^[a-f0-9]{64}$/.test(env.SCE_PERSON_GENDER_PERMISSION_SNAPSHOT??"")||snapshot!==env.SCE_PERSON_GENDER_PERMISSION_SNAPSHOT)throw Error("Club-admin permission inventory changed unexpectedly.");console.log("[post-deploy-club-admin-reconcile] Existing permission catalog and assignments unchanged; no unrelated writes.");}
  finally{await prisma.$disconnect();await pool.end();}
}
void main().catch(error=>{console.error("[post-deploy-club-admin-reconcile] Scope blocked:",error instanceof Error?error.message.replace(/postgres(?:ql)?:\/\/[^\s]+/gi,"[redacted]"):"Unexpected failure");process.exitCode=1;});
