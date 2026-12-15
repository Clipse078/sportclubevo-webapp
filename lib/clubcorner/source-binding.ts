import {createHash} from "node:crypto";
import {CLUBCORNER_UPLOAD_LIMIT} from "./upload-contract";
import type {ClubcornerExecutionPolicy} from "./execution-policy";
import type {ClubcornerUploadFiles} from "./upload-preview";
/** Runs only after current tenant import authorization and explicit execution policy. */
export function verifyClubcornerSourceBinding(files:ClubcornerUploadFiles,policy:ClubcornerExecutionPolicy){
 if(!policy.enabled)throw Error("Clubcorner execution unavailable");
 if(!policy.sourceDigests)return;
 if(!(files.members instanceof Uint8Array)||!(files.players instanceof Uint8Array)||!files.members.byteLength||!files.players.byteLength||files.members.byteLength+files.players.byteLength>CLUBCORNER_UPLOAD_LIMIT)throw Error("Invalid Clubcorner upload size");
 const digest=(value:Uint8Array)=>createHash("sha256").update(value).digest("hex");
 if(digest(files.members)!==policy.sourceDigests.members||digest(files.players)!==policy.sourceDigests.players)throw Error("Clubcorner source approval mismatch");
}
