import {execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";
import pg from "pg";
const baseline="d3f334363561fef85a876c890fbef88d6c648eae";
const target=new URL(process.env.CLUBCORNER_TEST_DATABASE_URL??"");
if(!["localhost","127.0.0.1"].includes(target.hostname)||target.pathname!=="/clubcorner_test")throw Error("Disposable CI database only");
const dir=mkdtempSync(join(tmpdir(),"sce-consent-baseline-")),client=new pg.Client({connectionString:target.toString()});
try{
 execFileSync("git",["fetch","--no-tags","--depth=1","origin",baseline],{stdio:"pipe"});
 const schema=execFileSync("git",["show",baseline+":prisma/schema.prisma"],{encoding:"utf8",maxBuffer:16000000});
 const path=join(dir,"schema.prisma");writeFileSync(path,schema);
 const sql=execFileSync("npx",["--no-install","prisma","migrate","diff","--from-empty","--to-schema",path,"--script"],{encoding:"utf8",maxBuffer:16000000});
 if(!sql.includes('CREATE TABLE "Tenant"')&&!sql.includes('CREATE TABLE "public"."Tenant"'))throw Error("Baseline output unavailable");
 const migrations=["20261214150000_clubcorner_identity_foundation","20261214193000_member_import_contact_snapshots","20261214210000_person_consent_history","20261214220000_consent_invitation_links","20261214230000_consent_proof_validity","20261215000000_consent_email_challenges","20261215003000_consent_authority_declarations","20261215010000_consent_receipts","20261215020000_consent_public_runtime","20261215160000_consent_invitation_delivery","20261215170000_consent_campaign_review","20261215180000_consent_campaign_cancellation","20261215190000_consent_reminder_rounds","20261215200000_consent_provider_checks","20261215210000_consent_self_recipient_routes","20261215220000_consent_campaign_preparation","20261215230000_consent_campaign_audit","20261220080000_clubcorner_contact_review_snapshot","20261223110000_consent_sent_recipient_evidence"];
 await client.connect();await client.query("BEGIN");
 try{
  await client.query('CREATE SCHEMA "sce_consent_baseline_ci"');
  await client.query('SET LOCAL search_path TO "sce_consent_baseline_ci"');
  await client.query(sql.replaceAll('"public".','"sce_consent_baseline_ci".').replaceAll('CREATE SCHEMA IF NOT EXISTS "public"','CREATE SCHEMA IF NOT EXISTS "sce_consent_baseline_ci"'));
  for(const name of migrations)await client.query(readFileSync(join("prisma/migrations",name,"migration.sql"),"utf8"));
  const result=await client.query('SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema=\'sce_consent_baseline_ci\'');
  if(result.rows[0].count<100)throw Error("Baseline table validation failed");
  console.log("SCE_BASELINE_VALIDATED "+result.rows[0].count+" tables; additive feature migrations applied; transaction rolled back.");
 }finally{await client.query("ROLLBACK");}
 const hash=createHash("sha256").update(sql).digest("hex"),encoded=Buffer.from(sql).toString("base64");
 console.log("SCE_BASELINE_START "+baseline+" "+hash);
 for(let offset=0;offset<encoded.length;offset+=2000)console.log("SCE_DDL:"+encoded.slice(offset,offset+2000));
 console.log("SCE_BASELINE_END "+hash);
}finally{await client.end().catch(()=>{});rmSync(dir,{recursive:true,force:true});}
