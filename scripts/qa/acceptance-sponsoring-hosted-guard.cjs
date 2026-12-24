// Acceptance-only one-shot migration. Never merge this QA branch.
// The explicit [preview] delivery marker requests a build; the environment/DB guard remains authoritative.

const { Client } = require("pg");
const { createHash } = require("node:crypto");
const { readdirSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const env=process.env;
const fail=(reason)=>{throw new Error(reason)};
const check=(ok,reason)=>{if(!ok)fail(reason)};
const host="ep-icy-scene-b21dwo4d.c-6.eu-central-1.aws.neon.tech";
const target="sce_acceptance";
const fingerprint="573bcc921ec07112";
const pooledHost=host.replace(".", "-pooler.");
const allowedFingerprints=new Set([fingerprint,createHash("sha256").update(pooledHost+":"+target).digest("hex").slice(0,16)]);
async function main(){
  check(env.VERCEL==="1"&&env.VERCEL_ENV==="preview"&&env.VERCEL_TARGET_ENV==="acceptance"&&env.APP_ENV==="acceptance"&&env.VERCEL_PROJECT_ID==="prj_uZ3KZdQEakdAPuowIoG2QABgWB1G"&&env.VERCEL_GIT_COMMIT_REF==="feature/acceptance-sponsoring-hosted-guard-2026-12-24","Not the specifically authorized hosted acceptance deployment");
  check(env.SCE_DATA_ENVIRONMENT==="ACCEPTANCE"&&allowedFingerprints.has(env.SCE_DATA_DATABASE_FINGERPRINT),"Canonical acceptance identity not configured");
  const targetChecks=[];
  for(const key of ["DATABASE_URL","DIRECT_URL"]){
    let url;try{url=new URL(env[key])}catch{fail("Missing or invalid scoped acceptance DB configuration")}
    const exactDatabase=decodeURIComponent(url.pathname)==="/"+target;
    const validProtocol=["postgres:","postgresql:"].includes(url.protocol);
    const directMatch=url.hostname===host;
    const poolerMatch=url.hostname===pooledHost;
    // Only metadata classification and non-secret fingerprints; never log a
    // connection URL, credentials, or an unexpected database hostname/name.
    console.log("ACCEPTANCE DB IDENTITY OBSERVATION "+JSON.stringify({key,validProtocol,exactDatabase,directMatch,poolerMatch,configuredAllowlistMatch:url.hostname===env[key==="DATABASE_URL"?"ACCEPTANCE_DATABASE_HOST":"ACCEPTANCE_DIRECT_DATABASE_HOST"],fingerprint:createHash("sha256").update(url.hostname.toLowerCase()+":"+decodeURIComponent(url.pathname.slice(1))).digest("hex").slice(0,16)}));
    targetChecks.push(validProtocol&&exactDatabase&&(key==="DATABASE_URL"?(directMatch||poolerMatch):directMatch));
  }
  check(targetChecks.every(Boolean),"Unexpected database target");
  const runtimeHost=new URL(env.DATABASE_URL).hostname;
  check(env.ACCEPTANCE_DATABASE_HOST===runtimeHost&&env.ACCEPTANCE_DIRECT_DATABASE_HOST===host,"Acceptance allowlist mismatch");
  check(createHash("sha256").update(runtimeHost.toLowerCase()+":"+target).digest("hex").slice(0,16)===env.SCE_DATA_DATABASE_FINGERPRINT,"Canonical acceptance runtime fingerprint mismatch");
  check(env.APP_BASE_URL?.replace(/\/$/,"")==="https://acceptance.sportclubevo.com"&&env.NEXTAUTH_URL?.replace(/\/$/,"")==="https://acceptance.sportclubevo.com","Unexpected authentication origin");
  for(const key of ["STAGE_DB_URL","STAGE_DIRECT_URL","PROD_DB_URL","PROD_DIRECT_URL","PRODUCTION_DATABASE_URL","RESEND_API_KEY","STRIPE_SECRET_KEY","BLOB_READ_WRITE_TOKEN"]){check(!env[key]?.trim(),"Unexpected live/provider configuration: "+key)}
  check(readdirSync("prisma/migrations",{withFileTypes:true}).filter(d=>d.isDirectory()).length===353,"Unexpected migration tree");
  const db=new Client({connectionString:env.DIRECT_URL,connectionTimeoutMillis:15000});
  await db.connect();
  try{
    const count=async(sql)=>Number((await db.query(sql)).rows[0].n);
    const readLedger=async()=>({applied:await count('SELECT count(*) AS n FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL'),unfinished:await count('SELECT count(*) AS n FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL')});
    const snapshot=async()=>{
      const result={};for(const name of ["Tenant","User","Person","TenantMembership","Role","RolePermission","UserRole"]){
        const rows=(await db.query('SELECT id FROM "'+name+'" ORDER BY id')).rows;
        result[name]={count:rows.length,digest:createHash("sha256").update(JSON.stringify(rows)).digest("hex")};
      }return result;
    };
    check((await db.query("SELECT current_database() AS db")).rows[0].db===target,"Unexpected actual database");
    check(await count('SELECT count(*) AS n FROM "Tenant" WHERE key NOT LIKE \'sce-acceptance-%\'')===0&&await count('SELECT count(*) AS n FROM "User" WHERE email NOT LIKE \'%@acceptance.sportclubevo.com\'')===0,"Non-synthetic records detected");
    const ledger=await readLedger();check([141,353].includes(ledger.applied)&&ledger.unfinished===0,"Unexpected migration ledger");
    const before=await snapshot();
    check(before.Tenant.count===3&&before.User.count===5&&before.Person.count===4&&before.TenantMembership.count===5&&before.Role.count===6,"Unexpected original synthetic fixture inventory");
    console.log("ACCEPTANCE GUARDED TARGET VERIFIED: 3 synthetic tenants, 5 users; "+ledger.applied+" applied, 0 unfinished; verified isolated fingerprint "+env.SCE_DATA_DATABASE_FINGERPRINT);
    execFileSync("npm",["run","deployment:preflight"],{env:{...env,NODE_ENV:"production",APPLY_DATABASE_MIGRATIONS:"false"},stdio:"inherit"});
    if(ledger.applied===141)execFileSync("npm",["run","db:migrate:deploy-if-enabled"],{env:{...env,NODE_ENV:"production",APPLY_DATABASE_MIGRATIONS:"true"},stdio:"inherit"});
    const after=await readLedger();check(after.applied===353&&after.unfinished===0,"Migration ledger did not reach exact candidate");
    const final=await snapshot();check(JSON.stringify(final)===JSON.stringify(before),"Original fixture identities or existing role assignments changed; do not release");
    console.log("ACCEPTANCE GUARDED MIGRATION PASS: 353 applied, 0 unfinished; all seven original identity/grant inventories unchanged; no credentials exported and no other environment touched.");
  }finally{await db.end()}
}
main().catch(e=>{console.error("ACCEPTANCE GUARDED BUILD BLOCKED:",e?.message?.startsWith("Unexpected")||e?.message?.startsWith("Not the specifically")||e?.message?.startsWith("Canonical")||e?.message?.startsWith("Non-synthetic")||e?.message?.startsWith("Acceptance allowlist")||e?.message?.startsWith("Original fixture")||e?.message?.startsWith("Migration ledger")||e?.message?.startsWith("Missing or invalid")?e.message:"Guarded operation failed; inspect sanitized preceding logs");process.exitCode=1});
