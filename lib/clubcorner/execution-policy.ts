import {clubcornerAcceptancePolicy,type ClubcornerAcceptancePolicy} from "./acceptance-policy";
import {getRuntimeEnvironment} from "../env";
export type ClubcornerExecutionPolicy={enabled:false}|{enabled:true;clubNumber:string;sourceDigests?:{members:string;players:string}};
/** Production adapter only: never derives source identity from country or SFV API IDs. */
export function clubcornerLiveExecutionPolicy(env:Record<string,string|undefined>,tenantId:string):ClubcornerExecutionPolicy{
 if(env.VERCEL_ENV!=="production"||env.NODE_ENV!=="production"||env.SCE_CLUBCORNER_LIVE_ENABLED!=="true"||!tenantId||tenantId.startsWith("sce-consent-test-"))return {enabled:false};
 try{
  const runtime=getRuntimeEnvironment({...env,NODE_ENV:"production"});
  if(!runtime.isProd&&!runtime.isStage)return {enabled:false};
  const target=JSON.parse(env.SCE_CLUBCORNER_LIVE_TARGET??""),keys=["tenantId","clubNumber","databaseHost","databaseName","membersSha256","playersSha256","approvalReference"];
  if(!target||typeof target!=="object"||Array.isArray(target)||Object.keys(target).length!==keys.length||keys.some(key=>typeof target[key]!=="string"||!target[key].trim()||target[key].length>2000)||target.tenantId!==tenantId||!/^\d{1,12}$/.test(target.clubNumber)||![target.membersSha256,target.playersSha256].every(value=>/^[a-f0-9]{64}$/.test(value)))return {enabled:false};
  const db=new URL(env.DATABASE_URL??"");
  if(!["postgres:","postgresql:"].includes(db.protocol)||db.hostname!==target.databaseHost||decodeURIComponent(db.pathname.slice(1))!==target.databaseName||/^sce_(?:clubcorner|consent)_acceptance_/.test(target.databaseName))return {enabled:false};
  return {enabled:true,clubNumber:target.clubNumber,sourceDigests:{members:target.membersSha256,players:target.playersSha256}};
 }catch{return {enabled:false};}
}
export function clubcornerExecutionPolicy(env:Record<string,string|undefined>,tenantId:string):ClubcornerExecutionPolicy{
 const acceptance:ClubcornerAcceptancePolicy=clubcornerAcceptancePolicy(env,tenantId);
 return acceptance.enabled?acceptance:clubcornerLiveExecutionPolicy(env,tenantId);
}
