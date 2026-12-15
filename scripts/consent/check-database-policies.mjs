import {registerHooks} from "node:module";
import pg from "pg";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {consentCampaignRuntimePolicy}=await import("../../lib/consent/campaign-runtime-policy.ts");
const {inspectConsentCampaignPolicies}=await import("../../lib/consent/campaign-policy-readiness.ts");
const [tenantId,...extra]=process.argv.slice(2);
let client;
try{
 if(!tenantId||extra.length)throw Error("arguments");
 const config=consentCampaignRuntimePolicy(process.env,tenantId);
 if(!config)throw Error("configuration");
 client=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000});
 await client.connect();
 await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
 await client.query("SET LOCAL statement_timeout = '10s'");
 const templates=await client.query('SELECT id,"tenantId",locale,status,"wordingHash","wordingJson" FROM "PersonConsentTemplateVersion" WHERE "tenantId"=$1 AND status=\'APPROVED\' ORDER BY "createdAt" DESC,id DESC LIMIT 21',[tenantId]);
 const authorities=await client.query('SELECT id,"tenantId",locale,status,"wordingHash","wordingJson" FROM "PersonConsentAuthorityPolicyVersion" WHERE "tenantId"=$1 AND id=$2 LIMIT 2',[tenantId,config.policyVersionId]);
 const report=inspectConsentCampaignPolicies(config,{templates:templates.rows,authorities:authorities.rows});
 await client.query("ROLLBACK");
 console.log(JSON.stringify(report,null,2));
 process.exitCode=report.policiesReady?0:1;
}catch{
 console.error("Consent database policies unavailable. Check runtime configuration, database access and approved versions. Usage: node scripts/consent/check-database-policies.mjs TENANT_ID");
 process.exitCode=1;
}finally{await client?.end().catch(()=>{});}
