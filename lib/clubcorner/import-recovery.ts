import {isClubcornerSourceReview} from "./review-holds";
import {createHash} from "node:crypto";
import type {PrismaClient} from "@prisma/client";
import type {ClubcornerUploadFiles} from "./upload-preview";
import type {ClubcornerConfirmationReview,ClubcornerImportAccess} from "./review-execution";
import {CLUBCORNER_UPLOAD_LIMIT,clubcornerSelection} from "./upload-contract";
/** Stable original request, independent of canonical records changed by its own commit. */
export function clubcornerRequestFingerprint(files:ClubcornerUploadFiles){
 if(!(files.members instanceof Uint8Array)||!(files.players instanceof Uint8Array)||!files.members.byteLength||!files.players.byteLength||files.members.byteLength+files.players.byteLength>CLUBCORNER_UPLOAD_LIMIT)throw Error("Invalid Clubcorner upload size");
 const hash=(value:Uint8Array)=>createHash("sha256").update(value).digest("hex");
 // Preserve the existing fingerprint for unfiltered requests, including lost responses.
 const selection=clubcornerSelection(files.selection,files.holdUnresolved);
 return createHash("sha256").update(JSON.stringify(["clubcorner-request-v1",hash(files.members),hash(files.players),files.teamChoices??[],files.detailChoices??null,files.roleChoices??null,files.contactMode??"new-only",files.holdUnresolved??false,...(selection==="all"?[]:[selection])])).digest("hex");
}
/** Read-only exact replay. Fresh route authorization and source policy precede this lookup. */
export async function recoverClubcornerCommittedImport(db:Pick<PrismaClient,"clubcornerImportRun">,context:ClubcornerImportAccess&{clubNumber:string},requestFingerprint:string,confirmation:string):Promise<ClubcornerConfirmationReview|null>{
 const runs=await db.clubcornerImportRun.findMany({where:{tenantId:context.tenantId,source:"CLUBCORNER:"+context.clubNumber+":GRAPH",actorUserId:context.actorUserId,reviewDigest:confirmation},take:2,select:{reviewDigest:true,createdCount:true,matchedCount:true,summaryJson:true}});
 if(runs.length!==1)return null;
 const run=runs[0],value=run.summaryJson;
 if(!value||typeof value!=="object"||Array.isArray(value)||value.version!==1||value.requestFingerprint!==requestFingerprint)return null;
 const fields=["people","memberships","guardianPeople","guardianLinks","players","staff","functions","contactSnapshots","contactFields"] as const;
 if(!fields.every(key=>typeof value[key]==="number"&&Number.isSafeInteger(value[key])&&(value[key] as number)>=0))return null;
 const count=(key:typeof fields[number])=>value[key] as number;
 const people=count("people"),guardians=count("guardianPeople");
 if(people<1||people>2000||!Number.isSafeInteger(run.createdCount)||!Number.isSafeInteger(run.matchedCount)||
    run.createdCount<guardians||run.matchedCount<0||run.createdCount-guardians+run.matchedCount!==people)return null;
 const held=value.sourceReview;
 if(held!==undefined&&!isClubcornerSourceReview(held,people))return null;
 return {digest:run.reviewDigest,committed:true,replayed:true,issueCount:0,counts:{people:count("people"),newPeople:run.createdCount-count("guardianPeople"),existingPeople:run.matchedCount,membershipSources:count("memberships"),newGuardians:count("guardianPeople"),guardianLinks:count("guardianLinks"),players:count("players"),staff:count("staff"),functions:count("functions"),contactSnapshots:count("contactSnapshots"),contactFields:count("contactFields"),heldPeople:held?.heldPeople.length??0,heldPlayers:held?.heldPlayers.length??0}};
}
