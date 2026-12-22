import {createHash} from "node:crypto";
import {readdirSync,readFileSync,existsSync} from "node:fs";
import {spawnSync} from "node:child_process";
import pg from "pg";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {reconcileFinancePublicationPermissionsForClubAdmin,reconcileFinanceReportingDistributePermissionsForClubAdmin} from "../lib/permissions/finance-permission-reconciliation";
import {reconcileTenantClubAdminPermissions} from "../lib/permissions/tenant-club-admin-permission-reconciliation";

async function main(){
// One-off STAGE migration operator. Never merge this deployment wrapper.
const env=process.env;
const migration="20261222203000_person_gender";
const expectedFingerprint="acd3b37682911890";
const expectedHost="ep-wispy-hall-aso93dy6";
if(env.VERCEL_ENV==="preview"){console.log("[person-gender] Preview: no database mutation.");process.exit(0);}
function check(condition,message){if(!condition)throw Error(message)}
function target(key){const u=new URL(env[key]??"");check(["postgres:","postgresql:"].includes(u.protocol),"Invalid database protocol");check(u.hostname.split(".")[0].replace(/-pooler$/,"")===expectedHost,"Not canonical STAGE host");return u;}
function identity(u){return createHash("sha256").update(u.hostname.toLowerCase()+":"+decodeURIComponent(u.pathname.slice(1))).digest("hex").slice(0,16);}
function command(args,options={}){const result=spawnSync("npm",args,{stdio:"inherit",env:{...env,NODE_ENV:"production",...options}});if(result.error)throw Error("Operator command failed to start");return result.status;}
const client=new pg.Client({connectionString:env.DIRECT_URL});
async function inventory(){
 const {rows}=await client.query('SELECT migration_name,checksum,finished_at,rolled_back_at FROM "_prisma_migrations"');
 check(!rows.some(r=>!r.finished_at&&!r.rolled_back_at),"Unresolved migration failure");
 const applied=new Map(rows.filter(r=>r.finished_at&&!r.rolled_back_at).map(r=>[r.migration_name,r.checksum]));
 const dirs=readdirSync("prisma/migrations",{withFileTypes:true}).filter(d=>d.isDirectory()&&existsSync("prisma/migrations/"+d.name+"/migration.sql")).map(d=>d.name);
 const pending=dirs.filter(n=>!applied.has(n));
 const {rows:columns}=await client.query("SELECT character_maximum_length,is_nullable,data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='Person' AND column_name='gender'");
 const {rows:counts}=await client.query('SELECT count(*)::int AS total FROM "Person"');
 return {applied,pending,columns,personCount:counts[0].total};
}
try{
 check(env.APP_ENV?.trim()==="stage","APP_ENV is not stage");
 check(env.SCE_DATA_ENVIRONMENT?.trim()==="STAGE","Data environment is not STAGE");
 check(env.SCE_DATA_DATABASE_FINGERPRINT?.trim().toLowerCase()===expectedFingerprint,"Canonical STAGE fingerprint not configured");
 const runtime=target("DATABASE_URL"), direct=target("DIRECT_URL");
 check(identity(runtime)===expectedFingerprint,"Canonical STAGE runtime fingerprint mismatch");
 check(runtime.pathname===direct.pathname&&runtime.hostname.replace("-pooler.","." )===direct.hostname.replace("-pooler.","."),"Direct and runtime database targets differ");
 check(!(env.SCE_CONSENT_DISTRIBUTION_RELEASE==="approved"&&env.SCE_CONSENT_INVITATION_SEND_ENABLED==="true"),"Member invitation delivery is not disabled");
 check(env.SCE_CONSENT_REMINDER_SEND_ENABLED!=="true","Reminder delivery is not disabled");
 console.log("[person-gender] Campaign release gate remains closed; base consent receipt/code configuration unchanged.");
 console.log("[person-gender] STAGE identity verified, distribution disabled.");
 await client.connect();
 const before=await inventory();
 console.log("[person-gender] Pending migrations:",JSON.stringify(before.pending),"Person rows:",before.personCount);
 const checksum=createHash("sha256").update(readFileSync("prisma/migrations/"+migration+"/migration.sql")).digest("hex");
 if(before.applied.has(migration)){
   check(before.applied.get(migration)===checksum,"Existing migration checksum mismatch");
   check(before.pending.length===0,"Unapproved pending migrations");
 } else {
   check(before.pending.length===1&&before.pending[0]===migration,"Unexpected pending migration; no changes allowed");
   check(before.columns.length===0||before.columns[0].character_maximum_length===80&&before.columns[0].is_nullable==="YES","Unexpected existing gender column");
   const pool=new pg.Pool({connectionString:env.DIRECT_URL});
   const prisma=new PrismaClient({adapter:new PrismaPg(pool)});
   try{
     const outcomes=[
       ...await reconcileFinancePublicationPermissionsForClubAdmin(prisma,true),
       ...await reconcileFinanceReportingDistributePermissionsForClubAdmin(prisma,true),
       ...(await reconcileTenantClubAdminPermissions(prisma,true)).tenantClubAdminRoles,
     ];
     check(outcomes.every(row=>row.action==="already_assigned"||row.action==="role_not_found"),"Unrelated role reconciliation would change permissions; owner review required");
     console.log("[person-gender] Dry-run checks: no new permission assignments.");
   }finally{await prisma.$disconnect();await pool.end();}
   const status=command(["exec","--","prisma","migrate","status"]);
   check(status===0||status===1,"Prisma status command did not run");
   check(command(["run","db:migrate:deploy-if-enabled"],{APPLY_DATABASE_MIGRATIONS:"true"})===0,"Guarded migration runner failed");
 }
 const after=await inventory();
 check(after.pending.length===0&&after.applied.get(migration)===checksum,"Migration history verification failed");
 check(after.columns.length===1&&after.columns[0].data_type==="character varying"&&after.columns[0].character_maximum_length===80&&after.columns[0].is_nullable==="YES","Gender schema verification failed");
 check(after.personCount===before.personCount,"Person count changed during migration; investigate before release");
 console.log("[person-gender] VERIFIED: approved migration applied, nullable VARCHAR(80), unchanged person count "+after.personCount+", no other pending migrations.");
 command(["exec","--","prisma","migrate","status"]);
}catch(error){console.error("[person-gender] BLOCKED:",error instanceof Error?error.message.replace(/postgres(?:ql)?:\/\/[^\s]+/gi,"[redacted]"):"Unexpected migration error");process.exitCode=1;}
finally{await client.end().catch(()=>{});}

}
void main().catch(()=>{ console.error('[person-gender] Unexpected wrapper failure.'); process.exitCode=1; });
