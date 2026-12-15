import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {inspectConsentReleaseConfiguration}=await import("../../lib/consent/release-readiness.ts");
const [tenantId,...extra]=process.argv.slice(2);
try{
 if(!tenantId||extra.length)throw Error("arguments");
 const report=inspectConsentReleaseConfiguration(process.env,tenantId);
 console.log(JSON.stringify(report,null,2));
 process.exitCode=report.configurationValid?0:1;
}catch{
 console.error("Unable to inspect consent configuration. Usage: node scripts/consent/check-release-configuration.mjs TENANT_ID");
 process.exitCode=1;
}
