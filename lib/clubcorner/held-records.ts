import type {PrismaClient} from "@prisma/client";
/** Protected read-only projection. No names, contacts, source rows or canonical identity guesses. */
export async function readClubcornerHeldRecords(db:Pick<PrismaClient,"clubcornerImportRun">,tenantId:string,runId:string,page=1){
 if(typeof runId!=="string"||!runId.trim()||runId.length>180||!Number.isInteger(page)||page<1||page>280)throw Error("Invalid held-record scope");
 const run=await db.clubcornerImportRun.findFirst({where:{id:runId,tenantId,AND:[{source:{startsWith:"CLUBCORNER:"}},{source:{endsWith:":GRAPH"}}]},select:{id:true,createdAt:true,summaryJson:true}});
 if(!run)throw Error("Held import unavailable");
 const summary=run.summaryJson,value=summary&&typeof summary==="object"&&!Array.isArray(summary)?summary.sourceReview:null;
 if(!value||typeof value!=="object"||Array.isArray(value)||value.version!==1||typeof value.sourcePeople!=="number"||!Number.isInteger(value.sourcePeople)||value.sourcePeople<1||value.sourcePeople>2000||typeof value.membersSha256!=="string"||typeof value.playersSha256!=="string"||![value.membersSha256,value.playersSha256].every(v=>/^[a-f0-9]{64}$/.test(v))||!Array.isArray(value.heldPeople)||!Array.isArray(value.heldPlayers)||value.heldPeople.length>2000||value.heldPlayers.length>12000)throw Error("Held import summary unavailable");
 const text=(v:unknown):v is string=>typeof v==="string"&&!!v.trim()&&v.length<=200&&!/[\u0000-\u001f\u007f]/.test(v);
 const rows:{kind:"PERSON"|"PLAYER";reference:string;reasons:string[]}[]=[],seen=new Set<string>();
 for(const item of value.heldPeople){
  if(!item||typeof item!=="object"||Array.isArray(item)||!text(item.personId)||!Array.isArray(item.reasons)||!item.reasons.length||item.reasons.length>40||!item.reasons.every(text)||seen.has("PERSON:"+item.personId))throw Error("Held import summary unavailable");
  seen.add("PERSON:"+item.personId);rows.push({kind:"PERSON",reference:item.personId,reasons:item.reasons as string[]});
 }
 for(const item of value.heldPlayers){
  if(!item||typeof item!=="object"||Array.isArray(item)||!text(item.passNumber)||!text(item.reason)||seen.has("PLAYER:"+item.passNumber))throw Error("Held import summary unavailable");
  seen.add("PLAYER:"+item.passNumber);rows.push({kind:"PLAYER",reference:item.passNumber,reasons:[item.reason]});
 }
 if(value.heldPeople.length>value.sourcePeople)throw Error("Held import summary unavailable");
 const pages=Math.max(1,Math.ceil(rows.length/50)),currentPage=Math.min(page,pages);
 return {runId:run.id,createdAt:run.createdAt.toISOString(),membersSha256:value.membersSha256,playersSha256:value.playersSha256,total:rows.length,heldPeople:value.heldPeople.length,heldPlayers:value.heldPlayers.length,page:currentPage,pages,rows:rows.slice((currentPage-1)*50,currentPage*50)};
}
