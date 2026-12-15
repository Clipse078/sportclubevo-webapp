import {createHash} from "node:crypto";

export function consentCampaignPreparationFingerprint(tenantId:string,campaignKey:string,dedupeKeys:readonly string[]){
 if(!tenantId||!campaignKey||dedupeKeys.length<1||dedupeKeys.length>25||new Set(dedupeKeys).size!==dedupeKeys.length||dedupeKeys.some(key=>!/^[a-f0-9]{64}$/.test(key)))throw Error("Invalid campaign preparation");
 return createHash("sha256").update(JSON.stringify(["sce-consent-preparation-v1",tenantId,campaignKey,[...dedupeKeys].sort()])).digest("hex");
}
export function assertCompleteConsentCampaign(tenantId:string,campaignKey:string|null,rows:readonly {dedupeKey:string;preparationFingerprint:string|null;preparationSize:number|null}[]){
 if(!campaignKey)throw Error("Campaign preparation unavailable");
 const fingerprint=consentCampaignPreparationFingerprint(tenantId,campaignKey,rows.map(row=>row.dedupeKey));
 if(rows.some(row=>row.preparationSize!==rows.length||row.preparationFingerprint!==fingerprint))throw Error("Campaign preparation incomplete");
 return fingerprint;
}
