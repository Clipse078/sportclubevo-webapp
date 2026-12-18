import type {inspectClubcornerUpload,ClubcornerUploadFiles,UploadPreviewDependencies} from "./upload-preview";
import type {persistClubcornerMemberGraph} from "./persist-member-graph";
import type {ClubcornerExecutionPolicy} from "./execution-policy";
import {verifyClubcornerSourceBinding} from "./source-binding";
import {buildReviewedClubcornerGraph} from "./build-reviewed-graph";
import {clubcornerRequestFingerprint} from "./import-recovery";
export type ClubcornerImportAccess={tenantId:string;actorUserId:string;today:string};
export type ClubcornerConfirmationReview={
 digest:string;committed:boolean;replayed:boolean;issueCount:number;
 counts:{heldPeople?:number;heldPlayers?:number;people:number;newPeople:number;existingPeople:number;membershipSources:number;newGuardians:number;guardianLinks:number;players:number;staff:number;functions:number;contactSnapshots:number;contactFields:number};
};
type Worker=typeof persistClubcornerMemberGraph;
export type ClubcornerExecutionDependencies={
 authorize:()=>Promise<ClubcornerImportAccess|null>;
 policy:(tenantId:string)=>ClubcornerExecutionPolicy;
 inspect:typeof inspectClubcornerUpload;
 loadSnapshot:UploadPreviewDependencies["loadSnapshot"];
 persist:(context:Parameters<Worker>[1],graph:Parameters<Worker>[2],confirmation:string)=>ReturnType<Worker>;
 recover?:(context:ClubcornerImportAccess&{clubNumber:string},requestFingerprint:string,confirmation:string)=>Promise<ClubcornerConfirmationReview|null>;
};
/** Fresh auth, fresh source/snapshot, then digest-bound atomic execution. */
export async function reviewClubcornerExecution(expectedTenantId:string,readFiles:()=>Promise<ClubcornerUploadFiles>,confirmation:unknown,dependencies:ClubcornerExecutionDependencies):Promise<ClubcornerConfirmationReview>{
 const access=await dependencies.authorize();
 if(!access||access.tenantId!==expectedTenantId||!access.actorUserId)throw Error("Clubcorner access denied");
 const policy=dependencies.policy(access.tenantId);
 if(!policy.enabled)throw Error("Clubcorner execution unavailable");
 if(typeof confirmation!=="string"||confirmation!==""&&!/^[a-f0-9]{64}$/.test(confirmation))throw Error("Invalid Clubcorner confirmation");
 const files=await readFiles();verifyClubcornerSourceBinding(files,policy);
 const requestFingerprint=clubcornerRequestFingerprint(files),context={...access,clubNumber:policy.clubNumber};
 if(confirmation&&dependencies.recover){const recovered=await dependencies.recover(context,requestFingerprint,confirmation);if(recovered)return recovered;}
 const inspection=await dependencies.inspect(expectedTenantId,async()=>files,1,{authorize:async()=>access,loadSnapshot:dependencies.loadSnapshot,today:()=>access.today});
 const graph={...buildReviewedClubcornerGraph(inspection.source),requestFingerprint};
 if(!graph.entries.length)throw Error("Unresolved Clubcorner review");
 // A read-only worker review also recognises exact prior committed runs. This
 // permits recovery after a lost response even when the new guardian now exists.
 const current=await dependencies.persist(context,graph,"");
 const counts={heldPeople:graph.sourceReview?.heldPeople.length??0,heldPlayers:graph.sourceReview?.heldPlayers.length??0,people:graph.entries.length,newPeople:graph.sourceReview?inspection.preview.holdReview.includedNew:inspection.preview.summary.newPeople,existingPeople:graph.sourceReview?inspection.preview.holdReview.includedExisting:inspection.preview.summary.existingPeople,
  membershipSources:graph.entries.filter(e=>e.member.membership.active||e.member.membership.type||e.member.membership.since).length,
  newGuardians:graph.newGuardians?.length??0,guardianLinks:graph.entries.reduce((n,e)=>n+e.guardianResolutions.length,0),
  players:graph.entries.reduce((n,e)=>n+e.players.length,0),staff:graph.entries.reduce((n,e)=>n+e.staff.length,0),functions:graph.entries.reduce((n,e)=>n+e.functions.length,0),contactSnapshots:current.contacts?.snapshots??0,contactFields:current.contacts?.filledFields??0};
 const review=(result:typeof current,issueCount:number):ClubcornerConfirmationReview=>({digest:result.digest,committed:result.committed,replayed:result.replayed,issueCount,counts});
 if(confirmation&&confirmation!==current.digest)throw Error("Stale graph review");
 if(current.committed)return review(current,0);
 const issueCount=current.issues.length+(graph.sourceReview?0:inspection.preview.summary.reviewPeople+inspection.preview.unresolvedPlayerCount);
 if(issueCount)return review(current,issueCount);
 if(!confirmation)return review(current,0);
 const committed=await dependencies.persist(context,graph,confirmation);
 return review(committed,committed.issues.length);
}
