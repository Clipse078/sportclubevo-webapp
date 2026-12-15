import {createHash} from "node:crypto";
import type {PrismaClient} from "@prisma/client";
import type {ClubcornerUploadFiles} from "./upload-preview";
import type {ClubcornerConfirmationReview,ClubcornerImportAccess} from "./review-execution";
import {CLUBCORNER_UPLOAD_LIMIT} from "./upload-contract";
/** Stable original request, independent of canonical records changed by its own commit. */
export function clubcornerRequestFingerprint(files:ClubcornerUploadFiles){
 if(!(files.members instanceof Uint8Array)||!(files.players instanceof Uint8Array)||!files.members.byteLength||!files.players.byteLength||files.members.byteLength+files.players.byteLength>CLUBCORNER_UPLOAD_LIMIT)throw Error("Invalid Clubcorner upload size");
 const hash=(value:Uint8Array)=>createHash("sha256").update(value).digest("hex");
 return createHash("sha256").update(JSON.stringify(["clubcorner-request-v1",hash(files.members),hash(files.players),files.teamChoices??[],files.detailChoices??null,files.roleChoices??null,files.contactMode??"new-only",files.holdUnresolved??false])).digest("hex");
}
/** Read-only exact replay. Fresh route authorization and source policy precede this lookup. */
export async function recoverClubcornerCommittedImport(db:Pick<PrismaClient,"clubcornerImportRun">,context:ClubcornerImportAccess&{clubNumber:string},requestFingerprint:string,confirmation:string):Promise<ClubcornerConfirmationReview|null>{
 const runs=await db.clubcornerImportRun.findMany({where:{tenantId:context.tenantId,source:"CLUBCORNER:"+context.clubNumber+":GRAPH",actorUserId:context.actorUserId,reviewDigest:confirmation},take:2,select:{reviewDigest:true,createdCount:true,matchedCount:true,summaryJson:true}});
 if(runs.length!==1)return null;
 const run=runs[0],value=run.summaryJson;
 if(!value||typeof value!=="object"||Array.isArray(value)||value.version!==1||value.requestFingerprint!==requestFingerprint)return null;
 const fields=["people","memberships","guardianPeople","guardianLinks","players","staff","functions","contactSnapshots","contactFields"] as const;
 if(!fields.every(key=>typeof value[key]==="number"&&Number.isInteger(value[key])&&(value[key] as number)>=0))return null;
 const count=(key:typeof fields[number])=>value[key] as number;
 const held=value.sourceReview,hasHeld=held&&typeof held==="object"&&!Array.isArray(held)&&held.version===1&&Array.isArray(held.heldPeople)&&Array.isArray(held.heldPlayers);
 if(run.createdCount<count("guardianPeople")||value.sourceReview!==undefined&&!hasHeld)return null;
 return {digest:run.reviewDigest,committed:true,replayed:true,issueCount:0,counts:{people:count("people"),newPeople:run.createdCount-count("guardianPeople"),existingPeople:run.matchedCount,membershipSources:count("memberships"),newGuardians:count("guardianPeople"),guardianLinks:count("guardianLinks"),players:count("players"),staff:count("staff"),functions:count("functions"),contactSnapshots:count("contactSnapshots"),contactFields:count("contactFields"),heldPeople:hasHeld?(held.heldPeople as unknown[]).length:0,heldPlayers:hasHeld?(held.heldPlayers as unknown[]).length:0}};
}
