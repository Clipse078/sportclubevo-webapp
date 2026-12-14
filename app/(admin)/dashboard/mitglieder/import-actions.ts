"use server";
import {revalidatePath} from "next/cache";
import {prisma} from "@/lib/db/prisma";
import {importAccess} from "@/lib/people/member-import-service";
import {previewClubcornerUpload} from "@/lib/clubcorner/upload-preview";
import {loadClubcornerUploadSnapshot} from "@/lib/clubcorner/upload-snapshot";
import {CLUBCORNER_UPLOAD_LIMIT} from "@/lib/clubcorner/upload-contract";
import {runMemberImport} from "@/lib/people/member-import-service";

export async function checkMembers(tenant:string,rows:string,digest:string){
 const result=await runMemberImport(tenant,rows,digest);
 if(result.done)for(const path of ["/dashboard/persons","/dashboard/teams","/dashboard/mitglieder"])revalidatePath(path);
 return result;
}


/** Read-only source preview. No path from this action to an import mutation. */
export async function checkClubcorner(tenantId:string,data:FormData,page=1){
 try{
  const result=await previewClubcornerUpload(tenantId,async()=>{
   const memberFiles=data.getAll("members"),playerFiles=data.getAll("players");
   const members=memberFiles[0],players=playerFiles[0];
   if(memberFiles.length!==1||playerFiles.length!==1||!(members instanceof File)||!(players instanceof File)||!members.name.toLowerCase().endsWith(".csv")||!players.name.toLowerCase().endsWith(".csv")||members.size+players.size>CLUBCORNER_UPLOAD_LIMIT)throw Error("Invalid Clubcorner upload size");
   const rawChoices=data.getAll("teamChoices");
   if(rawChoices.length>1||rawChoices.length===1&&(typeof rawChoices[0]!=="string"||Buffer.byteLength(rawChoices[0],"utf8")>100000))throw Error("Invalid Clubcorner team choices");
   let teamChoices:unknown=[];
   if(rawChoices.length)try{teamChoices=JSON.parse(rawChoices[0] as string);}catch{throw Error("Invalid Clubcorner team choices");}
   const rawDetails=data.getAll("detailChoices"),rawQuery=data.getAll("guardianQuery");
   if(rawDetails.length>1||rawDetails.length===1&&(typeof rawDetails[0]!=="string"||Buffer.byteLength(rawDetails[0],"utf8")>100000)||rawQuery.length>1||rawQuery.length===1&&(typeof rawQuery[0]!=="string"||rawQuery[0].length>100))throw Error("Invalid Clubcorner detail choices");
   let detailChoices:unknown=undefined;
   if(rawDetails.length)try{detailChoices=JSON.parse(rawDetails[0] as string);}catch{throw Error("Invalid Clubcorner detail choices");}
   const rawRoles=data.getAll("roleChoices");
   if(rawRoles.length>1||rawRoles.length===1&&(typeof rawRoles[0]!=="string"||Buffer.byteLength(rawRoles[0],"utf8")>100000))throw Error("Invalid Clubcorner role choices");
   const metadataBytes=[rawChoices[0],rawDetails[0],rawRoles[0]].reduce<number>((n,value)=>n+(typeof value==="string"?Buffer.byteLength(value,"utf8"):0),0);
   if(metadataBytes>200000)throw Error("Invalid Clubcorner role choices");
   let roleChoices:unknown=undefined;
   if(rawRoles.length)try{roleChoices=JSON.parse(rawRoles[0] as string);}catch{throw Error("Invalid Clubcorner role choices");}
   return {roleChoices,detailChoices,guardianQuery:rawQuery[0],members:new Uint8Array(await members.arrayBuffer()),players:new Uint8Array(await players.arrayBuffer()),teamChoices};
  },page,{authorize:importAccess,loadSnapshot:tenant=>loadClubcornerUploadSnapshot(prisma,tenant)});
  return {ok:true as const,result};
 }catch(error){
  const message=error instanceof Error?error.message:"";
  if(["Invalid Clubcorner team choices","Duplicate Clubcorner team choice","Stale Clubcorner team choice"].includes(message))return {ok:false as const,message:"Die Teamzuordnungen sind nicht mehr gültig. Bitte erneut prüfen und zuordnen.",resetChoices:true as const};
  if(message==="Invalid Clubcorner role choices")return {ok:false as const,message:"Die Funktionszuordnungen sind nicht mehr gültig. Bitte Organisation und Funktionen erneut prüfen.",resetChoices:true as const};
  if(message==="Invalid Clubcorner detail choices")return {ok:false as const,message:"Die Mitgliedschafts- oder Kontaktzuordnungen sind nicht mehr gültig. Bitte Auswahl und Eintrittsdatum prüfen.",resetChoices:true as const};
  if(message==="Clubcorner access denied")return {ok:false as const,message:"Keine Berechtigung für diese Vereinsdaten. Bitte Verein und Zugriffsrechte prüfen."};
  if(message==="SFV configuration required")return {ok:false as const,message:"Für diesen Verein muss zuerst die SFV-Anbindung eingerichtet werden."};
  if(message==="Invalid Clubcorner upload size")return {ok:false as const,message:"Zwei CSV-Dateien mit zusammen höchstens 750 KB auswählen."};
  if(/CSV|Clubcorner export layout|PersonID|pass number|membership flag|record count/.test(message))return {ok:false as const,message:"Die Dateien entsprechen nicht den erwarteten Clubcorner-Exporten. Mitgliederverzeichnis und Spielerexport mit unveränderten Spalten auswählen."};
  return {ok:false as const,message:"Die Prüfung ist momentan nicht verfügbar. Bitte erneut versuchen."};
 }
}


