import type {PrismaClient} from "@prisma/client";
export type ClubcornerHistoryEntry={heldCounts?:{people:number;players:number};id:string;createdAt:string;createdPeople:number;matchedPeople:number;summary:Record<"people"|"memberships"|"guardianPeople"|"guardianLinks"|"players"|"staff"|"functions"|"contactSnapshots"|"contactFields",number>|null};
export async function listClubcornerImportHistory(db:Pick<PrismaClient,"clubcornerImportRun">,tenantId:string,before?:string){
 let cursor:{createdAt:Date;id:string}|null=null;
 if(before!==undefined){
  if(typeof before!=="string"||before.length>512)throw Error("Invalid history cursor");
  try{const value=JSON.parse(before);if(typeof value.createdAt!=="string"||!Number.isFinite(+new Date(value.createdAt))||typeof value.id!=="string"||!value.id||value.id.length>180)throw Error();cursor={createdAt:new Date(value.createdAt),id:value.id};}catch{throw Error("Invalid history cursor");}
 }
 const rows=await db.clubcornerImportRun.findMany({where:{tenantId,AND:[{source:{startsWith:"CLUBCORNER:"}},{source:{endsWith:":GRAPH"}}],...(cursor?{OR:[{createdAt:{lt:cursor.createdAt}},{createdAt:cursor.createdAt,id:{lt:cursor.id}}]}:{})},orderBy:[{createdAt:"desc"},{id:"desc"}],take:21,select:{id:true,createdAt:true,createdCount:true,matchedCount:true,summaryJson:true}});
 const entries:ClubcornerHistoryEntry[]=rows.slice(0,20).map(row=>{
  let summary:ClubcornerHistoryEntry["summary"]=null;
  const value=row.summaryJson;
  if(value&&typeof value==="object"&&!Array.isArray(value)&&value.version===1){
   const fields=["people","memberships","guardianPeople","guardianLinks","players","staff","functions","contactSnapshots","contactFields"] as const;
   if(fields.every(key=>typeof value[key]==="number"&&Number.isInteger(value[key])&&(value[key] as number)>=0))summary=Object.fromEntries(fields.map(key=>[key,value[key]])) as NonNullable<ClubcornerHistoryEntry["summary"]>;
  }
  const sourceReview=value&&typeof value==="object"&&!Array.isArray(value)?value.sourceReview:null;
  const heldCounts=sourceReview&&typeof sourceReview==="object"&&!Array.isArray(sourceReview)&&sourceReview.version===1&&Array.isArray(sourceReview.heldPeople)&&Array.isArray(sourceReview.heldPlayers)?{people:sourceReview.heldPeople.length,players:sourceReview.heldPlayers.length}:undefined;
  return {...(heldCounts?{heldCounts}:{}),id:row.id,createdAt:row.createdAt.toISOString(),createdPeople:row.createdCount,matchedPeople:row.matchedCount,summary};
 });
 return {entries,nextBefore:rows.length>20?JSON.stringify({createdAt:entries[entries.length-1].createdAt,id:entries[entries.length-1].id}):null};
}
