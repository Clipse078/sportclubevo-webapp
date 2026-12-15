import {readFile} from "node:fs/promises";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {verifyConsentReceiptWithRegistry}=await import("../../lib/consent/verification-keys.ts");
const [receiptPath,registryPath,tenantId,...extra]=process.argv.slice(2);
try{
 if(!receiptPath||!registryPath||!tenantId||extra.length)throw Error("arguments");
 async function json(path){const bytes=await readFile(path);if(bytes.byteLength>262144)throw Error("size");return JSON.parse(bytes.toString("utf8"));}
 const [receipt,registry]=await Promise.all([json(receiptPath),json(registryPath)]);
 if(!verifyConsentReceiptWithRegistry(receipt,registry,tenantId))throw Error("verification");
 console.log("VALID: platform integrity seal, exact receipt contents and expected tenant verified.");
 console.log("This is not a qualified electronic signature by the responder.");
}catch{
 console.error("INVALID or unreadable. Usage: node scripts/consent/verify-receipt.mjs RECEIPT.json TRUSTED-KEYS.json TENANT_ID");
 console.error("Obtain the key registry independently from the trusted platform origin. No network requests are made by this command.");
 process.exitCode=1;
}
