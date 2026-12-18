import {readFile} from "node:fs/promises";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {verifyConsentReceiptWithRegistry}=await import("../../lib/consent/verification-keys.ts");
const [receiptPath,registryPath,tenantId,...extra]=process.argv.slice(2);
try{
 if(!receiptPath||!registryPath||!tenantId||extra.length)throw Error("arguments");
 async function json(path){
  const bytes=await readFile(path);
  if(bytes.byteLength>262144)throw Error("size");
  const source=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  const value=JSON.parse(source);
  // JSON.parse keeps only the last repeated field. Check the validated source
  // before trusting a receipt or key registry that another reader could interpret differently.
  const objects=[];
  for(const [token] of source.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)){
   if(token==="{")objects.push(new Set());
   else if(token==="}")objects.pop();
   else if(token.endsWith(":")){
    const key=JSON.parse(token.slice(0,-1));
    const keys=objects.at(-1);
    if(keys.has(key))throw Error("duplicate JSON member");
    keys.add(key);
   }
  }
  return value;
 }
 const [receipt,registry]=await Promise.all([json(receiptPath),json(registryPath)]);
 if(!verifyConsentReceiptWithRegistry(receipt,registry,tenantId))throw Error("verification");
 console.log("VALID: platform integrity seal, exact receipt contents and expected tenant verified.");
 console.log("This is not a qualified electronic signature by the responder.");
}catch{
 console.error("INVALID or unreadable. Usage: node scripts/consent/verify-receipt.mjs RECEIPT.json TRUSTED-KEYS.json TENANT_ID");
 console.error("Obtain the key registry independently from the trusted platform origin. No network requests are made by this command.");
 process.exitCode=1;
}
