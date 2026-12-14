export type ClubcornerAcceptancePolicy={enabled:false}|{enabled:true;clubNumber:string};
/** Explicit branch/database binding; country and SFV API IDs are never sources. */
export function clubcornerAcceptancePolicy(env:Record<string,string|undefined>,tenantId:string):ClubcornerAcceptancePolicy{
 if(env.VERCEL_ENV!=="preview"||env.VERCEL_GIT_COMMIT_REF!=="feature/clubcorner-consent"||env.SCE_CLUBCORNER_ACCEPTANCE_ENABLED!=="true")return {enabled:false};
 try{
  const binding=JSON.parse(env.SCE_CLUBCORNER_ACCEPTANCE_TARGET??""),db=new URL(env.DATABASE_URL??"");
  if(!binding||typeof binding!=="object"||binding.tenantId!==tenantId||typeof binding.clubNumber!=="string"||!/^\d{1,12}$/.test(binding.clubNumber)||typeof binding.databaseHost!=="string"||typeof binding.databaseName!=="string"||!/^sce_clubcorner_acceptance_[a-z0-9_]+$/.test(binding.databaseName))return {enabled:false};
  if(!["postgres:","postgresql:"].includes(db.protocol)||!db.hostname.endsWith(".neon.tech")||db.hostname!==binding.databaseHost||decodeURIComponent(db.pathname.slice(1))!==binding.databaseName)return {enabled:false};
  return {enabled:true,clubNumber:binding.clubNumber};
 }catch{return {enabled:false};}
}
